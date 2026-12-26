---
isTimeLine: true
sticky: 3
title: Kafka Storage and Replication Mechanisms
description: Kafka's partition log structure, replica sync and ISR election, producer partitioning and idempotence, and consumer group rebalance mechanics. Includes config changes after ZooKeeper removal in 4.0, plus the correct pairing of acks and min.insync.replicas.
date: 2024-05-20
updated: 2026-10-31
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
    content: Kafka,Partition replicas,ISR,KRaft,acks,min.insync.replicas,Consumer group rebalance,Idempotent Producer
translatedFrom: a7da976eb07915f1
---
# Kafka Storage and Replication Mechanisms

When Kafka configuration goes wrong, the problem often lies in a few interdependent parameters.

`acks`, `min.insync.replicas`, and `max.poll.interval.ms` are the three that cause problems most often.

This post explains the mechanisms in the order of storage, producer, replicas, and consumer, then finishes with how to combine these parameters.

## Three Things to Remember First

Ordering holds only within a partition. To get global ordering, you need a single partition, at the cost of no parallelism.

Reliability requires all three of `acks=all`, `min.insync.replicas>=2`, and `replication.factor>=3`. Missing any one of them means it is not truly reliable.

The number of partitions can only increase, not decrease, so you must calculate the initial value correctly in one go.

## Core Concepts

A Topic is a logical category of messages, and a Partition is a physical shard of a Topic.

A Partition is also the smallest unit of an ordered log.

A Broker is a Kafka service node, and a partition has only one leader replica serving it at any given time.

Replicas are distributed across different brokers.

A Consumer Group is a consumption group, and within the group each partition is consumed by only one consumer.

### About ZooKeeper

Kafka 2.8 introduced KRaft, replacing ZooKeeper with an internal Raft consensus.

It has been production-ready since 3.3, and 4.0 no longer supports ZooKeeper at all.

For new clusters, use KRaft directly:

```properties
process.roles=broker,controller
node.id=1
controller.quorum.voters=1@host1:9093,2@host2:9093,3@host3:9093
```

The `zookeeper.connect` from old tutorials is meaningless in 4.x.

## Storage: A Partition Is an Append-Only Log

On disk, each partition consists of several log segments, such as `00000000000000000000.log` plus `.index` and `.timeindex`.

Writes are always appended to the end of the current active segment, which makes sequential disk writes possible.

Sequential writes have far higher throughput than random writes.

When a segment is full, a new segment is rolled over; the threshold is `segment.bytes`, with a default of 1GB.

`.index` is a sparse index from offset to physical position, and `.timeindex` is an index from timestamp to offset.

With these two indexes, lookups by offset or by time do not require a full scan.

Many online "source code analysis" posts showing `public class LogSegment { ... }` are only illustrative and will not compile if copied.

`LogSegment` and `ReplicaManager` are internal Kafka implementations. They exist in the source code but are not used as APIs.

There are two cleanup policies.

`cleanup.policy=delete` deletes old segments according to `retention.ms` or `retention.bytes`.

`cleanup.policy=compact` retains only the latest value for each key, making it suitable for state snapshot topics such as `__consumer_offsets`.

## Producer

### How Partitions Are Selected

After Kafka 2.4, the default partitioner is the Sticky Partitioner.

Since 3.3, it has converged into `BuiltInPartitioner`.

Messages without a key fill one batch before switching partitions, rather than being round-robined message by message.

Round-robin makes batches smaller and increases the number of requests.

With a key, messages are placed according to `murmur2(key) % 分区数`; the same key always lands on the same partition, which is the source of ordering.

Without a key, sticky partitioning is used, and ordering is not guaranteed.

When a partition is explicitly specified, the given partition is used directly.

The `DefaultPartitioner` class in older versions has been deprecated.

A custom partitioner only needs to implement the `Partitioner` interface, but in most cases there is no need.

### Reliability and Idempotence

```properties
# 生产端
acks=all
enable.idempotence=true
max.in.flight.requests.per.connection=5
retries=2147483647
```

With `enable.idempotence=true`, Kafka assigns a PID to each producer and deduplicates using sequence numbers.

Retries will not produce duplicate messages, changing the write side from "at least once" to "exactly once" without affecting throughput.

`acks` has three possible values.

`acks=0` treats a message as successful once sent, so lost messages go unnoticed.

`acks=1` returns once the leader has written the message; if the leader fails before synchronization, the message can be lost.

`acks=all` (that is, `-1`) returns only after all ISR members have written the message, and it must be paired with `min.insync.replicas`.

With `acks=all` and `min.insync.replicas=1`, the write still succeeds even if only the leader remains in the ISR, which is equivalent to `acks=1`.

The correct combination is `replication.factor=3`, `min.insync.replicas=2`, and `acks=all`, which can tolerate one broker failure without data loss.

For me, these three values are the default combination; changing any one of them means thinking through the cost first.

### Batching Configuration

```properties
batch.size=32768        # 单批次字节上限，太小则频繁发请求
linger.ms=5             # 最多等 5ms 凑批，用少量延迟换吞吐
compression.type=lz4    # lz4 在多数场景是吞吐/CPU 的平衡点
buffer.memory=67108864
```

`linger.ms=0` is the default. In high-throughput scenarios, batches almost always contain only one message, making `batch.size` effectively useless.

## Replicas and Election

Each partition has one leader plus N followers. Reads and writes go through the leader, while followers actively fetch data.

The ISR (In-Sync Replicas) is the set of replicas that are in sync with the leader, including the leader itself.

A replica that lags behind for more than `replica.lag.time.max.ms` (default 30s) is removed from the ISR.

When the leader fails, the Controller elects a new leader from the ISR.

`unclean.leader.election.enable` defaults to `false`.

If enabled, non-ISR replicas can also become leader, prioritizing availability but potentially losing data.

Keeping it disabled by default is correct, unless you are explicitly willing to trade data loss for availability.

### How to Determine the Number of Partitions

```bash
# 只能增加
kafka-topics.sh --bootstrap-server localhost:9092 \
  --alter --topic my-topic --partitions 12
```

First calculate the target throughput (MB/s) divided by the measured per-partition throughput. A single partition is generally around 10-50 MB/s, and the result is the lower bound for the number of partitions.

The maximum consumer parallelism equals the number of partitions, and the number of partitions cannot be less than the expected number of consumers.

More partitions are not always better: each partition occupies file handles and memory on the broker, and thousands of partitions will significantly slow down controller failure recovery.

I generally calculate the lower bound from throughput first, then raise it according to the number of consumers.

## Consumer

### Offsets and Commits

Offsets are stored in the internal topic `__consumer_offsets`.

When `enable.auto.commit=true`, commits are batched according to `auto.commit.interval.ms`, which can cause duplicate consumption.

A crash before commit followed by replay from the last committed point after restart is exactly how this happens.

If you need precise control, disable auto-commit and manually call `commitSync()` after processing the business logic.

For batching, use `commitAsync()`, with a final `commitSync()` as a fallback.

### Rebalance

Changes in the number of consumers, changes in the number of partitions, and consumers going offline (exceeding `session.timeout.ms`) all trigger a rebalance.

During a rebalance, the entire consumer group pauses consumption, which is a stop-the-world event.

`partition.assignment.strategy=CooperativeStickyAssignor` uses incremental rebalancing, migrating only the necessary partitions without pausing everyone.

`max.poll.interval.ms` is the maximum interval between two polls; exceeding it causes the consumer to be considered offline.

For slow tasks, increase this value or reduce `max.poll.records`.

`session.timeout.ms` is the heartbeat timeout and is proportional to `heartbeat.interval.ms`, generally with a 3:1 ratio.

If rebalances repeatedly occur after consuming for a while, it is almost always because `max.poll.interval.ms` is too small or processing a single batch is too slow.

### What to Do When Consumption Is Slow

```properties
max.poll.records=500
fetch.min.bytes=1
```

First reduce `max.poll.records` to ensure that the processing time for a single poll is less than `max.poll.interval.ms`.

When the real bottleneck is business processing, adding consumers is more effective than adding threads.

The upper limit on the number of partitions is the upper limit on parallelism.

## Why It's Fast

- Sequential writes: append-only logs avoid disk seeks
- Zero-copy: `sendfile` sends page cache directly to the NIC, eliminating user-space copies
- Batching plus compression: one request carries a batch, saving on both network and disk once compressed
- Partition parallelism: multiple partitions spread across different brokers
- Page cache: reads and writes preferentially hit the OS page cache, minimizing JVM heap usage

The benefit of zero-copy depends on consumers keeping up with the production rate.

When consumers fall too far behind, reads come from disk. The sequential-write advantage still holds, but latency increases.

## Common Troubleshooting Reference

| Symptom | Common Cause |
|---|---|
| Producer-side `TimeoutException` | `acks=all` but insufficient ISR (broker down or `min.insync.replicas` too high) |
| Consumer lag keeps growing | Number of consumers < number of partitions, or per-message processing is too slow and triggers a rebalance |
| Repeated rebalances | `max.poll.interval.ms` too small / processing logic blocks |
| Disk full | `retention.bytes` not set, or `cleanup.policy=compact` with unbounded key growth |
| Out-of-order messages | No key, so sticky partitioning is used, or producer `max.in.flight` > 1 with idempotence disabled |

## Related Reading

- [Redis Principles and High Availability](/en/backend/redis): division of labor between cache and message queue
- [Spring Boot Auto-Configuration and Startup Flow](/en/backend/springBoot): consumer configuration on the Spring side
- [Netty's Event Loop, Pipeline, and Zero-Copy](/en/backend/netty): custom network protocols for high-throughput scenarios

## References

- [Kafka Official Documentation: Design and Implementation](https://kafka.apache.org/documentation/#design)
- [KIP-500: Replace ZooKeeper with a Self-Managed Metadata Quorum](https://cwiki.apache.org/confluence/spaces/KAFKA/pages/123898922/KIP-500+Replace+ZooKeeper+with+a+Self-Managed+Metadata+Quorum)
- [KIP-429: Kafka Consumer Incremental Rebalance Protocol](https://cwiki.apache.org/confluence/spaces/KAFKA/pages/103090108/KIP-429+Kafka+Consumer+Incremental+Rebalance+Protocol)
- [Kafka Producer Configurations](https://kafka.apache.org/documentation/#producerconfigs)