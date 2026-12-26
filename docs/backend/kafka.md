---
isTimeLine: true
sticky: 3
title: Kafka 存储与复制机制
description: Kafka 的分区日志结构、副本同步与 ISR 选举、生产端分区与幂等、消费组 rebalance 机制。含 4.0 移除 ZooKeeper 后的配置变化，以及 acks 与 min.insync.replicas 的正确搭配。
date: 2024-05-20
updated: 2026-10-31
tags:
- Kafka
- 分布式系统
- 流处理
categories:
- 后端技术
- Backend
head:
- - meta
  - name: keywords
    content: Kafka,分区副本,ISR,KRaft,acks,min.insync.replicas,消费组 rebalance,幂等生产者
---
# Kafka 存储与复制机制

Kafka 的配置调不好，问题常常出在几个互相依赖的参数上。

`acks`、`min.insync.replicas`、`max.poll.interval.ms` 是其中最常出问题的三个。

这篇按存储、生产端、副本、消费端的顺序讲机制，最后说这几个参数怎么搭配。

## 先记住三件事

顺序只在分区内成立。要全局有序就得单分区，代价是没有并行度。

可靠性要 `acks=all`、`min.insync.replicas>=2`、`replication.factor>=3` 三者凑齐，缺一个都算不上真可靠。

分区数只能增不能减，初始值要一次算对。

## 几个核心概念

Topic 是消息的逻辑分类，Partition 是 Topic 的物理分片。

Partition 也是有序日志的最小单位。

Broker 是 Kafka 的服务节点，一个分区在同一时刻只有一个 leader 副本在这里提供服务。

Replica 是副本，分布在不同 broker 上。

Consumer Group 是消费组，组内每个分区只被一个消费者消费。

### 关于 ZooKeeper

Kafka 2.8 引入 KRaft，用内部 Raft 共识替代 ZooKeeper。

3.3 起生产可用，4.0 已经完全不支持 ZooKeeper 了。

新集群直接上 KRaft：

```properties
process.roles=broker,controller
node.id=1
controller.quorum.voters=1@host1:9093,2@host2:9093,3@host3:9093
```

老教程里的 `zookeeper.connect` 在 4.x 已无意义。

## 存储：分区就是追加日志

每个分区在磁盘上是若干日志段，比如 `00000000000000000000.log` 加 `.index`、`.timeindex`。

写入永远追加到当前活跃段的末尾，磁盘顺序写因此成为可能。

顺序写的吞吐远高于随机写。

段满之后滚动新段，阈值是 `segment.bytes`，默认 1GB。

`.index` 是偏移量到物理位置的稀疏索引，`.timeindex` 是时间戳到偏移量的索引。

有了这两个索引，按 offset 或按时间查都不用全扫。

网上不少「源码解析」贴出的 `public class LogSegment { ... }` 只是示意，照抄编译不过。

`LogSegment`、`ReplicaManager` 是 Kafka 内部实现，源码里存在，但不作为 API 使用。

清理策略有两种。

`cleanup.policy=delete` 按 `retention.ms` 或 `retention.bytes` 删除旧段。

`cleanup.policy=compact` 每个 key 只保留最新值，适合状态快照类 topic，比如 `__consumer_offsets`。

## 生产端

### 分区怎么选

Kafka 2.4 之后，默认分区器是粘性分区（Sticky Partitioner）。

3.3 起它收敛为 `BuiltInPartitioner`。

没有 key 的消息先填满一个批次再换分区，不逐条轮询。

轮询会把批次变小，请求数跟着变多。

有 key 时按 `murmur2(key) % 分区数` 落位，相同 key 恒定落同一分区，这是顺序性的来源。

没有 key 就走粘性分区，不保证顺序。

显式指定分区时，直接用给定的分区。

老版本里的 `DefaultPartitioner` 类已废弃。

自定义分区器实现 `Partitioner` 接口即可，但多数场景没必要。

### 可靠性与幂等

```properties
# 生产端
acks=all
enable.idempotence=true
max.in.flight.requests.per.connection=5
retries=2147483647
```

开了 `enable.idempotence=true`，Kafka 给每个生产者分配 PID，并用序列号去重。

重试不会产生重复消息，写入侧从「至少一次」变成「恰好一次」，也不影响吞吐。

`acks` 有三个取值。

`acks=0` 发出去就当成功，丢消息也感知不到。

`acks=1` leader 写入即返回，leader 宕机且未同步时会丢消息。

`acks=all`（即 `-1`）要 ISR 全部写入才返回，得配合 `min.insync.replicas`。

`acks=all` 配 `min.insync.replicas=1`，ISR 只剩 leader 也算成功，等于 `acks=1`。

正确组合是 `replication.factor=3`、`min.insync.replicas=2`、`acks=all`，能容忍 1 个 broker 故障不丢数据。

对我来说这三个值就是默认组合，动其中任何一个都得先想清楚代价。

### 批处理配置

```properties
batch.size=32768        # 单批次字节上限，太小则频繁发请求
linger.ms=5             # 最多等 5ms 凑批，用少量延迟换吞吐
compression.type=lz4    # lz4 在多数场景是吞吐/CPU 的平衡点
buffer.memory=67108864
```

`linger.ms=0` 是默认值，高吞吐场景下批次几乎总是只有一条，`batch.size` 形同虚设。

## 副本与选举

每个分区 1 个 leader 加 N 个 follower，读写都走 leader，follower 主动 fetch 拉取。

ISR（In-Sync Replicas）是与 leader 保持同步的副本集合，包含 leader 自己。

副本落后超过 `replica.lag.time.max.ms`（默认 30s）会被踢出 ISR。

leader 失效时，Controller 从 ISR 里选新 leader。

`unclean.leader.election.enable` 默认是 `false`。

打开它，非 ISR 副本也能当 leader，可用性优先但可能丢数据。

默认关闭是对的，除非你明确愿意拿丢数据换可用性。

### 分区数怎么定

```bash
# 只能增加
kafka-topics.sh --bootstrap-server localhost:9092 \
  --alter --topic my-topic --partitions 12
```

先算目标吞吐（MB/s）除以单分区实测吞吐，单分区一般在 10-50 MB/s，除出来是分区数的下限。

消费者最大并行度等于分区数，分区数不能少于预期的消费者数。

分区不是越多越好：每个分区在 broker 上都占文件句柄和内存，数千个分区会显著拖慢 controller 的故障恢复。

我一般先按吞吐算下限，再按消费者数往上取。

## 消费端

### 位移与提交

位移存在内部 topic `__consumer_offsets` 里。

`enable.auto.commit=true` 时按 `auto.commit.interval.ms` 批量提交，可能重复消费。

提交前崩溃、重启后从上次提交点重放，就是这么来的。

需要精确控制就关掉自动提交，处理完业务逻辑后手动 `commitSync()`。

批处理里用 `commitAsync()`，最后拿 `commitSync()` 兜底。

### Rebalance

消费者数量变化、分区数变化、消费者掉线（超过 `session.timeout.ms`）都会触发 rebalance。

rebalance 期间整个消费组暂停消费，也就是 stop-the-world。

`partition.assignment.strategy=CooperativeStickyAssignor` 走增量式 rebalance，只迁移必要分区，不全体暂停。

`max.poll.interval.ms` 是两次 poll 的最大间隔，超时即视为消费者掉线。

处理慢的任务要调大这个值，或者减少 `max.poll.records`。

`session.timeout.ms` 是心跳超时，与 `heartbeat.interval.ms` 成比例，一般 3:1。

消费一段时间后反复 rebalance，几乎都是 `max.poll.interval.ms` 太小或单批处理太慢。

### 消费慢怎么办

```properties
max.poll.records=500
fetch.min.bytes=1
```

先把 `max.poll.records` 调小，保证单次处理时长小于 `max.poll.interval.ms`。

真正的瓶颈在业务处理时，加消费者比加线程管用。

分区数的上限就是并行度上限。

## 它为什么快

- 顺序写：追加日志，避免磁盘寻道
- 零拷贝：`sendfile` 把页缓存直接送网卡，省掉用户态拷贝
- 批处理加压缩：一次请求带一批，压缩后在网络与磁盘两侧都省
- 分区并行：多分区分散在不同 broker
- 页缓存：读写都优先命中 OS 页缓存，尽量不用 JVM 堆

零拷贝的收益依赖消费者跟得上生产速度。

消费者落后太多时走的是磁盘读，顺序写的优势还在，延迟会上升。

## 常见故障对照

| 现象 | 常见原因 |
|---|---|
| 生产端 `TimeoutException` | `acks=all` 但 ISR 不足（broker 挂了或 `min.insync.replicas` 过高） |
| 消费延迟持续增长 | 消费者数 < 分区数，或单条处理太慢触发 rebalance |
| 反复 rebalance | `max.poll.interval.ms` 太小 / 处理逻辑阻塞 |
| 磁盘写满 | `retention.bytes` 没设，或 `cleanup.policy=compact` 但 key 无限增长 |
| 消息顺序错乱 | 无 key 走了粘性分区，或生产端 `max.in.flight` > 1 且关闭幂等 |

## 相关阅读

- [Redis 原理与高可用方案](/backend/redis)：缓存与消息队列的分工
- [Spring Boot 自动配置与启动流程](/backend/springBoot)：Spring 侧的消费者配置
- [Netty 的事件循环、Pipeline 与零拷贝](/backend/netty)：高吞吐场景下的自定义网络协议

## 参考

- [Kafka 官方文档：设计与实现](https://kafka.apache.org/documentation/#design)
- [KIP-500: Replace ZooKeeper with a Self-Managed Metadata Quorum](https://cwiki.apache.org/confluence/spaces/KAFKA/pages/123898922/KIP-500+Replace+ZooKeeper+with+a+Self-Managed+Metadata+Quorum)
- [KIP-429: Kafka Consumer Incremental Rebalance Protocol](https://cwiki.apache.org/confluence/spaces/KAFKA/pages/103090108/KIP-429+Kafka+Consumer+Incremental+Rebalance+Protocol)
- [Kafka 生产者配置](https://kafka.apache.org/documentation/#producerconfigs)
