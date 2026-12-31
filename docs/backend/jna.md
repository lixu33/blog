---
isTimeLine: true
title: JNA 调 .so：long、内存与回调
description: 项目停在 JDK 21、厂商只给一个 .so 的现场出发，讲 JNA 5.x 之后 loadLibrary 废弃、Native.load 的库名与路径、long 宽度差、Structure 的 write/read、回调强引用与 errno，以及微秒开销、两处内存泄漏和要不要迁 FFM。
date: 2024-06-03
updated: 2026-12-31
author: 烟霞不系舟
lang: zh-CN
categories:
- 后端技术
- Backend
tags:
- Java
- JNA
- JNI
head:
- - meta
  - name: keywords
    content: JNA, Java Native Access, JNI, FFM API, Java 调用 dll, Structure 映射
---

# JNA 调 .so：long、内存与回调

项目跑在 JDK 21 上，厂商只给了一个 `.so`，队里没有能写 C 桥接的人。接 native 库的入口通常有三类：厂商只给 `.so`/`.dll`、项目里已有现成的 native 库，或者某个系统调用 JDK 没有封装。

第一类要 JNI 自己写 C 头文件和桥接层，没人能接；FFM 在 JDK 21 及以前还是 preview。所以先用 JNA 把调用跑通，后面再判断要不要迁 FFM。

## JDK 21 只有 .so：先跑通再谈迁移

三种方式里，JNI 性能最高，前提是能接受维护 C 桥接代码；JNA 和 FFM 都不用写 C 桥接，差别落在调用开销和结构体映射上。

JNA 性能中等，有反射与调用开销，适合不想碰 C、快速集成现有库；FFM（`java.lang.foreign`）性能高，接近 JNI。

FFM API 在 JDK 22 正式转正，JDK 25 已成为 LTS，新项目在 JDK 22+ 上应优先评估 FFM。这个项目停在 JDK 21，所以先上了 JNA。

## 第一次跑通：库名、路径与编码

`Native.loadLibrary` 在 JNA 5.x 之后已经废弃，统一换成 `Native.load`。接口只声明要调用的函数，库名不写 `lib` 前缀和扩展名：

```java
import com.sun.jna.Library;
import com.sun.jna.Native;

public interface MyLib extends Library {
    int add(int a, int b);
}

MyLib lib = Native.load("mylib", MyLib.class);
```

JNA 按平台规则搜索实际文件，库名写 `mylib`，落到磁盘上分别是下面三种。搜索路径来自 `jna.library.path`、`java.library.path` 和系统默认路径：

| 平台 | 实际查找的文件 |
|---|---|
| Linux | `libmylib.so` |
| macOS | `libmylib.dylib` |
| Windows | `mylib.dll` |

找不到时，异常信息会列出尝试过的所有文件名；`UnsatisfiedLinkError: no xxx in java.library.path` 通常是库名或路径不对，也可能是依赖的其他 `.so` 缺失，用 `ldd` 查。

要指定完整路径或选项，用带 `opts` 的重载。最常改的是编码和调用约定两项，中文乱码和 Windows 上的 stdcall 都卡在这里：

```java
Map<String, Object> opts = new HashMap<>();
opts.put(Library.OPTION_STRING_ENCODING, "UTF-8");   // 默认用系统编码，中文环境常踩坑
opts.put(Library.OPTION_CALLING_CONVENTION, 0);      // stdcall=0(Windows 需注意)
MyLib lib = Native.load("/opt/mylib/libmylib.so", MyLib.class, opts);
```

`OPTION_STRING_ENCODING` 默认用平台字符集转换 `String`，在 GBK 环境的 Windows 上会把 UTF-8 传给原生函数，中文就变成乱码。中文乱码时，先把这个选项设成 `UTF-8`；`OPTION_CALLING_CONVENTION` 的 0 是 stdcall，Windows 上需要留意。

## 返回值不对，先查 long 宽度

常见的类型对应关系里，`byte` 对 `int8_t` / `char`，`short` 对 `int16_t`，`int` 对 `int32_t`，`float` / `double` 对 `float` / `double`，`String` 对 `const char*`，`Pointer` 对任意指针，`int[]` 对 `int*` 且数组按地址传入。`long` 不在其中，因为它宽度随平台变。

`long` 是最大的坑：Linux 64 位下 C 的 `long` 是 8 字节，Windows 上是 4 字节，对应 LP64 与 LLP64。Java 的 `long` 恒为 8 字节，宽度不一致时返回值就会错。

原生参数是 C `long` 且跑在 Windows 上，Java 侧改用 `int`；想让语义与平台无关，改用 `NativeLong`，或者把原生接口改成 `int64_t`。返回值明显不对时，先核对 `long` 的宽度。

## 结构体两块内存：write 和 read 不能省

先看一个带两个整型字段的结构体，它继承 `Structure`，字段顺序用 `@Structure.FieldOrder` 固定；顺序必须与 C 结构体一致，`@FieldOrder` 不写会按反射顺序，靠不住，JNA 5 之后要求显式声明：

```java
import com.sun.jna.Structure;

@Structure.FieldOrder({"x", "y"})
public class Point extends Structure {
    public int x;
    public int y;

    public Point() { super(); }
    public Point(Pointer p) { super(p); read(); }   // 从原生内存反序列化
}
```

`Structure` 有两块内存视图：Java 对象和原生内存。调用前要 `write()` 把 Java 字段同步到原生内存，调用后要 `read()` 反向同步；结构体里不能有 Java 引用类型，`String` 除外，会按 `char*` 处理，嵌套结构体要用同类实例。

传递方式用 `Structure.ByReference` 或 `Structure.ByValue` 明确。下面这段把 `write()`、原生调用和 `read()` 放在一起：

```java
Point p = new Point();
p.x = 10;
p.y = 20;
p.write();              // 同步到原生内存
lib.fillPoint(p);       // 原生函数修改内存
p.read();               // 读回 Java 字段
```

漏掉 `write()` 或 `read()`，字段就和原生内存对不上。结构体内存布局与 C 不一致时，JVM 会崩，留下 `hs_err_pid` 文件。

## 回调被 GC 回收，JVM 直接崩

回调接口要继承 `Callback`，方法签名照原生库的函数写，签名里的类型按 JNA 的映射规则来。比如这个 `MyCallback`：

```java
public interface MyCallback extends Callback {
    void invoke(int result);
}
```

回调对象必须被强引用持有，通常放在静态字段或容器成员里；否则回调被 GC 回收后，原生侧再次调用会直接崩 JVM，这是 JNA 最典型的崩溃原因。

线程方面，JNA 本身不做同步，原生库是否线程安全完全取决于库本身。同一 `Library` 实例可在多线程共用，方法调用本身是独立的；共享的 `Structure` 或 `Memory` 实例需要自己加锁。

## errno 不声明 throws，就静默返回错误值

原生函数用 `errno` 报错时，接口方法要声明 `throws LastErrorException`。这样 JNA 才会在返回值后检查 `errno` 并抛出：

```java
public interface MyLib extends Library {
    int openDevice(int id) throws LastErrorException;
}

try {
    lib.openDevice(1);
} catch (LastErrorException e) {
    int code = e.getErrorCode();    // 等价于 Native.getLastError()
    // errno 含义按平台查 man 手册
}
```

不声明 `throws` 不会抛异常，只会静默返回错误值；`e.getErrorCode()` 等价于 `Native.getLastError()`，`errno` 含义按平台查 man 手册。

## 微秒开销与两处内存泄漏

JNA 每次调用都有跨 JNI 边界加反射分发的开销，量级在微秒级，密集调用时会明显拖慢，尤其是循环里反复调同一个函数。能优化的方向有几条：

- 减少调用次数，批量传数组，别在循环里单次调用
- 用 `new Memory(size)` 分配堆外内存，配合 `Pointer` 读写，避免 `byte[]` 复制
- 避免频繁创建 `Structure`，结构体对象可以复用，改完字段只需 `write()`
- 关闭类型检查开销，生产环境一般不用额外处理，`Native.load` 时不要开 `OPTION_ALLOW_OBJECTS`

内存泄漏有两个来源。`Memory` 或 `Native.malloc` 分配的内存由 GC 或 `dispose()` 释放，长生命周期对象一直持有就会涨；原生库自己分配、返回指针的内存，JNA 不负责释放，必须调对应的 `free` 函数。内存持续增长时，先查这两处。

## 要不要迁 FFM：JDK 22 以后

FFM 的写法在 JDK 22+ 是这样。先拿 `Linker.nativeLinker()`，再用 `SymbolLookup` 找符号、`downcallHandle` 建 `MethodHandle`：

```java
// FFM 的写法（JDK 22+）
Linker linker = Linker.nativeLinker();
SymbolLookup lookup = SymbolLookup.libraryLookup("mylib", Arena.global());
MethodHandle add = linker.downcallHandle(
        lookup.find("add").orElseThrow(),
        FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.JAVA_INT, ValueLayout.JAVA_INT));
int result = (int) add.invokeExact(1, 2);
```

FFM 是 JDK 内置，不需要第三方依赖；JNA 要额外带一个 jar。FFM 调用开销更低，内存生命周期由 `Arena` 明确管理，不会出现忘了 `free` 的情况。

JNA 的结构体自动映射更省事；FFM 要手动计算 `MemoryLayout`，样板代码更多。已有大量 JNA 代码，或需要自动结构体映射、回调、`Pointer` 算术和 `jna-platform` 这类社区封装的项目，继续用 JNA。

`jna-platform` 里的 Windows API 就是这类现成封装。改主意的条件也清楚：项目升到 JDK 22+，调用开销变成瓶颈，或者想用 `Arena` 管内存生命周期；还留在 JDK 21，或依赖 `jna-platform` 这类封装，就没必要迁。

## 相关阅读

- [Netty 一条线程管几百连接](/backend/netty)：自定义协议与零拷贝
- [Spring 注解失效：容器与代理链](/backend/spring)：在 Spring 项目里封装 native 调用
- [AES 别用 ECB，RSA 只包密钥](/security/aes)：加密库的调用与模式选择

## 参考

- [JNA 官方文档与 API](https://java-native-access.github.io/jna/5.14.0/javadoc/)
- [JEP 454: Foreign Function & Memory API](https://openjdk.org/jeps/454)
- [JNA Structure 使用说明](https://github.com/java-native-access/jna/blob/master/www/StructuresAndUnions.md)
