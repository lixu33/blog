---
isTimeLine: true
title: Redis Internals and High Availability Solutions
description: "Redis command execution model, SDS and listpack encodings, RDB/AOF persistence, and the leader-election conditions and data-loss boundaries of the three high-availability schemes: primary-replica, Sentinel, and Cluster. Includes the 6.0 multithreaded I/O, the 7.0 retirement of ziplist, and changes to the AOF multi-file format."
date: 2024-10-14
updated: 2026-10-31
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
    content: Redis,In-memory database,High performance,High Availability,SDS,listpack,ziplist,hash slot,Cluster,Sentinel
translatedFrom: 6bcd3a2397289279
---
# Redis Internals and High Availability Solutions

The root causes of the following three issues are the execution model, replication method, and sharding rules, not business code: cache hit rate dropping below 90%, clients still connecting to the old master after a Sentinel failover, and multi-key commands returning `CROSSSLOT` after Cluster scaling.

This will cover, in order, how commands are executed, what encoding data uses, how data is persisted and replicated, and the conditions and costs of the three high-availability solutions.

The corresponding configuration items are listed at the end of each section.

## First, Distinguish Three Things

1. Single-threaded refers to command execution. Since 6.0, network reads and writes can be multi-threaded, but a command still exclusively occupies the main thread from parsing to completion, so a slow command blocks the entire instance.
2. 7.0 is a watershed. `ziplist` was replaced by `listpack`, AOF changed to multiple files (base + incr + manifest), and commands related to cluster slots have not changed.
3. Cluster has only 16384 slots, and replication is asynchronous. The master returns after acknowledging a write locally, so writes at the instant of failover cannot be guaranteed not to be lost.

## Execution Model

### Event Loop and I/O Multiplexing

Redis uses one event loop to monitor all client connections simultaneously; on Linux, this is `epoll`.

Readable, writable, and scheduled tasks are all converted into event callbacks.

This allows a single thread to handle tens of thousands of connections, eliminating the stack and context-switching overhead of one thread per connection.

```c
int main(int argc, char **argv) {
    initServer();
    aeMain(server.el);          // 事件循环，内含 aeProcessEvents
    aeDeleteEventLoop(server.el);
    return 0;
}
```

In the `aeMain` loop, expired time events are processed first, then it blocks waiting for file events, then processes file events, and finally runs `beforeSleep`.

`beforeSleep` flushes the AOF buffer to disk and also handles cluster messages.

### Multithreaded I/O After 6.0

`io-threads` defaults to 1, meaning it is disabled.

When set to 4, command reading, protocol parsing, and reply write-back are distributed across multiple threads.

Command execution remains single-threaded, so there is no need to consider concurrency safety of data structures.

The benefit appears only when network I/O becomes the bottleneck.

This is typically when a single instance exceeds 150k QPS, CPU is saturated, but `used_cpu_sys` accounts for a high proportion.

In scenarios dominated by pure in-memory operations, increasing it instead adds thread synchronization overhead.

```properties
io-threads 4
io-threads-do-reads yes
```

### Which Operations Block the Main Thread

`KEYS *` and `HGETALL` on a large hash traverse all elements at once, with O(N) complexity.

For `DEL` of a large key, the time spent freeing memory is incurred in the calling thread.

`FLUSHALL` and `SAVE` perform a full traversal or synchronous disk flush.

When a Lua script runs beyond `lua-time-limit`, it cannot be interrupted; only `SCRIPT KILL` can be used, and only if the script has not written data.

Use `UNLINK` to delete large keys, reclaiming memory in a background thread.

Use `SCAN` for traversal; it is cursor-based and returns only a small batch at a time.

Eviction when `used_memory > maxmemory` also happens on the main thread, and the sample count is controlled by `maxmemory-samples`.

## Objects and Encodings

All values are wrapped as `robj`.

`type` is the logical type, with five kinds: string, list, hash, set, and zset; `encoding` is the actual memory layout.

```c
struct redisObject {
    unsigned type:4;
    unsigned encoding:4;
    unsigned lru:LRU_BITS;   /* LRU 时间戳，开启 LFU 时存访问计数 */
    int refcount;
    void *ptr;
};
```

`refcount` lets integers from 0 to 9999 share the same object.

`OBJECT ENCODING key` directly shows the current encoding of a key.

### Encodings and Thresholds for Small Collections

Parameters containing `max-listpack` control which encoding small collections use:

| Type | Small-collection encoding | Threshold parameter |
|---|---|---|
| string | `int` / `embstr` | use `embstr` within 44 bytes |
| hash | `listpack` | `hash-max-listpack-entries` |
| list | `quicklist` (nodes are listpack) | `list-max-listpack-size` |
| set | `intset` (all integers) | `set-max-intset-entries` |
| zset | `listpack` | `zset-max-listpack-entries` |

Once the threshold is exceeded or an element's length exceeds the limit, it is converted to a regular structure.

The element length limit is controlled by `*-max-listpack-value`, with a default of 64; the structure is converted to `hashtable`, `skiplist`, etc.

The conversion is one-way; even if deletions bring the size below the threshold, it will not convert back.

This is also why memory can multiply several times after hundreds of thousands of fields are written to a hash.

### listpack and the Retired ziplist

Starting with Redis 7.0, the small-collection encoding for hash and zset changed to `listpack`.

Starting with 7.2, quicklist nodes for list were also unified as listpack.

`ziplist` remains only in the legacy RDB compatibility read path.

`listpack` removes `ziplist`'s `zltail` field and the chained `prevlen` length, so there is no cascading update problem.

The layout of `listpack`:

```
<total-bytes><num-elements><entry>...<entry><0xFF>
```

Each entry consists of an encoding byte, data, and a variable-length `backlen`.

`backlen` records its own length and is used for backward traversal, replacing the `prevlen` in ziplist that caused cascading updates.

The memory-saving principle is that integers are encoded according to their actual size, with 7-bit, 13-bit, and 16/24/32/64-bit variants.

Strings drop pointers and the struct header, and elements are stored contiguously without fragmentation.

The cost is O(N) memory movement for insertion and deletion, so it is used only for small collections.

## Strings: SDS

Redis does not use C strings directly.

Since 3.2, headers are divided by length into five types, `sdshdr5/8/16/32/64`, and the smallest one is chosen as needed:

```c
struct __attribute__ ((__packed__)) sdshdr8 {
    uint8_t len;        /* 已用长度 */
    uint8_t alloc;      /* 已分配容量，不含头和结尾 \0 */
    unsigned char flags;/* 低 3 位标识头类型 */
    char buf[];
};
```

This brings four properties:

1. `len` is directly available, so `STRLEN` is O(1), without needing to scan to `\0` as in C.
2. Before appending, `alloc` is checked; if insufficient, the buffer is expanded, so there is no out-of-bounds access.
3. Expansion uses preallocation (doubling when less than 1MB, and reserving an extra 1MB when greater than 1MB); together with `alloc` recording capacity, this greatly reduces the number of `realloc` calls for consecutive `APPEND` operations.
4. Length is determined by `len` rather than `\0`, so arbitrary binary data, including `\0`, can be stored.

`embstr` allocates `robj` and `sdshdr8` together in one contiguous block in a single allocation.

It is used when the length is ≤44 bytes, saving one `malloc`.

Above that, `raw` is used, with `ptr` pointing separately to the SDS.

## Persistence

There are three persistence modes: RDB, AOF, and a hybrid of both.

RDB is triggered by `save` rules or `BGSAVE`, and the loss window is between two snapshots.

AOF flushes once per second under `everysec`, losing at most about 1 second.

Hybrid mode starts with RDB during AOF rewrite, and its loss window is likewise about 1 second.

### RDB and the Cost of fork

`BGSAVE` forks a child process to write the snapshot while the parent continues serving, sharing memory pages via COW (copy-on-write).

The more frequent the writes, the more pages need to be copied, and the memory peak may approach double.

Therefore, when configuring `maxmemory`, leave headroom for fork.

`SAVE` is synchronous and blocks the entire instance until it finishes; in production, use only `BGSAVE`.

### Multi-File Format of AOF

Before 7.0, AOF was a single file, and rewrite relied on `aof-rewrite-incremental-fsync` to mitigate disk jitter.

Starting with 7.0, it changed to three parts under the `appenddirname` directory:

- `*.base.rdb`: the base snapshot generated by rewrite (RDB format)
- `*.incr.aof`: incremental commands
- `*.manifest`: records which files are currently in use

The benefit is that rewrite no longer needs to rename large files.

There is also no longer the problem of AOF becoming unavailable due to a failed rewrite.

`appendfsync` has three values: `always` fsyncs every command, reducing throughput by an order of magnitude.

`everysec` is the default and recommended compromise, while `no` leaves flush timing to the kernel.

## High Availability

### Master-Replica Replication

After a replica executes `REPLICAOF host port`, it goes through three steps.

Establish a connection and `PING`, then authenticate, send `REPLCONF` to obtain the `runid` and `offset`, and finally issue `PSYNC`.

- If the `runid` matches and the offset is still within the master's `repl-backlog` (a ring buffer sized by `repl-backlog-size`), incremental synchronization is used, resending only the missing commands.
- Otherwise, full synchronization is used: the master runs `BGSAVE` to generate and transfer an RDB file. New writes during this period are buffered in the client buffer and sent after the RDB transfer completes.

Replication is asynchronous; the master returns to the client after executing a command without waiting for replica acknowledgment.

Network jitter or a replica being blocked long enough to exceed `repl-backlog-size` will degrade replication to a full sync.

This is a common cause of sudden replication lag and saturated network traffic. Increasing `repl-backlog-size` can mitigate it.

### Sentinel

Sentinel is itself an independent process, usually deployed as 3 or 5 instances. It monitors masters and replicas, performs failover, and provides clients with the new master address.

Detection has two layers.

A single Sentinel marks the master subjectively down (SDOWN) if it cannot ping it within `down-after-milliseconds`.

Only when `quorum` Sentinels agree is it marked objectively down (ODOWN) and an election triggered.

There are two easy misconfigurations:

- `quorum` only determines when to declare the master down; actual failover requires a majority of Sentinels to elect a leader (N/2+1). So with 3 Sentinels and `quorum` set to 2, if 2 Sentinels go down, failover still cannot happen.
- After failover, the old master is demoted to a replica when it recovers. If clients cache the address, they need Sentinel awareness or the client library's subscription mechanism to update it; otherwise they will keep writing to the old master.

I calculate `quorum` and the majority required for leader election separately; do not mix these two numbers.

### Cluster

Cluster shards by slot. The 16,384 slots are evenly distributed among masters, and each master has several replicas.

The slot count is fixed at 16,384 rather than a larger number because nodes exchange slot bitmaps via gossip, and the bitmap size directly affects heartbeat packet size.

```c
unsigned int keyHashSlot(char *key, int keylen) {
    return crc16(key, keylen) & 16383;
}
```

Note that this is bitwise AND with 16383 after CRC16, not hashing the key and then taking a modulo.

Bitwise AND requires the slot count to be a power of two, which is where 16,384 comes from.

The hash tag rule is: if the key contains `{...}`, only the part inside the braces is used for CRC16.

`{user:1}:name` and `{user:1}:age` land in the same slot.

Multi-key commands (`MGET`, `SUNION`, Lua, transactions) must use hash tags to ensure they land in the same slot; otherwise they report `CROSSSLOT Keys in request don't hash to the same slot`.

There are four full conditions for failover:

1. The replica has lost contact with its master for longer than `cluster-node-timeout`, and the master is marked `FAIL` by a majority of slot-owning masters.
2. The replica checks whether its own data is too stale (`cluster-replica-validity-factor`); if it is too stale, it does not participate in the election.
3. It solicits votes from slot-owning masters; if it gets a majority, it is promoted and takes over the original master's slots.
4. The remaining replicas switch to replicating the new master.

When a single master goes down but the cluster as a whole loses the majority of masters, the cluster stops serving and reports `CLUSTERDOWN`.

For example, in a 3-master, 3-replica cluster with 2 masters down, this is the behavior of `cluster-require-full-coverage yes` (the default).

### Consistency Boundaries

Redis replication is asynchronous; writes on the master that have not yet been synchronized at the moment of failure will be lost.

`WAIT` can block the client until the specified number of replicas acknowledge:

```redis
SET key value
WAIT 1 0
```

It returns the number of replicas that actually acknowledged; `0` means no timeout.

However, it only guarantees that writes have reached N replicas, not that they have been persisted to disk.

If one of these replicas is promoted to master, writes on the other replicas may still be rolled back.

`min-replicas-to-write` only rejects writes; it does not change replication semantics.

For scenarios requiring strong consistency, I would place the source of truth in storage that supports consensus.

## Common Issue Reference

Occasional timeouts with entries in `SLOWLOG` are commonly caused by `DEL` or `HGETALL` on a large key, or a full scan with `KEYS`.

Continuously rising memory and a sudden jump in `MEMORY USAGE` are commonly caused by a small collection's encoding converting to a hashtable, or large elements being put into a listpack.

A sudden increase in replication lag and doubled traffic are commonly caused by a full sync, an insufficient `repl-backlog-size`, or a blocked replica.

If Sentinel does not fail over, check whether the number of Sentinels is below a majority, or whether `quorum` is misconfigured relative to the instance count.

For `CROSSSLOT` or `MOVED` loops, check whether multi-key commands use a hash tag and whether the client handles redirects.

`OOM command not allowed` means `maxmemory` is exhausted and `maxmemory-policy` is `noeviction`.

## Related Reading

- [Kafka Storage and Replication Mechanisms](/en/backend/kafka): an asynchronous messaging path beyond caching
- [Spring Boot Auto-Configuration and Startup Flow](/en/backend/springBoot): where cache integration and invalidation policies are implemented
- [Spring Container, AOP, and Declarative Transaction Implementation](/en/backend/spring): the relationship between caching and container beans
- [AES vs RSA: Choosing Symmetric or Asymmetric Encryption](/en/security/aes): how to encrypt sensitive data in the cache

## References

- [Redis Official Documentation](https://redis.io/docs/latest/)
- [Redis Persistence (RDB / AOF)](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/)
- [Redis Cluster Specification](https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/)
- [Sentinel High Availability Documentation](https://redis.io/docs/latest/operate/oss_and_stack/management/sentinel/)