---
isTimeLine: true
sticky: 3
title: "acks=all Still Loses Messages: ISR and Replicas"
description: Starting from two real-world cases—messages still lost with acks=all and min.insync.replicas=1, and a consumer group repeatedly rebalancing—this post explains the interplay between partition logs and ISR election, the idempotent producer, offset commits, and max.poll.interval.ms, with a common-failure reference.
date: 2024-05-20
updated: 2026-12-31
tags:
- Kafka
- Distributed Systems
- Stream processing
categories:
- Backend Technology
- Backend
head:
- - meta
  - name: keywords
    content: Kafka,Partition replica,ISR,KRaft,acks,min.insync.replicas,Consumer group rebalance,Idempotent Producer
translatedFrom: a0e60244133ed313
---
# acks=all Still Loses Messages: ISR and Replicas

Even if the producer sets `acks` to `all` and sets the replication factor to 3, writes can still be lost: as long as `min.insync.replicas` is still 1, a write is still considered successful when the ISR shrinks to just the leader. Consumer-side stalls are more subtle: the entire group rebalances every few minutes, and the log repeatedly stops at `max.poll.interval.ms` timeouts. Of the two scenarios, one lies in the replica chain and the other in the consumer group, but behind both is the same set of mutually constraining parameters.

## Partition logs are append-only, and ordering holds only within a partition

A topic is the logical category of messages, and a partition is its physical shard and the smallest unit of ordered log. Replicas are distributed across different brokers. At any given time, only one leader replica of a partition serves requests, and within a consumer group each partition is consumed by only one consumer. Ordering holds only within a partition; to achieve global ordering, you have to put messages into a single partition, at the cost of losing parallelism.

Each partition on disk is a series of log segments, such as `00000000000000000000.log` plus `.index` and `.timeindex`. Writes are always appended to the end of the current active segment, which makes sequential disk writes possible and yields throughput far higher than random writes. When a segment is full, a new segment is rolled according to `segment.bytes`, which defaults to 1GB. `.index` is a sparse index from offsets to physical positions, and `.timeindex` is an index from timestamps to offsets, so lookups by offset or by time do not require a full scan.

Kafka's internal `LogSegment` and `ReplicaManager` exist in the source code but are not used as APIs. Many online “source code analysis” posts that show `public class LogSegment { ... }` are only illustrative; if you copy them verbatim, they will not compile. There are two cleanup policies: `cleanup.policy=delete` deletes old segments according to `retention.ms` or `retention.bytes`, while `cleanup.policy=compact` keeps only the latest value for each key, which is suitable for state-snapshot topics such as `__consumer_offsets`.

## If a replica falls out of the ISR for 30 seconds, it is out

Each partition has 1 leader and N followers. Reads and writes go through the leader, and followers fetch data actively. The ISR (In-Sync Replicas) is the set of replicas that stay in sync with the leader, including the leader itself. A replica that lags behind for longer than `replica.lag.time.max.ms` (default 30s) is removed from the ISR; when the leader fails, the Controller selects a new leader from the ISR. `unclean.leader.election.enable` defaults to `false`. If you enable it, non-ISR replicas can also become leader, prioritizing availability but potentially losing data. This default is correct unless you are explicitly willing to trade data loss for availability.

## ZooKeeper is no longer supported starting from 4.0

Kafka 2.8 introduced KRaft, which uses internal Raft consensus to replace ZooKeeper. It became production-ready in 3.3, and 4.0 no longer supports ZooKeeper at all. New clusters should use KRaft directly; `zookeeper.connect` in old tutorials is meaningless in 4.x.

```properties
process.roles=broker,controller
node.id=1
controller.quorum.voters=1@host1:9093,2@host2:9093,3@host3:9093
```

## acks=all needs enough ISR replicas

Producer-side reliability requires several configurations together: `acks=all`, `enable.idempotence=true`, `max.in.flight.requests.per.connection=5`, and `retries=2147483647`. With idempotence enabled, Kafka assigns each producer a PID and deduplicates using sequence numbers, so retries do not produce duplicate messages. The write side changes from “at least once” to “exactly once” without affecting throughput.

```properties
# 生产端
acks=all
enable.idempotence=true
max.in.flight.requests.per.connection=5
retries=2147483647
```

`acks` has three values: `acks=0` treats a send as successful once it is sent, so message loss goes unnoticed; `acks=1` returns after the leader writes, so messages can be lost if the leader crashes before synchronization; `acks=all` (that is, `-1`) returns only after all ISR replicas have written, and must be paired with `min.insync.replicas`. With `acks=all` and `min.insync.replicas=1`, a write still succeeds when the ISR contains only the leader, which is equivalent to `acks=1`. The correct combination is `replication.factor=3`, `min.insync.replicas=2`, and `acks=all`, which can tolerate 1 broker failure without losing data. These three values are suitable as a default combination; before changing any one of them, you must first calculate the cost.

## Without a key, sticky partitioning makes batches larger

After Kafka 2.4, the default partitioner is the Sticky Partitioner, which converged to `BuiltInPartitioner` starting from 3.3: messages without a key first fill one batch before switching partitions instead of polling partition by partition for each message. Per-message round-robin polling makes batches smaller and increases the number of requests.

When a key is present, a message is placed according to `murmur2(key) % 分区数`, so the same key always lands in the same partition; this is the source of ordering. Without a key, sticky partitioning is used and ordering is not guaranteed. When a partition is explicitly specified, the given partition is used directly. The `DefaultPartitioner` class in older versions is deprecated. A custom partitioner only needs to implement the `Partitioner` interface, which is unnecessary in most scenarios.

## With linger.ms=0, a batch contains only one message

```properties
batch.size=32768        # 单批次字节上限，太小则频繁发请求
linger.ms=5             # 最多等 5ms 凑批，用少量延迟换吞吐
compression.type=lz4    # lz4 在多数场景是吞吐/CPU 的平衡点
buffer.memory=67108864
```

`linger.ms=0` is the default. In high-throughput scenarios, batches almost always contain only one message, making `batch.size` effectively useless. Set `linger.ms` to 5 to trade a small amount of latency for throughput, and only then does `batch.size` become meaningful. Choose `lz4` for compression, which is the balance point between throughput and CPU in most scenarios. `buffer.memory=67108864` is the upper limit of the send buffer.

## Partition count can only increase; calculate the throughput lower bound first

The number of partitions can only increase, not decrease, so the initial value must be calculated correctly in one go. To expand, use `--alter --partitions` to submit the new value.

```bash
# 只能增加
kafka-topics.sh --bootstrap-server localhost:9092 \
  --alter --topic my-topic --partitions 12
```

First calculate target throughput (MB/s) divided by measured per-partition throughput. Per-partition throughput is generally 10-50 MB/s, and the result is the lower bound on the number of partitions. The maximum parallelism of consumers equals the number of partitions, so the partition count cannot be less than the expected number of consumers. More partitions are not always better: each partition occupies file handles and memory on the broker, and thousands of partitions will significantly slow down controller failover recovery. First calculate the lower bound by throughput, then round up according to the number of consumers.

## Auto-commit can replay; manual commit needs a fallback

Offsets are stored in the internal topic `__consumer_offsets`. When `enable.auto.commit=true`, offsets are committed in batches according to `auto.commit.interval.ms`. If the process crashes before a commit, it replays from the last committed point after restart; that is where duplicate consumption comes from. If you need precise control, disable auto-commit and manually call `commitSync()` after processing the business logic. For batch processing, use `commitAsync()`, and finally use `commitSync()` as a fallback.

## One rebalance stalls the entire group

Changes in the number of consumers, changes in the number of partitions, and consumer disconnections (exceeding `session.timeout.ms`) all trigger a rebalance. During a rebalance, the entire consumer group pauses consumption, which is a stop-the-world event. `partition.assignment.strategy=CooperativeStickyAssignor` uses incremental rebalancing, migrating only the necessary partitions without pausing everyone. `session.timeout.ms` is the heartbeat timeout and is proportional to `heartbeat.interval.ms`, generally at a ratio of 3:1. `max.poll.interval.ms` is the maximum interval between two polls; exceeding it treats the consumer as disconnected. For slow-processing tasks, increase this value or reduce `max.poll.records`. Repeated rebalances after consuming for a while are almost always caused by `max.poll.interval.ms` being too small or a single batch taking too long to process.

## When consumption is slow, adjust max.poll.records first

```properties
max.poll.records=500
fetch.min.bytes=1
```

When consumption cannot keep up, first reduce `max.poll.records` to ensure that the processing time for one batch is less than `max.poll.interval.ms`; `fetch.min.bytes=1` lets the consumer fetch data as soon as it is available without waiting for accumulation. When the real bottleneck is business processing, adding consumers is more effective than adding threads; the upper limit on the number of partitions is the upper limit on parallelism.

## Zero-Copy Breaks Down When Consumers Can't Keep Up

Sequential writes are the prerequisite for these mechanisms: an append-only log avoids disk seeking, and `sendfile` zero-copy then pushes page cache straight to the NIC, eliminating the user-space copy. Batching plus compression reduces overhead on both the disk and network sides of a single request, while multiple partitions spread load across different brokers; both reads and writes hit the OS page cache first, avoiding the JVM heap as much as possible. This combination only holds when consumers can keep up with the production rate: when consumers fall too far behind, reads come from disk, and although the advantage of sequential writes remains, latency rises.

## Which Parameter Each of the Five Errors Points To

| Symptom | Common Cause |
|---|---|
| Producer-side `TimeoutException` | `acks=all` but insufficient ISR (a broker is down or `min.insync.replicas` is too high) |
| Consumer lag keeps growing | Consumer count < partition count, or per-message processing is too slow and triggers a rebalance |
| Repeated rebalances | `max.poll.interval.ms` is too small / processing logic blocks |
| Disk full | `retention.bytes` is unset, or `cleanup.policy=compact` but keys grow without bound |
| Out-of-order messages | No key means sticky partitioning, or producer `max.in.flight` > 1 with idempotence disabled |

## Related Reading

- [Redis Slowdown: Single Thread, Encoding, and Master Switchover](/en/backend/redis): the division of labor between cache and message queue
- [Spring Boot 3 Auto-Configuration Silent Failure](/en/backend/springBoot): consumer configuration on the Spring side
- [Netty: one thread handles hundreds of connections](/en/backend/netty): custom network protocols in high-throughput scenarios

## References

- [Kafka Official Documentation: Design and Implementation](https://kafka.apache.org/documentation/#design)
- [KIP-500: Replace ZooKeeper with a Self-Managed Metadata Quorum](https://cwiki.apache.org/confluence/spaces/KAFKA/pages/123898922/KIP-500+Replace+ZooKeeper+with+a+Self-Managed+Metadata+Quorum)
- [KIP-429: Kafka Consumer Incremental Rebalance Protocol](https://cwiki.apache.org/confluence/spaces/KAFKA/pages/103090108/KIP-429+Kafka+Consumer+Incremental+Rebalance+Protocol)
- [Kafka Producer Configuration](https://kafka.apache.org/documentation/#producerconfigs)