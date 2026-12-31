---
isTimeLine: true
title: "Redis Slowdown: Single Thread, Encoding, and Master Switchover"
description: Starting from real-world incidents—used_cpu_sys saturating at 150k QPS on a single instance, and primary-replica jitter degrading into full resynchronization—this covers the event loop and 6.0 multithreaded I/O, blocking commands, listpack and SDS encoding, fork snapshots and multi-file AOF, plus Sentinel and Cluster leader-election conditions and the data-loss boundaries of failover.
date: 2024-10-14
updated: 2026-12-31
tags:
- Redis
- Cache
- High performance
categories:
- Backend Technology
- Backend
- Database Technology
head:
- - meta
  - name: keywords
    content: Redis,In-memory database,High Performance,High Availability,SDS,listpack,Compressed List,Hash slot,Cluster,Sentinel
translatedFrom: 930dfcfd28cb6c20
---
# Redis Slowdown: Single Thread, Encoding, and Master Switchover

When stress-testing a single-instance Redis, QPS had just reached 150,000 when `used_cpu_sys` hit over 90%, even though individual commands were not slow. Raising `io-threads` to 4 improved throughput further, but tail latency became jittery; and in a primary-replica setup, a single network glitch caused a replica to fall back to a full resynchronization, multiplying latency several times over. Only by investigating all three layers—command execution, memory encoding, and replication sharding—can you determine which parameter to tune.

## Why Single Threading Is Slow: epoll and I/O Threads

Redis uses a single event loop to monitor all client connections at once, using `epoll` on Linux; readable, writable, and timer tasks are all translated into event callbacks. A single thread is enough to handle tens of thousands of connections, eliminating the stack and context-switching overhead of one thread per connection. The cost is that all commands are queued in the same queue, so any slow command blocks all subsequent requests.

```c
int main(int argc, char **argv) {
    initServer();
    aeMain(server.el);          // 事件循环，内含 aeProcessEvents
    aeDeleteEventLoop(server.el);
    return 0;
}
```

The `aeMain` loop follows a very fixed order: first process expired time events, then block waiting for file events, and after handling file events, run `beforeSleep`. The AOF buffer is flushed to disk in `beforeSleep`, and cluster messages are also processed here, so a single disk flush jitter directly shows up as latency in the next event-loop iteration.

### Multi-threaded I/O Since 6.0

`io-threads` defaults to 1, meaning disabled. When set to 4, command reading, protocol parsing, and reply writing are distributed across multiple threads, while command execution remains on the main thread, so data structures do not need to consider concurrency safety. The benefit only appears when network I/O becomes the bottleneck first; a typical signal is a single instance with saturated CPU and a high system-space proportion. In scenarios dominated by pure in-memory operations, increasing the thread count instead adds thread synchronization overhead.

```properties
io-threads 4
io-threads-do-reads yes
```

## One Command Blocks the Entire Instance: Big Keys and Slow Operations

`KEYS *` and `HGETALL` on a large hash traverse all elements at once, with O(N) complexity; freeing the memory of a large key with `DEL` also happens on the calling thread, while `FLUSHALL` and `SAVE` perform a full traversal or synchronous disk write. These operations all crowd onto the single main thread, and other clients can only queue while they execute. Most occasional timeouts in `SLOWLOG` come from here.

Once a Lua script runs longer than `lua-time-limit`, it cannot be interrupted and can only be terminated with `SCRIPT KILL`, provided the script has not written any data yet. Part of the pressure on the main thread also comes from memory reclamation: eviction when `used_memory > maxmemory` is likewise performed on the main thread, and the sample count is controlled by `maxmemory-samples`.

Use `UNLINK` instead of deleting large keys, delegating the release to a background thread; use cursor-based `SCAN` for traversal, returning only a small number of elements each time to avoid scanning the entire database at once.

## Saving Memory for Small Collections: The Cost of listpack

All values in Redis are wrapped in a `robj`; `type` is one of the five logical types—string, list, hash, set, zset—while `encoding` determines the actual memory layout. `refcount` allows integers from 0 to 9999 to share the same object, and `OBJECT ENCODING key` shows the current encoding of a key directly.

```c
struct redisObject {
    unsigned type:4;
    unsigned encoding:4;
    unsigned lru:LRU_BITS;   /* LRU 时间戳，开启 LFU 时存访问计数 */
    int refcount;
    void *ptr;
};
```

Parameters containing `max-listpack` control which encoding is used for small collections; when the threshold is exceeded or an element length exceeds the limit, the collection converts to a regular structure. The element length limit is controlled by `*-max-listpack-value`, defaulting to 64, after which it converts to `hashtable`, `skiplist`, and so on. Conversion is one-way: even if deletions bring the collection below the threshold, it will not convert back. This is also why memory usage can multiply several times after hundreds of thousands of fields are written into a hash.

| Type | Small-collection encoding | Threshold parameter |
|---|---|---|
| string | `int` / `embstr` | `embstr` for 44 bytes or less |
| hash | `listpack` | `hash-max-listpack-entries` |
| list | `quicklist` (nodes are listpacks) | `list-max-listpack-size` |
| set | `intset` (all integers) | `set-max-intset-entries` |
| zset | `listpack` | `zset-max-listpack-entries` |

Since Redis 7.0, the small-collection encoding for hashes and zsets has changed to `listpack`; since 7.2, the quicklist nodes of lists are also unified as listpack. `ziplist` remains only in the legacy RDB compatibility read path. `listpack` removes `ziplist`'s `zltail` field and `prevlen` chained length, so there is no cascading update problem, and the overall layout is just one line:

```
<total-bytes><num-elements><entry>...<entry><0xFF>
```

Each entry consists of an encoding byte, data, and a variable-length `backlen`. `backlen` records its own length and is used for backward traversal, replacing the `prevlen` in ziplist that caused cascading updates. The memory-saving principle is that integers are encoded according to their actual size, with 7-bit, 13-bit, and 16/24/32/64-bit variants; strings drop pointers and struct headers, and elements are stored contiguously without fragmentation. The cost is O(N) memory movement for insertion and deletion, so it is only used for small collections.

## Strings: SDS Header and Preallocation

Redis does not use C strings directly. Since 3.2, strings are divided by length into five header types, `sdshdr5/8/16/32/64`, choosing the smallest one as needed:

```c
struct __attribute__ ((__packed__)) sdshdr8 {
    uint8_t len;        /* 已用长度 */
    uint8_t alloc;      /* 已分配容量，不含头和结尾 \0 */
    unsigned char flags;/* 低 3 位标识头类型 */
    char buf[];
};
```

This provides four properties: `len` is directly available, so `STRLEN` is O(1) without scanning to `\0` as in C; before appending, `alloc` is checked and expanded if insufficient, preventing overflow; expansion uses preallocation (doubling when less than 1 MB, and adding 1 MB when greater than 1 MB), which, together with `alloc` recording capacity, greatly reduces the number of `realloc` calls during consecutive `APPEND` operations; length is determined by `len` rather than `\0`, so arbitrary binary data including `\0` can be stored.

`embstr` places `robj` and `sdshdr8` in one contiguous memory block allocated at once, used when the length is ≤44 bytes, saving one `malloc`; beyond that, `raw` is used, with `ptr` pointing separately to the SDS.

## Persistence: fork Peak and Multi-file AOF

There are three persistence modes: RDB, AOF, and a hybrid of both. RDB is triggered by `save` rules or `BGSAVE`, with a loss window between two snapshots; AOF under `everysec` flushes to disk once per second, losing at most about 1 second of data; hybrid mode starts with RDB during AOF rewrite, and its loss window is likewise about 1 second.

### RDB and the Cost of fork

`BGSAVE` uses `fork` to create a child process that writes the snapshot while the parent continues serving, sharing memory pages through COW (copy-on-write). The more frequent the writes, the more pages need to be copied, and the memory peak may approach double, so leave headroom for fork when configuring `maxmemory`. `SAVE` is synchronous and blocks the entire instance until writing finishes, so production environments should use only `BGSAVE`.

### Multi-file AOF Format

Before 7.0, AOF was a single file, and rewriting mitigated disk jitter through `aof-rewrite-incremental-fsync`; since 7.0, it has been changed to three parts under the `appenddirname` directory: `*.base.rdb` is the base snapshot generated by rewriting (in RDB format), `*.incr.aof` records incremental commands, and `*.manifest` records which files are currently in use. The benefit is that rewriting no longer requires renaming a large file, and there is no longer the problem of AOF becoming unavailable due to a failed rewrite.

`appendfsync` has three values: `always` fsyncs every command, reducing throughput by an order of magnitude; `everysec` is the default and recommended compromise; `no` leaves the flush timing to the kernel.

## Master-replica replication: async and full sync

After a replica runs `REPLICAOF host port`, it goes through three steps: establish a connection and send `PING`, authenticate and then send `REPLCONF` to get the `runid` and `offset`, and finally send `PSYNC`. If the `runid` matches and the offset falls within the master's `repl-backlog` (a ring buffer sized by `repl-backlog-size`), it takes the incremental sync path and only resends the missing commands; otherwise it falls back to full sync, where the master runs `BGSAVE` to generate an RDB and transfer it, buffering new writes in the client buffer during the transfer and sending them after the RDB completes.

Replication is asynchronous: the master returns to the client as soon as it finishes executing the command, without waiting for replica acknowledgment. If a network hiccup or a replica stall exceeds `repl-backlog-size`, sync degrades to full sync — a common cause of suddenly increased replication lag and saturated network traffic. Increasing `repl-backlog-size` can mitigate this.

## Sentinel: quorum vs. majority

Sentinel is a separate process, usually deployed as 3 or 5 instances, responsible for monitoring masters and replicas, performing failover, and giving clients the new master address. Detection happens in two layers: a single Sentinel that cannot ping the master within `down-after-milliseconds` marks it subjectively down (SDOWN); only when `quorum` Sentinels agree does it get marked objectively down (ODOWN) and trigger an election.

Two things are easy to misconfigure. First, `quorum` only decides when to declare the master down; actually performing the failover requires a majority of Sentinels to elect a leader (N/2+1). So with 3 Sentinels and `quorum` set to 2, losing 2 still leaves the cluster unable to fail over. Second, after failover the old master, when it recovers, is demoted to a replica. If clients cache the address, they need Sentinel awareness or their client library's subscription mechanism to pick up the change, or they will keep writing to the old master. These two numbers must be reasoned about separately — don't conflate the down-detection threshold with the leader-election majority.

## Cluster: 16384 slots and CROSSSLOT

Cluster shards by slot: 16384 slots are distributed evenly across the master nodes, each accompanied by some replicas. The slot count is fixed at 16384 because nodes exchange a slot bitmap over gossip, and the bitmap size directly affects heartbeat packet size.

```c
unsigned int keyHashSlot(char *key, int keylen) {
    return crc16(key, keylen) & 16383;
}
```

The algorithm is CRC16 followed by bitwise AND with 16383, not hashing the key and taking a modulus; bitwise AND requires the slot count to be a power of two, which is where 16384 comes from. The hash tag rule: when a key contains `{...}`, only the part inside the braces is fed to CRC16, so `{user:1}:name` and `{user:1}:age` land in the same slot. Multi-key commands (`MGET`, `SUNION`, Lua, transactions) must use this to hit the same slot, or they fail with `CROSSSLOT Keys in request don't hash to the same slot`.

Failover requires four conditions to hold simultaneously: the replica has been disconnected from its master for longer than `cluster-node-timeout`, and the master has been marked `FAIL` by a majority of slot-holding masters; the replica checks whether its own data is too stale (`cluster-replica-validity-factor`) and declines to run if so; it solicits votes from the slot-holding masters and is promoted upon receiving a majority, taking over the original master's slots; the remaining replicas switch to replicating the new master.

If only one master dies but the cluster as a whole loses its majority of masters, the cluster stops serving and reports `CLUSTERDOWN`. For example, losing 2 of 3 masters in a 3-master/3-replica cluster triggers this — the behavior of `cluster-require-full-coverage yes` (the default).

## How much is lost on failover: the limits of WAIT

Redis replication is asynchronous, so the master returns to the client as soon as it executes the command, and writes not yet replicated at the moment of failure are lost. `WAIT` lets a client block until a specified number of replicas acknowledge:

```redis
SET key value
WAIT 1 0
```

It returns the number of replicas that actually acknowledged, and `0` means no timeout; but it only guarantees the write reached N replicas, not that it hit disk. If one of those replicas is promoted to master, writes on the remaining replicas may still be rolled back. `min-replicas-to-write` only rejects writes and doesn't change the replication semantics. For scenarios needing strong consistency, put the source of truth in storage that supports consensus.

## Common failures: which layer to check first

- Occasional timeouts with entries in `SLOWLOG`: common causes are `DEL` or `HGETALL` on a big key, or a full scan with `KEYS`.
- Memory keeps climbing and `MEMORY USAGE` spikes: common causes are a small collection converting its encoding to hashtable, or a large element stuffed into a listpack.
- Replication lag suddenly grows and traffic doubles: common cause is full sync, with `repl-backlog-size` too small or a replica stalled.
- Sentinel doesn't fail over: check whether there are enough Sentinels to form a majority, or whether `quorum` is misconfigured relative to the instance count.
- `CROSSSLOT` and `MOVED` loops: check whether multi-key commands use a hash tag, and whether the client handles redirects.
- `OOM command not allowed`: `maxmemory` is exhausted and `maxmemory-policy` is `noeviction`.

## Related reading

- [Kafka acks=all Still Loses Messages: ISR and Replicas](/en/backend/kafka): the async messaging path beyond caching
- [Spring Boot 3 Auto-Configuration Silent Failure](/en/backend/springBoot): where caching integration and invalidation policies get wired in
- [Spring Annotation Failure: Container and Proxy Chain](/en/backend/spring): how caching relates to container Beans
- [Don't use ECB with AES; RSA for key wrapping only](/en/security/aes): how to encrypt sensitive data in the cache

## References

- [Redis official documentation](https://redis.io/docs/latest/)
- [Redis persistence (RDB / AOF)](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/)
- [Redis Cluster spec](https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/)
- [Sentinel high availability documentation](https://redis.io/docs/latest/operate/oss_and_stack/management/sentinel/)