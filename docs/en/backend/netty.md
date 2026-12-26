---
isTimeLine: true
title: "Netty's Event Loop, Pipeline, and Zero-Copy"
description: "Following the path after a connection is established: the EventLoop thread model, Pipeline inbound/outbound propagation direction, ByteBuf reader/writer indices and pooled allocation, and which copy each of the four zero-copy techniques eliminates; plus misconfigurations and troubleshooting for allocators and write-buffer watermarks."
date: 2024-06-28
updated: 2026-10-31
tags:
- Netty
- Network programming
- Java
- NIO
categories:
- Backend Technology
- Backend
head:
- - meta
  - name: keywords
    content: Netty,Asynchronous event-driven,Web application framework,High Performance,Low latency,EventLoop,ChannelPipeline,ByteBuf,Zero-copy
translatedFrom: 56f88274cd268317
---
# Netty's Event Loop, Pipeline, and Zero-Copy

Writing a service directly with NIO means handling everything yourself: `Selector` empty polling, packet fragmentation and coalescing, write-buffer backlog, and connections that close without anyone cleaning them up.

Netty folds these into three abstractions: `EventLoop`, `Pipeline`, and `ByteBuf`.

The cost is that you need to understand its threading model.

If you run a database query inside `channelRead`, the hundreds of connections on that entire EventLoop will stall together.

Below, we follow the path of a single connection: component responsibilities, the `NioEventLoop` loop, how it maps to Reactor, Pipeline event propagation, and then ByteBuf and the four kinds of zero-copy.

## What each component is responsible for

`Channel` is the read/write abstraction for a connection, implemented by classes such as `NioSocketChannel`.

`EventLoop` is a thread that runs I/O and a task queue, and it can own multiple Channels.

`EventLoopGroup` manages a pool of EventLoops, usually with separate boss and worker groups.

`ChannelPipeline` is an ordered chain of Handlers, with inbound and outbound traveling in opposite directions.

`ByteBuf` is a byte container with dual read/write indices, and it can be pooled.

`ChannelFuture` carries an asynchronous result; `ChannelPromise` is its writable counterpart, used to fill in success or failure within the flow.

## How data flows after a connection is established

<Figure src="https://img.lixu.dev/rest/2026/12/LNbekPk.png" alt="Data flow in Netty after a connection is established: the boss EventLoopGroup accepts the connection, the worker EventLoopGroup assigns an EventLoop, the Channel registers with the Selector and then passes through the inbound and outbound Handler chains of the ChannelPipeline" caption="From accept to Pipeline: first row left to right, second row right to left" />

- The EventLoop in the boss group handles `OP_ACCEPT` and obtains the new connection.
- The new `Channel` gets an EventLoop from the worker group and registers with that EventLoop's `Selector`.
- Inbound data enters at the head of the Pipeline and passes through `ChannelInboundHandler` instances in order.
- `ctx.write()` generates an outbound event, which travels back from the current Handler toward the tail of the Pipeline, is encoded by a `ChannelOutboundHandler`, and is then written out.

The direction in step 4 is easy to get wrong.

Inbound goes head → tail, outbound goes tail → head, and outbound starts from the current node rather than from the head.

So when you call `ctx.write()` in a Handler somewhere in the middle, it passes through the outbound Handlers before it.

## Reactor and EventLoop

### Classic Reactor structure

Netty's model is a variant of Reactor: one Acceptor accepts connections, and multiple Handlers process I/O.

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

In Netty, the `Reactor` is `NioEventLoop`.

The `Acceptor` lives in the accept branch inside `NioMessageUnsafe.read`.

The `Handler` is a set of Handlers in the `ChannelPipeline`.

`ChannelInitializer` does not handle accept.

It only installs Handlers into the Pipeline after the Channel registration is complete.

If you conflate the two, you will look in the wrong place when troubleshooting "the connection comes in, but no Handler is invoked."

### What NioEventLoop does in one round

`run()` does only three things in one round:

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

Two details in `select()` are easy to overlook:

- The timeout passed in is the remaining time until the nearest scheduled task (`delayNanos`), so tasks submitted via `schedule` are not held up by `select` blocking.
- If consecutive empty returns exceed the threshold (`MIN_PREMATURE_SELECTOR_RETURNS`, default 512), it calls `rebuildSelector()` to replace the `Selector` with a new one. This works around a JDK bug involving epoll empty polling on Linux; the symptom is one CPU core pegged at 100% while traffic is normal.

`runAllTasks()` first drains due scheduled tasks once.

Then it executes tasks with a deadline limit, checking for timeout every 64 tasks:

```java
if ((runTasks & 0x3F) == 0) {
    lastExecutionTime = ScheduledFutureTask.nanoTime();
    if (lastExecutionTime >= deadline) {
        break;
    }
}
```

The limit exists so the task queue does not starve I/O.

But if a single task runs for a long time, the limit does not help.

Synchronously calling an RPC inside `channelRead` stalls all connections in the group; that is why.

### Branches inside processSelectedKeys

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

`OP_WRITE` is registered only when write-buffer backlog exists; normally it is not monitored.

If `OP_WRITE` is registered on the `Selector` while the socket remains writable, it spins and pegs the CPU.

### Rules set by the threading model

- All events for the same `Channel` are handled by the same thread, so Handlers do not need locks.
- Cross-thread writes must use `channel.writeAndFlush()`; Netty wraps the write as a task and submits it to the target EventLoop.
- The default EventLoop thread count is `CPU cores × 2`; it can be increased for I/O-intensive workloads, and for pure forwarding it can be lowered to the number of cores and still run.
- Blocking operations must be offloaded to a business thread pool: `DefaultEventLoopGroup` is only suitable for non-blocking CPU tasks, and it provides no protection beyond thread isolation.

## Pipeline and Handler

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

A few conventions:

- `ctx.write()` propagates from the current Handler in the outbound direction, while `channel.write()` starts from the tail of the Pipeline.
- If `msg` is a `ByteBuf`, it must be released when you are done with it; `SimpleChannelInboundHandler` releases automatically, while `ChannelInboundHandlerAdapter` does not. The symptom of a missed release is off-heap memory growing continuously until `OutOfDirectMemoryError`.
- To propagate an exception, either call `ctx.fireExceptionCaught(cause)` or handle it yourself; swallowing exceptions leaves the connection half-dead.
- Codecs go at the front of the Pipeline; decoders such as `LengthFieldBasedFrameDecoder` must come before business Handlers.

## ByteBuf reading, writing, and pooling

`ByteBuf` is an abstract class, so do not `new` it directly; create instances with `Unpooled` or an allocator:

```java
ByteBuf buf = ctx.alloc().buffer(256);      // 跟随 Channel 的分配器（默认池化）
buf.writeInt(1);
buf.writeBytes(payload);

int id = buf.readInt();                     // readerIndex 前移
int readable = buf.readableBytes();          // writerIndex - readerIndex
buf.release();                               // 引用计数归零才真正归还内存
```

Differences from `ByteBuffer`:

- Dual read/write indices; switching between reading and writing does not require `flip()`.
- Capacity expands on demand; `ensureWritable()` grows it automatically.
- Reference-counted; pooled allocation relies on it for returning buffers; forgetting `release()` means a leak.
- Supports `slice()` / `duplicate()` to share the underlying memory without copying data.

Pooling has been the default since 4.1 (`PooledByteBufAllocator`); explicitly setting it only makes sense when you need to change the allocation strategy:

```java
// 服务端：option 作用于父 Channel（监听 socket），childOption 作用于每条连接
b.childOption(ChannelOption.ALLOCATOR, PooledByteBufAllocator.DEFAULT);
b.childOption(ChannelOption.TCP_NODELAY, true);
```

Writing `option(ChannelOption.ALLOCATOR, ...)` only affects the listening socket and has no effect on business connections.

This is a classic case of configuration that looks like it took effect but did not.

## Four Forms of Zero-Copy

In Netty, "zero-copy" refers to four different things; conflating them can lead to misdiagnosing performance bottlenecks:

- Off-heap buffers: read directly into `DirectByteBuf`, avoiding a copy from heap to off-heap
- Composite buffers: `CompositeByteBuf` combines multiple `ByteBuf`s, avoiding copying the entire data segment during merging
- Slices and views: `slice()` / `duplicate()` avoid copying data when splitting
- File transfer: `FileRegion` + `transferTo` avoid copying between user space and kernel space

The first three only avoid copies inside the JVM.

I think only `FileRegion` truly qualifies as zero-copy at the system-call level.

`FileRegion` depends on `sendfile` and is unavailable when TLS is enabled.

If encryption is required, the data must be read into user space, so you can only fall back to `ChunkedFile`.

```java
// 组合缓冲：把 header 和 body 合成一个逻辑上的连续缓冲
CompositeByteBuf composite = Unpooled.compositeBuffer();
composite.addComponents(true, header, body);   // true 表示自动调整 writerIndex
```

## Several Easy-to-Misconfigure Points

- Write buffer watermarks: `WriteBufferWaterMark` has default high/low watermarks of 32KB / 64KB. When `channel.isWritable()` becomes false, the producer should slow down. In slow-consumer scenarios, increase them; otherwise, `writeAndFlush` will keep accumulating until OOM.
- Idle connection detection: `IdleStateHandler` read-idle detection must be combined with application-level heartbeats. Adding only the handler without sending heartbeats is meaningless.
- `SO_BACKLOG`: The default value is relatively small; under high-concurrency connection establishment, it can be raised to 1024.
- `TCP_NODELAY`: Enabled by default in Netty; there is no need to disable it in small-packet scenarios.
- Shutdown order: `shutdownGracefully()` stops accepting new tasks first and then exits; do not use `shutdownNow()`.

| Symptom | Common Cause |
|---|---|
| One CPU core at 100% while traffic is normal | epoll empty polling; check whether `rebuildSelector` is triggered |
| Off-heap memory grows until OOM | `ByteBuf` is not `release()`d |
| Slow business processing drags down all connections | Blocking calls are made in the EventLoop |
| Client receives no data and reports no error | Write buffer is full but `isWritable()` is not checked |

## Related Reading

- [JNA: Practicing Java Calls to Native Libraries](/en/backend/jna): How to integrate when you need to go down to the underlying library
- [Kafka Storage and Replication Mechanism](/en/backend/kafka): Network-layer implementation of a messaging system
- [Spring Container, AOP, and Declarative Transactions](/en/backend/spring): Threads and lifecycle within the container