---
isTimeLine: true
title: Redis 变慢：单线程、编码与切主
description: 从单实例 15 万 QPS 时 used_cpu_sys 打满、主从抖动退化成全量同步这些现场出发，讲事件循环与 6.0 多线程 I/O、阻塞命令、listpack 与 SDS 编码、fork 快照和 AOF 多文件，以及 Sentinel、Cluster 的选主条件和切主丢数边界。
date: 2024-10-14
updated: 2026-12-31
tags:
- Redis
- 缓存
- 高性能
categories:
- 后端技术
- Backend
- 数据库技术
head:
- - meta
  - name: keywords
    content: Redis,内存数据库,高性能,高可用性,SDS,listpack,压缩列表,哈希槽,Cluster,Sentinel
---

# Redis 变慢：单线程、编码与切主

压测单实例 Redis 时，QPS 刚到 15 万，`used_cpu_sys` 就顶到 90% 以上，单条命令本身并不慢。把 `io-threads` 调到 4，吞吐能再抬一截，但长尾延迟开始抖动；而在一套主从上，一次网络抖动就让从节点退化成全量同步，延迟翻了几倍。顺着命令执行、内存编码和复制分片这三层往下查，才能判断该调哪个参数。

## 单线程为什么慢：epoll 与 I/O 线程

Redis 用一个事件循环同时监听所有客户端连接，Linux 上用的是 `epoll`；可读、可写和定时任务都被翻译成事件回调。单个线程就足以扛住上万连接，省掉了每连接一线程的栈和上下文切换开销，代价是所有命令排在同一条队列里，任何一条慢命令都会把后面的请求一起堵住。

```c
int main(int argc, char **argv) {
    initServer();
    aeMain(server.el);          // 事件循环，内含 aeProcessEvents
    aeDeleteEventLoop(server.el);
    return 0;
}
```

`aeMain` 的循环顺序很固定：先处理到期的时间事件，再阻塞等待文件事件，处理完文件事件后跑 `beforeSleep`。AOF 缓冲区正是在 `beforeSleep` 里刷盘，集群消息也在这里处理，所以一次刷盘抖动会直接反映到下一轮事件循环的延迟上。

### 6.0 之后的多线程 I/O

`io-threads` 默认是 1，也就是不开；设为 4 时，命令的读取、协议解析和回复写回会分散到多个线程，命令执行仍然留在主线程，所以数据结构不需要考虑并发安全。收益只有在网络 I/O 先成为瓶颈时才会出现，典型信号是单实例 CPU 打满而系统态占比偏高；纯内存操作密集的场景把线程调大，反而会增加线程同步开销。

```properties
io-threads 4
io-threads-do-reads yes
```

## 一条命令卡住全实例：大 key 与慢操作

`KEYS *` 和 `HGETALL` 大 hash 会一次性遍历全部元素，复杂度是 O(N)；`DEL` 大 key 的内存释放也在调用方线程完成，`FLUSHALL`、`SAVE` 则是全量遍历或同步落盘。这些操作都挤在唯一的主线程上，执行期间其他客户端只能排队，`SLOWLOG` 里的偶发超时多半来自这里。

Lua 脚本一旦执行超过 `lua-time-limit` 就不可中断，只能用 `SCRIPT KILL` 终止，前提是脚本还没有写过数据。主线程上的压力还有一部分来自内存回收：`used_memory > maxmemory` 时的淘汰同样在主线程做，采样数量由 `maxmemory-samples` 控制。

删大 key 改用 `UNLINK`，把释放交给后台线程；遍历改用游标式的 `SCAN`，每次只返回少量元素，避免一次扫完整个库。

## 小集合省内存：listpack 的代价

所有值在 Redis 里都包装成 `robj`，`type` 是 string、list、hash、set、zset 五种逻辑类型之一，`encoding` 才决定实际的内存布局。`refcount` 让 0~9999 的整数共享同一份对象，`OBJECT ENCODING key` 可以直接看到某个 key 当前的编码。

```c
struct redisObject {
    unsigned type:4;
    unsigned encoding:4;
    unsigned lru:LRU_BITS;   /* LRU 时间戳，开启 LFU 时存访问计数 */
    int refcount;
    void *ptr;
};
```

带 `max-listpack` 字样的参数控制小集合用什么编码，超过阈值或元素长度超限就转成常规结构；元素长度上限由 `*-max-listpack-value` 控制，默认 64，转成 `hashtable` 或 `skiplist` 等。转换是单向的，删到阈值以下也不会转回来，这也是一个 hash 写进去几十万字段后内存翻几倍的原因。

| 类型 | 小集合编码 | 阈值参数 |
|---|---|---|
| string | `int` / `embstr` | 44 字节以内用 `embstr` |
| hash | `listpack` | `hash-max-listpack-entries` |
| list | `quicklist`（节点是 listpack） | `list-max-listpack-size` |
| set | `intset`（全整数） | `set-max-intset-entries` |
| zset | `listpack` | `zset-max-listpack-entries` |

Redis 7.0 起 hash、zset 的小集合编码改为 `listpack`，7.2 起 list 的 quicklist 节点也统一为 listpack，`ziplist` 只剩旧的 RDB 兼容读取路径保留。`listpack` 去掉了 `ziplist` 的 `zltail` 字段和 `prevlen` 链式长度，因此没有级联更新问题，整体布局只有一行：

```
<total-bytes><num-elements><entry>...<entry><0xFF>
```

每个 entry 由编码字节、数据、变长 `backlen` 组成，`backlen` 记录自身长度，用于从后往前遍历，替代了 ziplist 里会导致级联更新的 `prevlen`。省内存的原理是整数按实际大小编码，有 7 位、13 位、16/24/32/64 位几种；字符串去掉指针和结构体头，元素连续存放不产生碎片，代价是插入删除为 O(N) 内存移动，所以只在小集合上使用。

## 字符串：SDS 头与预分配

Redis 没有直接用 C 字符串，3.2 之后按长度分为 `sdshdr5/8/16/32/64` 五种头，按需选最小的一种：

```c
struct __attribute__ ((__packed__)) sdshdr8 {
    uint8_t len;        /* 已用长度 */
    uint8_t alloc;      /* 已分配容量，不含头和结尾 \0 */
    unsigned char flags;/* 低 3 位标识头类型 */
    char buf[];
};
```

这样换来四条性质：`len` 直接可得，`STRLEN` 是 O(1)，不必像 C 那样扫到 `\0`；追加前检查 `alloc`，不够就扩容，不会越界；扩容采用预分配（小于 1MB 时翻倍，大于 1MB 时多留 1MB），配合 `alloc` 记录容量，连续 `APPEND` 的 `realloc` 次数大幅减少；长度由 `len` 决定而非 `\0`，可以存任意二进制，包括 `\0`。

`embstr` 是把 `robj` 和 `sdshdr8` 放在一块连续内存里一次分配，长度 ≤44 字节时使用，省掉一次 `malloc`；超过则用 `raw`，`ptr` 单独指向 SDS。

## 持久化：fork 峰值与 AOF 多文件

持久化有 RDB、AOF 和两者混合三种方式：RDB 靠 `save` 规则或 `BGSAVE` 触发，丢失窗口是两次快照之间；AOF 在 `everysec` 下每秒刷盘，最多丢约 1 秒；混合模式在 AOF 重写时以 RDB 打头，丢失窗口同样约 1 秒。

### RDB 与 fork 的代价

`BGSAVE` 通过 `fork` 出子进程写快照，父进程继续服务，靠 COW（写时复制）共享内存页。写入越频繁，需要复制的页越多，内存峰值可能接近两倍，所以配置 `maxmemory` 时要给 fork 留余量。`SAVE` 是同步的，会阻塞整个实例直到写完，生产环境只用 `BGSAVE`。

### AOF 的多文件格式

7.0 之前 AOF 是单个文件，重写时靠 `aof-rewrite-incremental-fsync` 缓解磁盘抖动；7.0 起改为 `appenddirname` 目录下的三部分：`*.base.rdb` 是重写生成的基础快照（RDB 格式），`*.incr.aof` 记录增量命令，`*.manifest` 记录当前使用了哪些文件。好处是重写不再需要重命名大文件，也不再有重写失败导致 AOF 不可用的问题。

`appendfsync` 有三个取值：`always` 每条命令都 fsync，吞吐下降一个量级；`everysec` 是默认且推荐的折中；`no` 交给内核决定刷盘时机。

## 主从复制：异步与全量同步

从节点执行 `REPLICAOF host port` 后分三步：建立连接并 `PING`，认证后发 `REPLCONF` 拿到 `runid` 和 `offset`，最后发 `PSYNC`。`runid` 匹配且偏移量落在 master 的 `repl-backlog`（环形缓冲区，大小 `repl-backlog-size`）内，走增量同步，只补发缺失的命令；否则走全量同步，主节点 `BGSAVE` 生成 RDB 传输，期间的新写入缓存在 client buffer 里，RDB 传完再补发。

复制是异步的，主节点执行完命令就返回客户端，不等从节点确认。网络抖动或从节点阻塞超过 `repl-backlog-size` 就会退化成全量同步，这是主从延迟突然变大、网络流量打满的常见原因，加大 `repl-backlog-size` 可以缓解。

## Sentinel：quorum 与多数派

Sentinel 本身是一个独立进程，通常部署 3 或 5 个，负责监控主从、执行切换并向客户端提供新主地址。判定分两层：单个 Sentinel 在 `down-after-milliseconds` 内 ping 不通就标记主观下线（SDOWN），达到 `quorum` 个 Sentinel 都这么认为，才标记客观下线（ODOWN）并触发选举。

容易配错的有两点：`quorum` 只决定何时判定下线，真正执行切换需要多数 Sentinel 选出 leader（N/2+1），所以 3 个 Sentinel 的 `quorum` 写 2 时，挂掉 2 个仍然无法切换；切换后旧主恢复会被降级为从节点，客户端如果缓存了地址，需要靠 Sentinel 感知或客户端库的订阅机制更新，否则会一直写旧主。这两个数字要分开算，别把判定下线和选主多数派混在一起。

## Cluster：16384 个槽与 CROSSSLOT

Cluster 按槽分片，16384 个槽平均分给各主节点，每个主节点带若干从节点。槽数固定为 16384，是因为节点间用 gossip 交换槽位位图，位图大小直接影响心跳包体积。

```c
unsigned int keyHashSlot(char *key, int keylen) {
    return crc16(key, keylen) & 16383;
}
```

算法是 CRC16 后按位与 16383，不是对 key 做哈希再取模；位与要求槽数是 2 的幂，这也是 16384 的由来。hash tag 的规则是 key 含 `{...}` 时，只对花括号内的部分做 CRC16，`{user:1}:name` 和 `{user:1}:age` 会落到同一槽；跨 key 命令（`MGET`、`SUNION`、Lua、事务）必须靠它同槽，否则报 `CROSSSLOT Keys in request don't hash to the same slot`。

故障转移要同时满足四个条件：从节点与主节点失联超过 `cluster-node-timeout`，且主节点被多数持有槽的主节点标记为 `FAIL`；从节点检查自身数据是否过旧（`cluster-replica-validity-factor`），太旧则不参选；向持有槽的主节点拉票，拿到过半数即晋升，并接管原主节点的槽；其余从节点改为复制新主。

只挂一个主节点但集群整体失去多数主节点时，集群会停止服务并报 `CLUSTERDOWN`。例如 3 主 3 从里挂了 2 个主，这是 `cluster-require-full-coverage yes`（默认）的行为。

## 切主会丢多少：WAIT 的边界

Redis 复制是异步的，主节点执行完命令就返回客户端，故障瞬间尚未同步的写入会丢失。`WAIT` 可以让客户端阻塞到指定数量的副本确认：

```redis
SET key value
WAIT 1 0
```

返回实际确认的副本数，`0` 表示不设超时；但它只保证写入已到达 N 个副本，不保证落盘。这些副本中若有一个被提升为主，其余副本上的写入仍可能被回滚，`min-replicas-to-write` 只是拒绝写入，不改变复制语义。需要强一致的场景，判定依据应该放在支持共识的存储里。

## 常见故障：先查哪一层

- 偶发超时、`SLOWLOG` 有记录：常见原因是大 key 的 `DEL`、`HGETALL`，或者 `KEYS` 全扫。
- 内存持续上涨、`MEMORY USAGE` 突增：常见原因是小集合编码转成 hashtable，或者 listpack 里塞了大元素。
- 主从延迟突然增大、流量翻倍：常见原因是全量同步，`repl-backlog-size` 不够或从节点阻塞。
- Sentinel 不切换：看 Sentinel 数量是否不足多数，或者 `quorum` 与实例数配错。
- `CROSSSLOT`、`MOVED` 循环：看多 key 命令是否用了 hash tag，客户端是否处理重定向。
- `OOM command not allowed`：说明 `maxmemory` 打满且 `maxmemory-policy` 为 `noeviction`。

## 相关阅读

- [Kafka acks=all 仍丢消息：ISR 与副本](/backend/kafka)：缓存之外的异步消息路径
- [Spring Boot 3 自动配置静默失效](/backend/springBoot)：缓存接入与失效策略的落地位置
- [Spring 注解失效：容器与代理链](/backend/spring)：缓存与容器 Bean 的关系
- [AES 别用 ECB，RSA 只包密钥](/security/aes)：缓存里敏感数据的加密方式

## 参考

- [Redis 官方文档](https://redis.io/docs/latest/)
- [Redis 持久化（RDB / AOF）](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/)
- [Redis Cluster 规范](https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/)
- [Sentinel 高可用文档](https://redis.io/docs/latest/operate/oss_and_stack/management/sentinel/)
