---
isTimeLine: true
title: "TS: Type Boundaries and ES6 Pitfalls"
description: Starting from three situations—enabling strict floods you with errors, third-party library types don’t line up, and any spreads through callbacks—this covers essential tsconfig options, unknown and type narrowing, the cost of as assertions and enums, plus common pitfalls with arrow-function this, destructuring, classes, async/await, and ESM.
date: 2024-05-23
updated: 2026-12-31
tags:
- TypeScript
- ES6
- Frontend
categories:
- Frontend Technology
- Frontend
- Front-end
head:
- - meta
  - name: keywords
    content: TypeScript,ES6,tsconfig,strict mode,Type narrowing,Generics,Arrow function
translatedFrom: 284989078034438e
---
# TS: Type Boundaries and ES6 Pitfalls

Once `strict` is enabled, the screen fills with “Object is possibly null” errors; third-party library types don’t line up, and `any` quietly spreads out from some callback. The syntax docs are comprehensive; what actually takes time is configuration and type boundaries.

## Compile-Time Types, Erased at Runtime

TypeScript adds a compile-time type system on top of JavaScript. The benefits are editor completion and navigation, locating all references during refactoring, and catching some runtime errors at compile time. The costs are equally clear: an extra compile and build step, having to write `d.ts` yourself when third-party libraries lack types, and overdoing types slowing development.

These types are completely erased after compilation; the output is plain JavaScript, with no runtime type checking. So don’t expect the type system to block invalid data—JSON returned by APIs still needs validation.

## Fix null First with strict

After enabling `strict`, the most common error is “Object is possibly null.” The way to deal with it is to start from these errors and make every boundary explicit one by one. For new projects, turn on `strict` directly, which brings in the set of checks including `noImplicitAny` and `strictNullChecks` all at once. For array index access, consider adding `noUncheckedIndexedAccess`, which changes the return type to `T | undefined` and forces you to handle out-of-bounds access.

| Option | Suggested value | Reason |
|---|---|---|
| `strict` | `true` | Enables the group of checks below at once; the default baseline for new projects |
| `noImplicitAny` | Enabled by strict | Disallows implicit any and prevents silent type degradation |
| `strictNullChecks` | Enabled by strict | `null`/`undefined` can no longer be assigned to arbitrary types |
| `noUncheckedIndexedAccess` | `true` | Array index access returns `T \| undefined`, forcing you to handle out-of-bounds access |
| `target` | `ES2022` or higher | Determines the degree of syntax downleveling |
| `moduleResolution` | `bundler` (frontend) | Matches Vite/webpack resolution rules |
| `skipLibCheck` | `true` | Skips type checking of `node_modules`, noticeably speeding up builds |

## any Spreads Through Callbacks

`any` gives up type checking and spreads to all downstream variables: if an `any` participates in an operation, the result is also `any`, and type checking fails all the way down. `unknown` means “not known yet” and must be narrowed before use. External inputs (`JSON.parse`, event callbacks, `fetch` return values) should be declared as `unknown` and then validated.

Control-flow narrowing requires no extra annotations. As soon as a `typeof` check enters a branch, the type changes with it:

```typescript
function format(v: string | number | Date): string {
  if (typeof v === 'string') return v            // string
  if (typeof v === 'number') return String(v)    // number
  return v.toISOString()                          // Date
}
```

Custom type guards encapsulate the check in a function. Only when the return type is written as `v is Person` will the compiler accept it:

```typescript
function isPerson(v: unknown): v is Person {
  return typeof v === 'object' && v !== null && 'firstName' in v
}
```

`as` assertions do no runtime checking. If written incorrectly, compilation still passes and it only blows up at runtime. For uncertain input, first use `unknown` plus validation, then rely on narrowing to get a concrete type.

## Interfaces Can Merge, type Can Union

Both are interchangeable in most scenarios; the difference is how they extend. `interface` supports declaration merging, automatically combining declarations with the same name, making it suitable for describing extensible object structures; `type` can express unions, conditional types, and other forms that `interface` cannot.

```typescript
interface Person {
  firstName: string
  lastName: string
}

type Point = { x: number; y: number }
```

## Literal Unions Are Lighter Than enum

Literal unions are more suitable for the frontend than `enum`: smaller output, and direct string comparison. A regular `enum` generates a runtime object, increasing size and introducing unexpected behavior. `type` can also express intersection types: `User = WithId & { name: string }` means satisfying both shapes at once.

```typescript
type Status = 'idle' | 'loading' | 'success' | 'error'  // 字面量联合，比 enum 更轻
type WithId = { id: string }
type User = WithId & { name: string }                   // 交叉类型 = 同时满足
```

## Generic Constraints Are Not Inheritance

`extends` in generics expresses a constraint: `T` must at least satisfy a certain shape; it is not an inheritance relationship. `keyof T` turns an object’s keys into a union type, so functions like `pick` can obtain the precise return type `T[K]`.

```typescript
function first<T>(list: T[]): T | undefined {
  return list[0]
}

function pick<T extends object, K extends keyof T>(obj: T, key: K): T[K] {
  return obj[key]
}
```

## Optional Properties and for...in

Under `exactOptionalPropertyTypes`, `{ a?: string }` and `{ a: string | undefined }` have different semantics: the former means “the key may be absent,” while the latter only means the value may be `undefined`. Do not use `for...in` on arrays; it iterates over keys on the prototype chain. Always use `for...of` or `forEach` for arrays.

## const Only Binds the Name

`const` only guarantees that the binding does not change; the object’s contents can still be modified. Variables declared with `let` and `const` throw a `ReferenceError` if accessed before declaration—this is the temporal dead zone—while `var` in the same position yields `undefined`.

```javascript
let x = 10
const y = 20
x = 15 // 允许
// y = 25 // TypeError: Assignment to constant variable
```

## Arrow Functions Have No Own this

Arrow functions do not have their own `this`; they capture the outer `this` at definition time. Use arrow functions for callbacks that need the outer `this`; use `function` for object methods that need dynamic `this` and for Vue Options API methods. Arrow functions also cannot be called with `new` and do not have `arguments`.

```javascript
const add = (a, b) => a + b
```

## Destructuring Defaults Eliminate Null Checks

Template literals use backticks to concatenate variables, with `${name}` embedding values directly. Destructuring supports renaming and default values, and is commonly used in function parameters; combined with defaults, it eliminates a pile of null checks.

```javascript
const name = 'John'
console.log(`Hello, ${name}!`)

let [a, b] = [1, 2]
let { name: userName, age = 18 } = { name: 'John' }  // 可重命名、可设默认值
```

Function parameters are also often destructured directly, with an empty object as a fallback when no argument is passed. Write defaults in the destructuring, and callers who omit fields will not get `undefined`:

```javascript
function connect({ host = '127.0.0.1', port = 6379 } = {}) { /* ... */ }
```

## Spread Only Makes a Shallow Copy

Array spread flattens a number of items into a new array; object spread collects the remaining properties into `rest`. Object spread is a shallow copy; nested objects remain the same reference:

```javascript
let arr2 = [1, ...[2, 3], 4]                 // [1, 2, 3, 4]
let { id, ...rest } = { id: 1, a: 2, b: 3 }  // rest = { a: 2, b: 3 }
```

## class Is Still Prototype Inheritance

`class` is syntactic sugar for prototype inheritance, but there are behavioral differences. Class bodies are in strict mode by default, methods are non-enumerable, and it must be called with `new`.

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

## Don’t Write async Serially

`async` functions always return a Promise, and `await` only pauses the current function without blocking the thread. Use `Promise.all` for concurrent scenarios; do not write serial `await`, which is the most common performance problem.

```javascript
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function run() {
  await sleep(1000)
  console.log('done')
}
```

## ESM Static Top-Level Imports

ESM is statically parsed, so `import` must be at the top level, which bundlers use for tree-shaking. When mixing with CommonJS, note that `__dirname` and `require` do not exist in ESM.

```javascript
// math.js
export function add(x, y) {
  return x + y
}

// main.js
import { add } from './math.js'
```

## Related Reading

- [Next.js 16: Routing, Caching, and Boundaries](/en/frontend/nextjs): how these syntax features are used in practice in the framework
- [Caddy Goes Live: Certificates, Reverse Proxy, and Troubleshooting](/en/devops/caddy): hosting and caching of static output

## References

- [TypeScript Handbook: Everyday Types](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html)
- [tsconfig: All Options](https://www.typescriptlang.org/tsconfig)
- [ECMAScript 2015 Specification](https://262.ecma-international.org/6.0/)