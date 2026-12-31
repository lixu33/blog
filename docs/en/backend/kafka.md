---
isTimeLine: true
sticky: 3
title: "Kafka acks=all Still Loses Messages: ISR and Replicas"
description: Starting from two real-world cases—messages still lost with acks=all plus min.insync.replicas=1, and consumer groups rebalancing repeatedly—this post explains how partition logs and ISR election, idempotent producers, offset commits, and max.poll.interval.ms interact, with a common-failure comparison table.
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
    content: Kafka,Partition Replicas,ISR,KRaft,acks,min.insync.replicas,Consumer group rebalance,Idempotent Producer
translatedFrom: bef6503bfa32320e
---
# Kafka acks=all Still Loses Messages: ISR and Replicas

Even if the producer changes `acks` to `all` and the replication factor to 3, writes can still be lost: as long as `min.insync.replicas` remains 1, a write is still considered successful when the ISR shrinks to just the leader. Consumer stalls are more subtle: the whole group rebalances every few minutes, and the logs repeatedly stop at `max.poll.interval.ms` timeouts. One symptom is on the replication chain and the other is on the consumer group, but behind both is the same set of interdependent parameters.

## The partition log is append-only, and ordering holds only within a partition

A topic is a logical category of messages; a partition is its physical shard and the smallest unit of an ordered log. Replicas are distributed across different brokers. At any given time, only one leader replica serves a partition, and within a consumer group each partition is consumed by only one consumer. Ordering holds only within a partition. To get global ordering, you must put all messages into a single partition, at the cost of parallelism.

On disk, each partition is a sequence of log segments, such as `00000000000000000000.log` plus `.index` and `.timeindex`. Writes are always appended to the end of the current active segment, which makes sequential disk writes possible and yields throughput far higher than random writes. When a segment fills up, a new one rolls over according to `segment.bytes`, defaulting to 1GB. `.index` is a sparse index from offsets to physical positions, while `.timeindex` maps timestamps to offsets, so lookups by offset or time do not require a full scan.

Kafka's internal `LogSegment` and `ReplicaManager` exist in the source code, but they are not used as an API. Many online "source code analysis" posts showing `public class LogSegment { ... }` are only illustrative; copying them verbatim will not compile. There are two cleanup policies: `cleanup.policy=delete` deletes old segments according to `retention.ms` or `retention.bytes`; `cleanup.policy=compact` keeps only the latest value for each key, which suits state-snapshot topics such as `__consumer_offsets`.

## Out of ISR for 30 seconds means the replica is evicted

Each partition has 1 leader plus N followers. Reads and writes go through the leader, and followers actively fetch data. The ISR (In-Sync Replicas) is the set of replicas synchronized with the leader, including the leader itself. A replica that falls more than `replica.lag.time.max.ms` behind (default 30s) is removed from the ISR; when the leader fails, the Controller selects a new leader from the ISR. `unclean.leader.election.enable` defaults to `false`. If enabled, non-ISR replicas can also become leader, favoring availability but risking data loss. This default is correct unless you are explicitly willing to trade data loss for availability.

## ZooKeeper is no longer supported starting with 4.0

Kafka 2.8 introduced KRaft, replacing ZooKeeper with internal Raft consensus. It became production-ready in 3.3, and 4.0 no longer supports ZooKeeper at all. New clusters should go straight to KRaft; `zookeeper.connect` from older tutorials is meaningless in 4.x.

```properties
process.roles=broker,controller
node.id=1
controller.quorum.voters=1@host1:9093,2@host2:9093,3@host3:9093
```

## acks=all must be paired with enough ISR replicas

Producer reliability requires several settings together: `acks=all`, `enable.idempotence=true`, `max.in.flight.requests.per.connection=5`, and `retries=2147483647`. With idempotence enabled, Kafka assigns each producer a PID and deduplicates using sequence numbers, so retries do not produce duplicate messages. On the write side, this changes "at least once" into "exactly once" without affecting throughput.

```properties
# 生产端
acks=all
enable.idempotence=true
max.in.flight.requests.per.connection=5
retries=2147483647
```

`acks` has three values: with `acks=0`, a send is considered successful as soon as it is sent, so message loss goes unnoticed; with `acks=1`, the request returns once the leader writes it, so messages can be lost if the leader fails before synchronization; with `acks=all` (that is, `-1`), the request returns only after all ISR replicas have written it, and it must be paired with `min.insync.replicas`. With `acks=all` and `min.insync.replicas=1`, a write still succeeds when the ISR contains only the leader, which is equivalent to `acks=1`. The correct combination is `replication.factor=3`, `min.insync.replicas=2`, and `acks=all`, which can tolerate one broker failure without losing data. These three values make a good default combination; changing any one of them requires calculating the trade-off first.

## Without a key, sticky partitioning makes batches larger

Since Kafka 2.4, the default partitioner has been the Sticky Partitioner, consolidated into `BuiltInPartitioner` starting in 3.3: messages without a key fill one batch before switching partitions instead of rotating per record. Per-record round-robin makes batches smaller and increases the number of requests.

With a key, the partition is `murmur2(key) % 分区数`; the same key always lands in the same partition, which is the source of ordering. Without a key, sticky partitioning is used and ordering is not guaranteed. When a partition is specified explicitly, that partition is used directly. The `DefaultPartitioner` class in older versions is deprecated; a custom partitioner only needs to implement the `Partitioner` interface, which is unnecessary in most cases.

## With linger.ms=0, batches contain only one record

```properties
batch.size=32768        # 单批次字节上限，太小则频繁发请求
linger.ms=5             # 最多等 5ms 凑批，用少量延迟换吞吐
compression.type=lz4    # lz4 在多数场景是吞吐/CPU 的平衡点
buffer.memory=67108864
```

`linger.ms=0` is the default. In high-throughput scenarios, batches almost always contain only one record, making `batch.size` effectively useless. Raising `linger.ms` to 5 trades a small amount of latency for throughput and makes `batch.size` meaningful. Choose `lz4` for compression; in most scenarios it is the balance point between throughput and CPU. `buffer.memory=67108864` is the upper limit of the send buffer.

## Partition count can only increase; calculate the throughput lower bound first

The partition count can only be increased, not decreased, so the initial value must be calculated correctly in one go. To expand it, use `--alter --partitions` to submit the new value.

```bash
# 只能增加
kafka-topics.sh --bootstrap-server localhost:9092 \
  --alter --topic my-topic --partitions 12
```

First divide the target throughput (MB/s) by the measured throughput of a single partition. A single partition is generally 10-50 MB/s, and the result is the lower bound on the partition count. The maximum consumer parallelism equals the partition count, so the partition count cannot be less than the expected number of consumers. More partitions is not always better: each partition consumes file handles and memory on the broker, and thousands of partitions significantly slow down controller failover. Calculate the lower bound from throughput first, then raise it according to the consumer count.

## Auto-commit replays messages; manual commit needs a fallback

Offsets are stored in the internal topic `__consumer_offsets`. With `enable.auto.commit=true`, offsets are committed in batches according to `auto.commit.interval.ms`. If the consumer crashes before committing, it replays from the last committed offset after restart, which is how duplicate consumption happens. If you need precise control, disable auto-commit and call `commitSync()` manually after processing the business logic. In batch processing, use `commitAsync()` and finish with `commitSync()` as a fallback.

## One rebalance stops the whole group

A change in the number of consumers, a change in the number of partitions, or a consumer going offline (exceeding `session.timeout.ms`) triggers a rebalance. During this period, the entire consumer group pauses consumption, which is stop-the-world. `partition.assignment.strategy=CooperativeStickyAssignor` uses incremental rebalancing, migrating only the necessary partitions without pausing the whole group. `session.timeout.ms` is the heartbeat timeout and is proportional to `heartbeat.interval.ms`, typically at a 3:1 ratio. `max.poll.interval.ms` is the maximum interval between two polls; exceeding it is treated as the consumer going offline. For slow tasks, increase this value or reduce `max.poll.records`. Repeated rebalancing after consuming for a while is almost always caused by `max.poll.interval.ms` being too small or a single batch being too slow to process.

## When consumption is slow, tune max.poll.records first

```properties
max.poll.records=500
fetch.min.bytes=1
```

When consumption cannot keep up, first reduce `max.poll.records` to ensure that the processing time for a single batch is less than `max.poll.interval.ms`. `fetch.min.bytes=1` lets the consumer fetch as soon as data is available instead of waiting for it to accumulate. When the real bottleneck is business processing, adding consumers is more effective than adding threads; the partition count is the upper bound on parallelism.

## Zero-Copy Struggles When Consumers Can't Keep Up

Sequential writes are the prerequisite for these mechanisms: append-only logs avoid disk seeks, and `sendfile` zero-copy then sends the page cache directly to the NIC, eliminating user-space copies. Batching plus compression reduces overhead on both the disk and network sides for a single request, while multiple partitions spread the load across different brokers; both reads and writes prioritize hitting the OS page cache and avoid the JVM heap as much as possible. This combination only works when consumers can keep up with production speed: when consumers fall too far behind, reads hit disk, the advantage of sequential writes remains, and latency rises.

## Which Parameter Each of the Five Errors Maps To

| Symptom | Common Cause |
|---|---|
| Producer `TimeoutException` | `acks=all` but insufficient ISR (broker down or `min.insync.replicas` too high) |
| Consumer lag keeps growing | Number of consumers < number of partitions, or single-message processing is too slow and triggers rebalance |
| Repeated rebalances | `max.poll.interval.ms` too small / processing logic blocks |
| Disk full | `retention.bytes` not set, or `cleanup.policy=compact` but keys grow without bound |
| Message ordering broken | Messages without a key use sticky partitioning, or producer `max.in.flight` > 1 with idempotence disabled |

## Related Reading

- [Redis Slowdown: Single Thread, Encoding, and Master Switchover](/en/backend/redis): division of labor between cache and message queue
- [Spring Boot 3 Auto-Configuration Silent Failure](/en/backend/springBoot): consumer configuration on the Spring side
- [Netty: one thread handles hundreds of connections](/en/backend/netty): custom network protocols in high-throughput scenarios

## References

- [Kafka Official Documentation: Design and Implementation](https://kafka.apache.org/documentation/#design)
- [KIP-500: Replace ZooKeeper with a Self-Managed Metadata Quorum](https://cwiki.apache.org/confluence/spaces/KAFKA/pages/123898922/KIP-500+Replace+ZooKeeper+with+a+Self-Managed+Metadata+Quorum)
- [KIP-429: Kafka Consumer Incremental Rebalance Protocol](https://cwiki.apache.org/confluence/spaces/KAFKA/pages/103090108/KIP-429+Kafka+Consumer+Incremental+Rebalance+Protocol)
- [Kafka Producer Configs](https://kafka.apache.org/documentation/#producerconfigs)