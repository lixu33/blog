---
isTimeLine: true
title: "Netty: one thread handles hundreds of connections"
description: "Starting from how one stalled database query freezes the entire EventLoop: how a single thread manages all events on a connection, which classes map to Reactor, the inbound and outbound directions of the pipeline, ByteBuf reference counting and pooling, the copy each of the four zero-copy strategies eliminates, and parameters like watermarks and SO_BACKLOG that fail silently when misconfigured."
date: 2024-06-28
updated: 2026-12-31
tags:
- Netty
- Network Programming
- Java
- NIO
categories:
- Backend Technology
- Backend
head:
- - meta
  - name: keywords
    content: Netty,Asynchronous event-driven,Web application framework,High-performance,Low latency,EventLoop,ChannelPipeline,ByteBuf,Zero-copy
translatedFrom: 8da6f0f6309f18c4
---
# Netty: one thread handles hundreds of connections

Doing a database query inside `channelRead` stalls hundreds of connections on the same EventLoop at once. This is the most direct cost of Netty's thread model. When writing a server directly with NIO, you have to handle everything yourself: `Selector` empty polling, half packets and sticky packets, write buffer backlog, and connections dropping with nobody closing them. Netty folds these into three abstractions—`EventLoop`, `Pipeline`, and `ByteBuf`—saving you this repetitive work, but only if you understand what its single thread is managing.

## A Single Blocking Call Stalls an Entire Group of Connections

`Channel` is the read/write abstraction for a connection, with implementations such as `NioSocketChannel`. From the moment it is registered, it is bound to a single `EventLoop`; thereafter, all I/O events and tasks for that connection are handled by the same thread. An `EventLoop` is a thread that runs I/O and a task queue, and it can carry multiple `Channel`s. An `EventLoopGroup` manages a pool of EventLoops, usually with the boss and worker groups kept separate. Results are represented by `ChannelFuture`, with `ChannelPromise` as the writable version used to complete it with success or failure.

Each iteration of `NioEventLoop.run()` does only three things: `select()` waits for ready events while also accounting for scheduled tasks, `processSelectedKeys()` handles I/O, and `runAllTasks()` runs tasks from the queue. These three steps run on the same thread, so any step that slows down stalls every connection on that thread:

```java
protected void run() {
    for (;;) {
        try {
            select();               // 等就绪事件，同时兼顾定时任务
            processSelectedKeys();  // 处理 I/O
            runAllTasks();          // 跑队列里的任务
        } catch (Throwable t) {
            handleLoopException(t);
        }
    }
}
```

The timeout passed to `select()` is the time remaining until the nearest scheduled task (`delayNanos`), so tasks submitted via `schedule` are not held up by `select` blocking. If empty returns exceed a threshold in a row (`MIN_PREMATURE_SELECTOR_RETURNS`, default 512), `rebuildSelector()` is called to replace the `Selector` with a new one, working around a JDK bug with epoll empty polling on Linux; the symptom is a single CPU core pinned at 100% while traffic stays normal.

`runAllTasks()` first transfers due scheduled tasks, then executes a limited batch governed by a deadline, checking for timeout every 64 tasks. This cap guards against there being too many tasks, but it cannot guard against a single task being too slow:

```java
if ((runTasks & 0x3F) == 0) {
    lastExecutionTime = ScheduledFutureTask.nanoTime();
    if (lastExecutionTime >= deadline) {
        break;
    }
}
```

The limit exists so the task queue does not starve I/O, but if one task runs for too long, the limit does nothing; calling RPC synchronously inside `channelRead` freezes the whole group of connections, and that is why.

The main branch of `processSelectedKeys()` is as follows: `OP_CONNECT` must be deregistered once connected, and `OP_WRITE` is registered only when the write buffer has a backlog; when `readyOps == 0`, it still needs to read once to handle the case where the peer has closed the connection:

```java
int readyOps = k.readyOps();
if ((readyOps & SelectionKey.OP_CONNECT) != 0) {
    int ops = k.interestOps();
    k.interestOps(ops & ~SelectionKey.OP_CONNECT);  // 连上后取消关注，否则一直触发
    unsafe.finishConnect();
}
if ((readyOps & SelectionKey.OP_WRITE) != 0) {
    ch.unsafe().forceFlush();
}
if ((readyOps & (SelectionKey.OP_READ | SelectionKey.OP_ACCEPT)) != 0 || readyOps == 0) {
    unsafe.read();   // readyOps == 0 也要读一次，处理连接被对端关闭的情况
}
```

If `OP_WRITE` is registered on the `Selector` while the socket remains writable, it will spin and saturate the CPU, so write readiness is not watched by default and is registered only when the write buffer has a backlog.

The thread model establishes several rules: all events for the same `Channel` are handled by the same thread, so Handlers do not need locking; writes from another thread must use `channel.writeAndFlush()`, which Netty wraps as a task and submits to the target EventLoop. The EventLoop thread count defaults to `CPU cores × 2`; it can be increased for I/O-intensive workloads, and a pure forwarding scenario can run with it reduced to the number of cores. Blocking operations must be offloaded to a business thread pool; `DefaultEventLoopGroup` is suitable only for non-blocking CPU tasks and offers no protection beyond thread isolation.

## How the Reactor Maps to Netty Classes

Netty's model is a variant of Reactor: one Acceptor accepts connections, and multiple Handlers process I/O. The classic Reactor structure looks like this:

```java
public class Reactor implements Runnable {
    final Selector selector;
    final ServerSocketChannel serverSocket;

    Reactor(int port) throws IOException {
        selector = Selector.open();
        serverSocket = ServerSocketChannel.open();
        serverSocket.socket().bind(new InetSocketAddress(port));
        serverSocket.configureBlocking(false);
        SelectionKey sk = serverSocket.register(selector, SelectionKey.OP_ACCEPT);
        sk.attach(new Acceptor());
    }

    public void run() {
        try {
            while (!Thread.interrupted()) {
                selector.select();
                Iterator<SelectionKey> it = selector.selectedKeys().iterator();
                while (it.hasNext()) {
                    dispatch(it.next());
                    it.remove();          // 必须移除，否则下次仍是就绪状态
                }
            }
        } catch (IOException ex) { /* ... */ }
    }

    void dispatch(SelectionKey k) {
        Runnable r = (Runnable) k.attachment();
        if (r != null) {
            r.run();
        }
    }

    class Acceptor implements Runnable {
        public void run() {
            try {
                SocketChannel c = serverSocket.accept();
                if (c != null) {
                    new Handler(selector, c);
                }
            } catch (IOException ex) { /* ... */ }
        }
    }
}
```

In Netty terms, `Reactor` is `NioEventLoop`, `Acceptor` lives in the accept branch of `NioMessageUnsafe.read`, and `Handler` is the set of Handlers in a `ChannelPipeline`. `ChannelInitializer` does not perform accept; it only installs Handlers into the Pipeline after the Channel has been registered. Confusing the two will send you in the wrong direction when debugging “a connection came in but no Handler was invoked”.

## Inbound and Outbound Go in Opposite Directions

<Diagram name="netty-flow" caption="从 accept 到 Pipeline 的走向：第一行自左向右，第二行自右向左" />

From accept to Pipeline, a connection flows as follows: an EventLoop in the boss group handles `OP_ACCEPT` and obtains the new connection; the new `Channel` is assigned an EventLoop from the worker group and registered with that EventLoop's `Selector`.

A `ChannelPipeline` is an ordered chain of Handlers. Inbound events enter at the head and pass through `ChannelInboundHandler`s in order; outbound events produced by `ctx.write()` travel from the current Handler back toward the tail, where they are encoded by `ChannelOutboundHandler`s and written out. The direction is easy to get wrong: inbound is head → tail, outbound is tail → head, and it starts from the current node, not the head. So calling `ctx.write()` in a middle Handler will pass through the preceding outbound Handlers.

A minimal echo Handler looks like this. In the read event, it only calls `write` and not `flush`, waiting until a batch has been read before flushing all at once; on an exception, it closes the connection directly:

```java
public class EchoServerHandler extends ChannelInboundHandlerAdapter {
    @Override
    public void channelRead(ChannelHandlerContext ctx, Object msg) {
        ctx.write(msg);          // 不 flush，等一批读完统一刷
    }

    @Override
    public void channelReadComplete(ChannelHandlerContext ctx) {
        ctx.flush();
    }

    @Override
    public void exceptionCaught(ChannelHandlerContext ctx, Throwable cause) {
        ctx.close();
    }
}
```

`ctx.write()` propagates outbound from the current Handler, while `channel.write()` starts at the tail of the Pipeline; if `msg` is a `ByteBuf`, it must be released after use. `SimpleChannelInboundHandler` releases it automatically, whereas `ChannelInboundHandlerAdapter` does not; failing to release shows up as off-heap memory growing continuously until `OutOfDirectMemoryError`.

To propagate an exception, either call `ctx.fireExceptionCaught(cause)` or handle it yourself; swallowing it leaves the connection half-dead. Codecs go near the front of the Pipeline, and frame decoders like `LengthFieldBasedFrameDecoder` must come before business Handlers.

## ByteBuf Reading, Writing, and Pooling

`ByteBuf` is an abstract class and is not instantiated with `new` directly; create it with `Unpooled` or an allocator. When creation should follow the Channel, use `ctx.alloc()`:

```java
ByteBuf buf = ctx.alloc().buffer(256);      // 跟随 Channel 的分配器（默认池化）
buf.writeInt(1);
buf.writeBytes(payload);

int id = buf.readInt();                     // readerIndex 前移
int readable = buf.readableBytes();          // writerIndex - readerIndex
buf.release();                               // 引用计数归零才真正归还内存
```

Compared with `ByteBuffer`, `ByteBuf` uses separate read and write indexes, so switching between reading and writing does not require `flip()`; its capacity grows as needed, and `ensureWritable()` expands it automatically. It also manages memory through reference counting, which pooled allocation relies on to return memory to the pool; forgetting `release()` means a leak. `slice()` and `duplicate()` share the underlying memory without copying data.

Pooling has been the default since 4.1 (`PooledByteBufAllocator`), so explicitly setting it only makes sense when you need to change the allocation strategy; the easiest mistake to make is confusing `option` with `childOption`:

```java
// 服务端：option 作用于父 Channel（监听 socket），childOption 作用于每条连接
b.childOption(ChannelOption.ALLOCATOR, PooledByteBufAllocator.DEFAULT);
b.childOption(ChannelOption.TCP_NODELAY, true);
```

Writing `option(ChannelOption.ALLOCATOR, ...)` affects only the listening socket and has no effect on business connections. This is a classic case of configuration that “looks like it took effect but actually didn't.”

## Of the Four Kinds of Zero-Copy, Only One Is a System Call

"Zero-copy" in Netty refers to four different things; conflating them leads to misdiagnosing performance bottlenecks: off-heap buffers read data directly into `DirectByteBuf`, eliminating one copy from heap to off-heap; composite buffers use `CompositeByteBuf` to combine multiple `ByteBuf`s, eliminating the full copy during merging.

Slicing and views use `slice()` / `duplicate()` to eliminate data copying when splitting; file transfer uses `FileRegion` + `transferTo` to eliminate copying between user space and kernel space. The first three only eliminate copying inside the JVM; only `FileRegion` counts as zero-copy at the system-call level.

`FileRegion` relies on `sendfile` and is unavailable when TLS is enabled; when encryption is required, data must be read into user space, so you can only fall back to `ChunkedFile`.

Composite buffers eliminate the full copy during merging; the second parameter of `addComponents` controls whether to automatically adjust `writerIndex`:

```java
// 组合缓冲：把 header 和 body 合成一个逻辑上的连续缓冲
CompositeByteBuf composite = Unpooled.compositeBuffer();
composite.addComponents(true, header, body);   // true 表示自动调整 writerIndex
```

## Misconfiguration Does Not Throw an Error

The default high/low water marks of `WriteBufferWaterMark` are 32KB / 64KB; when `channel.isWritable()` becomes false, you should slow down; in slow-consumer scenarios, increase them, otherwise `writeAndFlush` will keep accumulating until OOM. The read idle of `IdleStateHandler` must be paired with business-layer heartbeats; adding only the Handler without sending heartbeats is meaningless.

The default `SO_BACKLOG` is on the small side and can be raised to 1024 for high-concurrency connection establishment; `TCP_NODELAY` is enabled by default in Netty, so there is no need to disable it in small-packet scenarios. When shutting down, use `shutdownGracefully()`; it stops accepting new tasks before exiting—do not use `shutdownNow()`.

Symptoms after misconfiguration fall into four categories: empty polling, missed releases, blocking calls, and write-buffer buildup; none of these four will report a configuration error at startup. When troubleshooting, match the symptom first, then investigate the cause:

| Symptom | Common Cause |
|---|---|
| One CPU core at 100%, traffic normal | epoll empty polling; check whether `rebuildSelector` is triggered |
| Off-heap memory grows until OOM | `ByteBuf` not `release()`d |
| Business processing slows down and drags down all connections | Blocking calls made in the EventLoop |
| Client receives no data and no error is reported | Write buffer is full but `isWritable()` is not checked |

## Related Reading

- [Calling .so with JNA: long, Memory, and Callbacks](/en/backend/jna): how to connect when you need to reach a lower-level library
- [Kafka acks=all Still Loses Messages: ISR and Replicas](/en/backend/kafka): network-layer implementation of a messaging system
- [Spring Annotation Failure: Container and Proxy Chain](/en/backend/spring): threads and lifecycle inside the container