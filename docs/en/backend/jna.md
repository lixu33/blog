---
isTimeLine: true
title: "JNA: Calling Native Libraries from Java in Practice"
description: JNA's invocation model, type and struct mapping, memory and threading considerations, and trade-offs against JNI and the FFM API finalized in JDK 22. Includes API changes since JNA 5.x (loadLibrary deprecated) and common pitfalls.
date: 2024-06-03
updated: 2026-12-30
author: 烟霞不系舟
lang: zh-CN
categories:
- Backend Technology
- Backend
tags:
- Java
- JNA
- JNI
head:
- - meta
  - name: keywords
    content: JNA,Java Native Access,JNI,FFM API,Calling a DLL from Java,Structure mapping
translatedFrom: d85a960b5ad9964c
---
# JNA: Calling Native Libraries from Java in Practice

The project runs on JDK 21, the vendor only provided a `.so`, and no one on the team can write a C bridge.

There are usually three scenarios for integrating a native library.

The vendor only provides a `.so`/`.dll`, the project already has an existing native library, or a system call isn't wrapped by the JDK.

I ran into the first case: JNI requires writing C headers and a bridge layer yourself, and no one on the team could take it on.

FFM was still a preview in JDK 21 and earlier.

I first got the calls working with JNA, and will decide later whether to migrate to FFM.

## Why Start with JNA

Among the three approaches, JNI has the highest performance, provided you can accept maintaining C bridge code.

Neither JNA nor FFM requires writing a C bridge.

JNA has moderate performance, with reflection and call overhead; it's suitable when you don't want to touch C and need to integrate an existing library quickly.

FFM (`java.lang.foreign`) has high performance, close to JNI.

The FFM API became final in JDK 22, and JDK 25 is now LTS.

So new projects on JDK 22+ should evaluate FFM first.

The project is stuck on JDK 21, so we went with JNA first.

## Getting Native.load Working for the First Time

`Native.loadLibrary` has been deprecated since JNA 5.x; use `Native.load` instead.

```java
import com.sun.jna.Library;
import com.sun.jna.Native;

public interface MyLib extends Library {
    int add(int a, int b);
}

MyLib lib = Native.load("mylib", MyLib.class);
```

The interface only declares the functions to call; the library name omits the `lib` prefix and file extension.

JNA searches for the actual file according to platform rules:

| Platform | File actually searched for |
|---|---|
| Linux | `libmylib.so` |
| macOS | `libmylib.dylib` |
| Windows | `mylib.dll` |

The search path comes from `jna.library.path`, `java.library.path`, and the system default paths.

If it can't be found, the exception message lists every filename it tried.

To specify a full path or options, use the overload that takes `opts`:

```java
Map<String, Object> opts = new HashMap<>();
opts.put(Library.OPTION_STRING_ENCODING, "UTF-8");   // 默认用系统编码，中文环境常踩坑
opts.put(Library.OPTION_CALLING_CONVENTION, 0);      // stdcall=0(Windows 需注意)
MyLib lib = Native.load("/opt/mylib/libmylib.so", MyLib.class, opts);
```

By default, `OPTION_STRING_ENCODING` converts `String` using the platform charset; on Windows in a GBK environment, UTF-8 gets passed to the native function and Chinese becomes garbled.

If Chinese comes out garbled, first set this option to `UTF-8`.

A value of 0 for `OPTION_CALLING_CONVENTION` is stdcall, which needs attention on Windows.

`UnsatisfiedLinkError: no xxx in java.library.path` usually means the library name or path is wrong.

It can also be a missing dependency `.so`; check with `ldd`.

## C long and Java long Have Different Widths

Common type mappings:

- `byte` to `int8_t` / `char`
- `short` to `int16_t`
- `int` to `int32_t`
- `long` width varies by platform, see below
- `float` / `double` to `float` / `double`
- `String` to `const char*`
- `Pointer` to any pointer
- `int[]` to `int*`, with the array passed by address

`long` is the biggest trap.

On 64-bit Linux, C `long` is 8 bytes; on Windows, it is 4 bytes, corresponding to LP64 and LLP64.

Java `long` is always 8 bytes; when the widths differ, return values will be wrong.

If a native parameter is a C `long` and runs on Windows, use `int` on the Java side.

To make the semantics platform-independent, use `NativeLong`, or change the native interface to `int64_t`.

When return values are clearly wrong, check the width of `long` first.

## Structure write and read Cannot Be Omitted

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

Field order must match the C struct; without `@FieldOrder`, JNA falls back to reflection order, which is unreliable.

Since JNA 5, `@FieldOrder` must be declared explicitly.

`Structure` has two memory views: the Java object and native memory.

Before the call, `write()` syncs Java fields to native memory; after the call, `read()` syncs them back.

Specify the passing mode explicitly with `Structure.ByReference` or `Structure.ByValue`.

A structure cannot contain Java reference types, except `String`, which is treated as `char*`.

Nested structures must use instances of the same type.

```java
Point p = new Point();
p.x = 10;
p.y = 20;
p.write();              // 同步到原生内存
lib.fillPoint(p);       // 原生函数修改内存
p.read();               // 读回 Java 字段
```

If you omit `write()` or `read()`, the fields will be out of sync with native memory.

If the structure memory layout doesn't match C, the JVM will crash and leave an `hs_err_pid` file.

## Callbacks Need Strong References, Shared Memory Needs Locking

```java
public interface MyCallback extends Callback {
    void invoke(int result);
}
```

The callback object must be held by a strong reference, usually in a static field or a container member.

Otherwise, once the callback is garbage-collected, a subsequent call from the native side will crash the JVM outright.

This is the most typical cause of JNA crashes.

As for threading, JNA itself does no synchronization; whether the native library is thread-safe depends entirely on the library itself.

The same `Library` instance can be shared across threads; method calls themselves are independent.

Shared `Structure` or `Memory` instances need your own locking.

## errno Must Be Declared as LastErrorException

When a native function reports errors via `errno`, the interface method must declare `throws LastErrorException`.

Only then will JNA check `errno` after the return value and throw.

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

`e.getErrorCode()` is equivalent to `Native.getLastError()`; check the man pages for the meaning of `errno` on your platform.

Without declaring `throws`, no exception is thrown; it only silently returns an error value.

This is an easy link to miss when troubleshooting.

## Microsecond-Level Overhead and Two Sources of Memory Leaks

Every JNA call incurs the overhead of crossing the JNI boundary plus reflection dispatch, on the order of microseconds.

There are several optimization directions:

- Reduce the number of calls: pass arrays in batches instead of making individual calls in a loop
- Use `new Memory(size)` to allocate off-heap memory and read/write with `Pointer`, avoiding `byte[]` copies
- Avoid creating `Structure` objects frequently; structure objects can be reused, and after changing fields you only need `write()`
- Turn off type-checking overhead; production generally doesn't need extra handling, and don't enable `OPTION_ALLOW_OBJECTS` when calling `Native.load`

There are two sources of memory leaks.

Memory allocated by `Memory` or `Native.malloc` is released by GC or `dispose()`; if a long-lived object keeps holding it, usage will grow.

For memory allocated by the native library itself and returned as a pointer, JNA is not responsible for freeing it; you must call the corresponding `free` function.

When memory keeps growing, check these two places first.

## Should We Migrate to FFM Later?

```java
// FFM 的写法（JDK 22+）
Linker linker = Linker.nativeLinker();
SymbolLookup lookup = SymbolLookup.libraryLookup("mylib", Arena.global());
MethodHandle add = linker.downcallHandle(
        lookup.find("add").orElseThrow(),
        FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.JAVA_INT, ValueLayout.JAVA_INT));
int result = (int) add.invokeExact(1, 2);
```

FFM is built into the JDK and needs no third-party dependency; JNA requires an extra jar.

FFM has lower call overhead, and memory lifetimes are explicitly managed by `Arena`, so you won't forget to `free`.

JNA's automatic structure mapping is more convenient; FFM requires manually calculating `MemoryLayout`, with more boilerplate.

My judgment: if a project already has a lot of JNA code, or needs automatic structure mapping, callbacks, `Pointer` arithmetic, and community wrappers like `jna-platform`, keep using JNA.

The Windows API wrappers in `jna-platform` are exactly this kind of ready-made wrapper.

The conditions for changing your mind are also clear: the project upgrades to JDK 22+, call overhead becomes a bottleneck, or you want to use `Arena` to manage memory lifetimes.

If you're still on JDK 21, or depend on wrappers like `jna-platform`, there's no need to migrate.

## Related Reading

- [Netty's Event Loop, Pipeline, and Zero-Copy](/en/backend/netty): custom protocols and zero-copy
- [Spring Container, AOP, and Declarative Transactions](/en/backend/spring): wrapping native calls in a Spring project
- [AES vs. RSA: Choosing Between Symmetric and Asymmetric Encryption](/en/security/aes): calling encryption libraries and choosing modes

## References

- [JNA official documentation and API](https://java-native-access.github.io/jna/5.14.0/javadoc/)
- [JEP 454: Foreign Function & Memory API](https://openjdk.org/jeps/454)
- [JNA Structure usage guide](https://github.com/java-native-access/jna/blob/master/www/StructuresAndUnions.md)