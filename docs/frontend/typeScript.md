---
isTimeLine: true
title: TS：类型边界与 ES6 坑
description: 从打开 strict 满屏报错、第三方库类型对不上、any 顺回调扩散三个现场出发，讲 tsconfig 必开项、unknown 与类型收窄、as 断言和 enum 的代价，以及箭头函数 this、解构、class、async/await 和 ESM 的常见坑。
date: 2024-05-23
updated: 2026-12-31
tags:
- TypeScript
- ES6
- 前端
categories:
- 前端技术
- Frontend
- 前端
head:
- - meta
  - name: keywords
    content: TypeScript, ES6, tsconfig, strict 模式, 类型收窄, 泛型, 箭头函数
---

# TS：类型边界与 ES6 坑

`strict` 一开，满屏都是「对象可能为 null」的报错；第三方库的类型对不上，`any` 又从某个回调里悄悄扩散出去。语法文档写得很全，真正花时间的是配置和类型边界。

## 编译期类型，运行时擦除

TypeScript 在 JavaScript 之上加了一层编译期类型系统，收益是编辑器能补全和跳转、重构时能定位所有引用、一部分运行时错误能提前到编译期发现。代价同样明确：多一个编译和构建步骤，第三方库缺类型时要自己补 `d.ts`，类型写过头会拖慢开发。

这些类型在编译后被完全擦除，产物就是普通 JavaScript，运行时没有任何类型检查。因此别指望类型系统挡住非法数据，接口返回的 JSON 该校验还是要校验。

## strict 先修 null

`strict` 打开后最常见的报错是「对象可能为 null」，解决办法是从这类报错入手，把每个边界一个个写明确。新项目直接开 `strict`，一次带入 `noImplicitAny`、`strictNullChecks` 这一组检查。数组下标访问建议加 `noUncheckedIndexedAccess`，返回类型会变成 `T | undefined`，逼着处理越界。

| 选项 | 建议值 | 原因 |
|---|---|---|
| `strict` | `true` | 一次开启下面这一组检查，是新项目的默认前提 |
| `noImplicitAny` | 由 strict 带入 | 禁止隐式 any，避免类型静默退化 |
| `strictNullChecks` | 由 strict 带入 | `null`/`undefined` 不再能赋给任意类型 |
| `noUncheckedIndexedAccess` | `true` | 数组下标访问返回 `T \| undefined`，逼你处理越界 |
| `target` | `ES2022` 或更高 | 决定语法降级程度 |
| `moduleResolution` | `bundler`（前端） | 与 Vite/webpack 的解析规则一致 |
| `skipLibCheck` | `true` | 跳过 `node_modules` 的类型检查，明显加快构建 |

## any 顺回调一路传染

`any` 会放弃类型检查，并传染给所有下游变量：一个 `any` 参与运算，结果也是 `any`，类型检查一路失效。`unknown` 表示「还不知道」，使用前必须先收窄，外部输入（`JSON.parse`、事件回调、`fetch` 返回值）应当声明为 `unknown`，然后校验。

控制流收窄不需要额外标注。`typeof` 判断一进分支，类型就跟着变：

```typescript
function format(v: string | number | Date): string {
  if (typeof v === 'string') return v            // string
  if (typeof v === 'number') return String(v)    // number
  return v.toISOString()                          // Date
}
```

自定义类型守卫把判断封进函数。返回类型写成 `v is Person`，编译器才会认账：

```typescript
function isPerson(v: unknown): v is Person {
  return typeof v === 'object' && v !== null && 'firstName' in v
}
```

`as` 断言不做运行时检查，写错了编译照样通过，只在运行时炸。遇到不确定的输入，先用 `unknown` 加校验，再靠收窄拿到具体类型。

## 接口能合并，type 能联合

两者在多数场景下可以互换，差异在扩展方式。`interface` 可以声明合并，同名自动叠加，适合描述可扩展的对象结构；`type` 能表达联合类型、条件类型等 `interface` 做不到的形式。

```typescript
interface Person {
  firstName: string
  lastName: string
}

type Point = { x: number; y: number }
```

## 联合类型比 enum 轻

字面量联合比 `enum` 更适合前端：产物更小，能直接用字符串比较；普通 `enum` 会生成运行时对象，体积变大，还会带出非预期行为。`type` 还能表达交叉类型，`User = WithId & { name: string }` 表示同时满足两个形状。

```typescript
type Status = 'idle' | 'loading' | 'success' | 'error'  // 字面量联合，比 enum 更轻
type WithId = { id: string }
type User = WithId & { name: string }                   // 交叉类型 = 同时满足
```

## 泛型约束不是继承

`extends` 在泛型里表示约束，`T` 至少要满足某个形状，不是继承关系。`keyof T` 把对象的键提成联合类型，`pick` 这类函数因此能拿到 `T[K]` 的精确返回类型。

```typescript
function first<T>(list: T[]): T | undefined {
  return list[0]
}

function pick<T extends object, K extends keyof T>(obj: T, key: K): T[K] {
  return obj[key]
}
```

## 可选属性与 for...in

`{ a?: string }` 和 `{ a: string | undefined }` 在 `exactOptionalPropertyTypes` 下语义不同，前者表示「可以没有这个键」，后者只是值可以为 `undefined`。数组不要用 `for...in`，它会遍历原型链上的键，数组一律用 `for...of` 或 `forEach`。

## const 绑定的只是名字

`const` 只保证绑定不变，对象内部仍然可以修改。`let` 和 `const` 声明的变量在声明前访问会抛 `ReferenceError`，这就是暂时性死区，`var` 在同样位置得到的是 `undefined`。

```javascript
let x = 10
const y = 20
x = 15 // 允许
// y = 25 // TypeError: Assignment to constant variable
```

## 箭头函数没有自己的 this

箭头函数没有自己的 `this`，取的是定义时外层的 `this`；回调里想用外层 `this` 就用箭头函数，需要动态 `this` 的对象方法和 Vue 选项式 API methods 则用 `function`。箭头函数也不能用 `new` 调用，且没有 `arguments`。

```javascript
const add = (a, b) => a + b
```

## 解构默认值省掉判空

模板字符串用反引号拼接变量，`${name}` 直接嵌值。解构可以重命名、设默认值，常用于函数参数，配合默认值能省掉一堆判空。

```javascript
const name = 'John'
console.log(`Hello, ${name}!`)

let [a, b] = [1, 2]
let { name: userName, age = 18 } = { name: 'John' }  // 可重命名、可设默认值
```

函数参数也常直接解构，没有传参时用空对象兜底。默认值写在解构里，调用方少传字段也不会得到 `undefined`：

```javascript
function connect({ host = '127.0.0.1', port = 6379 } = {}) { /* ... */ }
```

## 展开只做浅拷贝

数组展开把若干项摊平进新数组，对象展开把剩下的属性收进 `rest`。对象展开是浅拷贝，嵌套对象仍是同一引用：

```javascript
let arr2 = [1, ...[2, 3], 4]                 // [1, 2, 3, 4]
let { id, ...rest } = { id: 1, a: 2, b: 3 }  // rest = { a: 2, b: 3 }
```

## class 仍是原型继承

`class` 是原型继承的语法糖，但行为有差异。类内部默认严格模式，方法不可枚举，必须用 `new` 调用。

```javascript
class Animal {
  constructor(name) {
    this.name = name
  }
  move(meters) {
    console.log(`${this.name} moved ${meters}m.`)
  }
}

class Dog extends Animal {
  bark() {
    console.log('Woof!')
  }
}
```

## async 别写成串行

`async` 函数总是返回 Promise，`await` 只暂停当前函数，不阻塞线程。并发场景用 `Promise.all`，别写成串行 `await`，这是最常见的性能问题。

```javascript
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function run() {
  await sleep(1000)
  console.log('done')
}
```

## ESM 顶层静态导入

ESM 是静态解析的，`import` 必须写在顶层，打包工具据此做 tree-shaking。与 CommonJS 混用时注意 `__dirname`、`require` 在 ESM 里不存在。

```javascript
// math.js
export function add(x, y) {
  return x + y
}

// main.js
import { add } from './math.js'
```

## 相关阅读

- [Next.js 16：路由、缓存与边界](/frontend/nextjs)：这些语法在框架里的实际用法
- [Caddy 上线：证书、反代与排错](/devops/caddy)：静态产物的托管与缓存

## 参考

- [TypeScript 官方手册：Everyday Types](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html)
- [tsconfig 全部选项说明](https://www.typescriptlang.org/tsconfig)
- [ECMAScript 2015 规范](https://262.ecma-international.org/6.0/)
