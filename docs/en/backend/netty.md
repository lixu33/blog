---
isTimeLine: true
title: Netty's Event Loop, Pipeline, and Zero-Copy
description: "Starting from the post-connection establishment path: EventLoop's threading model, Pipeline's inbound/outbound propagation direction, ByteBuf's read/write indices and pooled allocation, and the copy each of the four zero-copy mechanisms eliminates; plus allocator and write-buffer watermark misconfigurations and troubleshooting."
date: 2024-06-28
updated: 2026-10-31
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
    content: Netty,Asynchronous event-driven,Web application framework,High performance,Low latency,EventLoop,ChannelPipeline,ByteBuf,zero-copy
translatedFrom: 9414b47f1383886e
---
# Netty's Event Loop, Pipeline, and Zero-Copy

When writing a service directly with NIO, you have to handle everything yourself: `Selector` spurious wakeups, partial and coalesced packets, write-buffer buildup, and dropped connections that are never closed. Netty folds these into three abstractions—`EventLoop`, `Pipeline`, and `ByteBuf`—at the cost of having to understand its threading model; otherwise, a single database query in `channelRead` will stall hundreds of connections on the entire EventLoop at once.

The following walks through the lifecycle of a connection: first the responsibilities of the components, then the `NioEventLoop` loop, its correspondence to Reactor, and event propagation through the Pipeline, followed by ByteBuf and the four forms of zero-copy, and finally several common configuration mistakes.

## Components and Responsibilities

| Component | Responsibility | Notes |
|---|---|---|
| `Channel` | Read/write abstraction for a connection | Implementations such as `NioSocketChannel` |
| `EventLoop` | One thread running I/O and a task queue | One EventLoop can own multiple Channels |
| `EventLoopGroup` | Pool managing EventLoops | Usually boss/worker are separate |
| `ChannelPipeline` | Ordered chain of Handlers | Inbound and outbound directions are opposite |
| `ByteBuf` | Byte container | Dual read/write indices, poolable |

`ChannelFuture` carries the asynchronous result; `ChannelPromise` is its writable counterpart, used to fill in success or failure during the flow.

## 1. Data Flow After a Connection Is Established

<Figure src="https://img.lixu.dev/rest/2026/12/LNbekPk.png" alt="Data flow after a Netty connection is established: the boss EventLoopGroup accepts connections, the worker EventLoopGroup assigns EventLoops, the Channel is registered with the Selector and then passes through the inbound and outbound Handler chains in the ChannelPipeline" caption="Path from accept to Pipeline: first row left to right, second row right to left" />

1. The EventLoop in the boss group handles `OP_ACCEPT` and obtains a new connection.
2. The new `Channel` gets an EventLoop from the worker group and registers with that EventLoop's `Selector`.
3. Inbound data enters at the head of the Pipeline and passes through `ChannelInboundHandler`s in order.
4. `ctx.write()` generates an outbound event, which travels back from the current Handler toward the tail of the Pipeline, then gets encoded by a `ChannelOutboundHandler` and written out.

The direction in step 4 is easy to get wrong: inbound is head → tail, outbound is tail → head, and outbound starts from the **current node**, not from the head. Thus, calling `ctx.write()` in a Handler in the middle will pass through the preceding outbound Handlers.

## 2. Reactor and EventLoop

### Classic Reactor Structure

Netty's model is a variant of Reactor: one Acceptor accepts connections, and multiple Handlers handle I/O.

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

Mapped to Netty:

| Classic Reactor | Netty |
|---|---|
| `Reactor` | `NioEventLoop` |
| `Acceptor` | Accept branch in `NioMessageUnsafe.read` |
| `Handler` | A set of Handlers in `ChannelPipeline` |

`ChannelInitializer` does not perform accept; it only installs Handlers into the Pipeline after the Channel has been registered. Confusing the two will send you in the wrong direction when troubleshooting "a connection came in but no Handler was invoked".

### The NioEventLoop Main Loop

`run()` does only three things per iteration:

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

Two things in `select()` are worth noting:

- The timeout passed in is the remaining time until the nearest scheduled task (`delayNanos`), so tasks scheduled with `schedule` are not held up by `select` blocking.
- If consecutive empty returns exceed the threshold (`MIN_PREMATURE_SELECTOR_RETURNS`, default 512), `rebuildSelector()` is called to replace the `Selector` with a new one. This works around a JDK bug involving epoll spurious wakeups on Linux; the symptom is one CPU core pegged at 100% while traffic looks normal.

`runAllTasks()` first fetches due scheduled tasks once, then executes tasks in a deadline-bounded batch, checking for timeout every 64 tasks:

```java
if ((runTasks & 0x3F) == 0) {
    lastExecutionTime = ScheduledFutureTask.nanoTime();
    if (lastExecutionTime >= deadline) {
        break;
    }
}
```

The limit exists so the task queue does not starve I/O. But if a **single** task runs for a long time, the limit becomes ineffective—that is why making a synchronous RPC call in `channelRead` stalls all connections in the group.

### Branches in processSelectedKeys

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

`OP_WRITE` is registered only when the write buffer is backed up; it is not monitored normally—registering `OP_WRITE` on the `Selector` while the socket remains writable causes busy spinning and pegs the CPU.

### Threading Model Constraints

- All events for the same `Channel` are processed by the same thread, so Handlers do not need locking.
- Cross-thread writes must use `channel.writeAndFlush()`; Netty wraps it as a task and submits it to the target EventLoop.
- The default number of EventLoop threads is `CPU cores × 2`; it can be increased for I/O-intensive workloads, and for pure forwarding it can be lowered to the number of cores and still run.
- Blocking operations must be offloaded to a business thread pool: `DefaultEventLoopGroup` is only suitable for non-blocking CPU tasks and provides no protection beyond thread isolation.

## 3. Pipeline and Handlers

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
- If `msg` is a `ByteBuf`, it must be released after use; `SimpleChannelInboundHandler` releases it automatically, while `ChannelInboundHandlerAdapter` does not. A missed release shows up as off-heap memory growing continuously until `OutOfDirectMemoryError`.
- To propagate an exception, either call `ctx.fireExceptionCaught(cause)` or handle it yourself; swallowing the exception leaves the connection half-dead.
- Place codecs near the front of the Pipeline; frame decoders such as `LengthFieldBasedFrameDecoder` must come before business Handlers.

## 4. ByteBuf

`ByteBuf` is an abstract class; do not instantiate it directly with `new`—create it with `Unpooled` or an allocator:

```java
ByteBuf buf = ctx.alloc().buffer(256);      // 跟随 Channel 的分配器（默认池化）
buf.writeInt(1);
buf.writeBytes(payload);

int id = buf.readInt();                     // readerIndex 前移
int readable = buf.readableBytes();          // writerIndex - readerIndex
buf.release();                               // 引用计数归零才真正归还内存
```

Differences from `ByteBuffer`:

- Separate read and write indices; switching between reading and writing does not require `flip()`.
- Capacity expands on demand; `ensureWritable()` grows it automatically.
- Reference-counted; pooled allocation relies on it for return, and forgetting `release()` causes a leak.
- Supports `slice()` / `duplicate()` to share underlying memory without copying data.

Pooling has been the default since 4.1 (`PooledByteBufAllocator`); explicitly setting it only makes sense when you need to change the allocation strategy:

```java
// 服务端：option 作用于父 Channel（监听 socket），childOption 作用于每条连接
b.childOption(ChannelOption.ALLOCATOR, PooledByteBufAllocator.DEFAULT);
b.childOption(ChannelOption.TCP_NODELAY, true);
```

Writing it as `option(ChannelOption.ALLOCATOR, ...)` only affects the listening socket and has no effect on business connections—a classic case of a configuration that "looks like it took effect but actually did not".

## 5. Four Forms of Zero-Copy

"Zero-copy" in Netty refers to four different things. Mixing them up will lead to misdiagnosing performance bottlenecks:

| Form | Approach | What It Eliminates |
|---|---|---|
| Off-heap buffer | Read directly into `DirectByteBuf` | One copy from heap to off-heap |
| Composite buffer | `CompositeByteBuf` combines multiple `ByteBuf`s | The full copy during coalescing |
| Slicing and views | `slice()` / `duplicate()` | Data copying during splitting |
| File transfer | `FileRegion` + `transferTo` | The copy between user space and kernel space |

The first three only eliminate copies inside the JVM; only the last involves zero-copy at the system-call level. `FileRegion` relies on `sendfile` and is unavailable when TLS is enabled (encryption requires reading into user space), so in that case you can only fall back to `ChunkedFile`.

```java
// 组合缓冲：把 header 和 body 合成一个逻辑上的连续缓冲
CompositeByteBuf composite = Unpooled.compositeBuffer();
composite.addComponents(true, header, body);   // true 表示自动调整 writerIndex
```

## 6. Common Configuration and Troubleshooting

- **Write buffer watermarks**: The default high/low watermarks of `WriteBufferWaterMark` are 32KB / 64KB. When `channel.isWritable()` becomes false, you should throttle. Increase them for slow-consumer scenarios; otherwise `writeAndFlush` will keep accumulating until OOM.
- **Idle connection detection**: `IdleStateHandler` read idle detection needs to be paired with a business-layer heartbeat. Adding only the handler without sending heartbeats is meaningless.
- **`SO_BACKLOG`**: The default is rather small; it can be raised to 1024 under high-concurrency connection establishment.
- **`TCP_NODELAY`**: Enabled by default in Netty; there is no need to disable it for small packets.
- **Shutdown order**: `shutdownGracefully()` stops accepting new tasks before exiting. Do not use `shutdownNow()`.

| Symptom | Common Cause |
|---|---|
| One CPU core at 100%, traffic normal | epoll empty polling; check whether `rebuildSelector` is triggered |
| Off-heap memory grows until OOM | `ByteBuf` not `release()`d |
| Business processing slows down and drags down all connections | Blocking call in the EventLoop |
| Client receives no data and no error | Write buffer is full but `isWritable()` is not checked |

## Related Reading

- [JNA: Calling Native Libraries from Java](/en/backend/jna): how to integrate when you need to go down to native libraries
- [Kafka Storage and Replication Mechanisms](/en/backend/kafka): network-layer implementation of messaging systems
- [Spring Container, AOP, and Declarative Transactions](/en/backend/spring): threads and lifecycle in the container