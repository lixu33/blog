---
isTimeLine: true
title: "Calling .so with JNA: long, Memory, and Callbacks"
description: "Starting from a project stuck on JDK 21 with the vendor shipping only a single .so: covers loadLibrary's deprecation after JNA 5.x, library names and paths in Native.load, long width differences, Structure write/read, callback strong references and errno, plus microsecond overhead, two memory leaks, and whether to migrate to FFM."
date: 2024-06-03
updated: 2026-12-31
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
    content: JNA,Java Native Access,JNI,FFM API,Java calls DLL,Structure mapping
translatedFrom: 8a3ba56e9a8f24c4
---
# Calling .so with JNA: long, Memory, and Callbacks

The project runs on JDK 21. The vendor provides only a `.so`, and no one on the team can write a C bridge. There are usually three entry points for integrating a native library: the vendor supplies only a `.so`/`.dll`, the project already has an existing native library, or a system call is not wrapped by the JDK.

The first case requires using JNI to write C header files and a bridge layer yourself, and no one can take that on. FFM was still in preview in JDK 21 and earlier. So use JNA first to get the calls working, then decide later whether to migrate to FFM.

## JDK 21 with only a .so: get it working before considering migration

Among the three approaches, JNI has the highest performance, provided you can accept maintaining C bridge code; JNA and FFM do not require writing a C bridge, and the difference comes down to call overhead and struct mapping.

JNA has medium performance, with reflection and call overhead, and is suitable when you do not want to touch C and need to quickly integrate an existing library; FFM (`java.lang.foreign`) has high performance, close to JNI.

The FFM API became final in JDK 22, and JDK 25 has become an LTS release. New projects on JDK 22+ should evaluate FFM first. This project is stuck on JDK 21, so JNA was used first.

## Getting it working for the first time: library name, path, and encoding

`Native.loadLibrary` has been deprecated since JNA 5.x and was uniformly replaced with `Native.load`. The interface only declares the functions to be called; the library name omits the `lib` prefix and the extension:

```java
import com.sun.jna.Library;
import com.sun.jna.Native;

public interface MyLib extends Library {
    int add(int a, int b);
}

MyLib lib = Native.load("mylib", MyLib.class);
```

JNA searches for the actual file according to platform rules. If the library name is `mylib`, the file on disk is one of the following three. The search path comes from `jna.library.path`, `java.library.path`, and the system default paths:

| Platform | Actual file searched for |
|---|---|
| Linux | `libmylib.so` |
| macOS | `libmylib.dylib` |
| Windows | `mylib.dll` |

When the file cannot be found, the exception message lists all filenames that were tried; `UnsatisfiedLinkError: no xxx in java.library.path` usually means the library name or path is wrong, or that another dependent `.so` is missing; use `ldd` to check.

To specify a full path or options, use the overload with `opts`. The two most commonly changed options are encoding and calling convention; garbled Chinese text and stdcall on Windows both get stuck here:

```java
Map<String, Object> opts = new HashMap<>();
opts.put(Library.OPTION_STRING_ENCODING, "UTF-8");   // 默认用系统编码，中文环境常踩坑
opts.put(Library.OPTION_CALLING_CONVENTION, 0);      // stdcall=0(Windows 需注意)
MyLib lib = Native.load("/opt/mylib/libmylib.so", MyLib.class, opts);
```

`OPTION_STRING_ENCODING` converts `String` using the platform character set by default. On Windows with a GBK environment, it passes UTF-8 to the native function, so Chinese text becomes garbled. When Chinese text is garbled, first set this option to `UTF-8`; a value of 0 for `OPTION_CALLING_CONVENTION` means stdcall, which needs attention on Windows.

## Wrong return value? Check the width of long first

In the usual type mappings, `byte` maps to `int8_t` / `char`, `short` to `int16_t`, `int` to `int32_t`, `float` / `double` to `float` / `double`, `String` to `const char*`, `Pointer` to any pointer, and `int[]` to `int*` with the array passed by address. `long` is not included because its width varies by platform.

`long` is the biggest pitfall: on 64-bit Linux, C `long` is 8 bytes, while on Windows it is 4 bytes, corresponding to LP64 and LLP64. Java `long` is always 8 bytes, so when the widths do not match, the return value will be wrong.

If the native parameter is a C `long` and the code runs on Windows, use `int` on the Java side; to make the semantics platform-independent, use `NativeLong`, or change the native interface to `int64_t`. When the return value is obviously wrong, check the width of `long` first.

## Two blocks of memory in a struct: write and read cannot be skipped

Start with a struct with two integer fields. It extends `Structure`, and the field order is fixed with `@Structure.FieldOrder`; the order must match the C struct. Without `@FieldOrder`, the order follows reflection and is unreliable; since JNA 5, explicit declaration is required:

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

A `Structure` has two memory views: the Java object and native memory. Before a call, you must call `write()` to synchronize Java fields to native memory; after the call, you must call `read()` to synchronize back. A struct cannot contain Java reference types, except `String`, which is handled as `char*`; nested structs must use instances of the same class.

Specify the passing mode explicitly with `Structure.ByReference` or `Structure.ByValue`. The following snippet puts `write()`, the native call, and `read()` together:

```java
Point p = new Point();
p.x = 10;
p.y = 20;
p.write();              // 同步到原生内存
lib.fillPoint(p);       // 原生函数修改内存
p.read();               // 读回 Java 字段
```

If you omit `write()` or `read()`, the fields will not match native memory. If the struct memory layout does not match C, the JVM will crash and leave an `hs_err_pid` file.

## If a callback is garbage-collected, the JVM crashes outright

The callback interface must extend `Callback`, and the method signature should follow the native library function, with the types in the signature following JNA's mapping rules. For example, this `MyCallback`:

```java
public interface MyCallback extends Callback {
    void invoke(int result);
}
```

The callback object must be held by a strong reference, usually in a static field or a container member; otherwise, after the callback is garbage-collected, a subsequent call from the native side will crash the JVM directly. This is the most typical cause of JNA crashes.

Regarding threading, JNA itself does not synchronize; whether the native library is thread-safe depends entirely on the library itself. The same `Library` instance can be shared across multiple threads, and method calls themselves are independent; shared `Structure` or `Memory` instances need your own locking.

## Without a throws declaration, errno errors silently return an error value

When a native function reports errors through `errno`, the interface method must declare `throws LastErrorException`. Only then will JNA check `errno` after the return value and throw:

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

Without a `throws` declaration, no exception is thrown and an error value is simply returned silently; `e.getErrorCode()` is equivalent to `Native.getLastError()`. For the meaning of `errno`, check the man pages for the platform.

## Microsecond overhead and two sources of memory leaks

Every JNA call incurs the overhead of crossing the JNI boundary plus reflection dispatch, on the microsecond scale. Under dense calls, this noticeably slows things down, especially when the same function is called repeatedly in a loop. There are several possible optimizations:

- Reduce the number of calls and pass arrays in batches; do not make a single call per loop iteration
- Use `new Memory(size)` to allocate off-heap memory and read/write it with `Pointer`, avoiding `byte[]` copying
- Avoid frequently creating `Structure` objects; struct objects can be reused, and after changing fields you only need to call `write()`
- Disable type-checking overhead; generally no extra handling is needed in production; do not enable `OPTION_ALLOW_OBJECTS` when calling `Native.load`

There are two sources of memory leaks. Memory allocated by `Memory` or `Native.malloc` is freed by the GC or by `dispose()`; if long-lived objects keep holding it, it will keep growing. Memory allocated by the native library itself and returned as a pointer is not freed by JNA; you must call the corresponding `free` function. When memory keeps growing, check these two places first.

## Should You Migrate to FFM: JDK 22 and Later

In JDK 22+, FFM is written like this. First get `Linker.nativeLinker()`, then use `SymbolLookup` to find the symbol and `downcallHandle` to create a `MethodHandle`:

```java
// FFM 的写法（JDK 22+）
Linker linker = Linker.nativeLinker();
SymbolLookup lookup = SymbolLookup.libraryLookup("mylib", Arena.global());
MethodHandle add = linker.downcallHandle(
        lookup.find("add").orElseThrow(),
        FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.JAVA_INT, ValueLayout.JAVA_INT));
int result = (int) add.invokeExact(1, 2);
```

FFM is built into the JDK and requires no third-party dependency; JNA requires an extra jar. FFM calls have lower overhead, and memory lifecycle is explicitly managed by `Arena`, so there is no chance of forgetting to call `free`.

JNA's automatic struct mapping is more convenient; with FFM, you have to calculate `MemoryLayout` manually and write more boilerplate. Projects that already have a large amount of JNA code, or need automatic struct mapping, callbacks, `Pointer` arithmetic, and community wrappers such as `jna-platform`, should keep using JNA.

The Windows API wrappers in `jna-platform` are exactly this kind of ready-made wrapper. The conditions for changing your mind are also clear: the project has upgraded to JDK 22+, call overhead has become a bottleneck, or you want to use `Arena` to manage memory lifecycle. If you are still on JDK 21, or depend on wrappers such as `jna-platform`, there is no need to migrate.

## Related Reading

- [Netty: one thread handles hundreds of connections](/en/backend/netty): Custom protocols and zero-copy
- [Spring Annotation Failure: Container and Proxy Chain](/en/backend/spring): Wrapping native calls in a Spring project
- [Don't use ECB with AES; RSA for key wrapping only](/en/security/aes): Calling crypto libraries and choosing modes

## References

- [JNA official documentation and API](https://java-native-access.github.io/jna/5.14.0/javadoc/)
- [JEP 454: Foreign Function & Memory API](https://openjdk.org/jeps/454)
- [JNA Structure usage guide](https://github.com/java-native-access/jna/blob/master/www/StructuresAndUnions.md)