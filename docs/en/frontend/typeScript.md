---
isTimeLine: true
title: TypeScript and ES6 Syntax Essentials
description: "Practical use of the TypeScript type system and ES6+ syntax: the strict options that must be enabled in tsconfig, the difference between unknown and any, type narrowing patterns, and key details of common syntax such as arrow function this, destructuring, and modules."
date: 2024-05-23
updated: 2026-12-30
tags:
- TypeScript
- ES6
- Frontend
categories:
- Frontend Technology
- Frontend
- Frontend
head:
- - meta
  - name: keywords
    content: TypeScript,ES6,tsconfig,strict mode,Type Narrowing,Generics,Arrow function
translatedFrom: 71eb0727d2d1bd73
---
# TypeScript and ES6 Syntax Essentials

TypeScript's syntax documentation is very thorough; what actually takes time is configuration and type boundaries.

Turn `strict` on and the screen fills with errors, third-party library types don't line up, and `any` quietly spreads out from some callback.

## What TypeScript Gives You, and What It Costs

TypeScript adds a compile-time type system on top of JavaScript:

- Benefits: the editor can autocomplete and jump to definitions, refactoring can locate every reference, and some runtime errors are caught at compile time
- Costs: an extra compile/build step; when third-party libraries lack types you have to write `d.ts` yourself; over-engineering types slows development down

Types are completely erased after compilation—the output is plain JavaScript, with no type checking at runtime.

So don't count on the type system to stop invalid data—JSON returned by an API still needs runtime validation.

## Turn These tsconfig Options On First

| Option | Recommended value | Reason |
|---|---|---|
| `strict` | `true` | Enables the group of checks below in one go; the default premise for new projects |
| `noImplicitAny` | included by strict | Forbids implicit any, preventing types from silently degrading |
| `strictNullChecks` | included by strict | `null`/`undefined` can no longer be assigned to any type |
| `noUncheckedIndexedAccess` | `true` | Array index access returns `T \| undefined`, forcing you to handle out-of-bounds cases |
| `target` | `ES2022` or higher | Determines how much syntax gets downleveled |
| `moduleResolution` | `bundler` (frontend) | Matches the resolution rules of Vite/webpack |
| `skipLibCheck` | `true` | Skips type checking of `node_modules`, noticeably speeding up builds |

The most common error once `strict` is on is "object is possibly null."

I usually start from errors like these and make each boundary explicit, one by one.

## Common Patterns in the Type System

### Interface or Type Alias

```typescript
interface Person {
  firstName: string
  lastName: string
}

type Point = { x: number; y: number }
```

In most cases the two are interchangeable.

`interface` supports declaration merging (same-name declarations accumulate automatically), which suits describing extensible object shapes.

`type` can express forms that `interface` cannot, such as union types and conditional types.

### Union Types and Intersection Types

```typescript
type Status = 'idle' | 'loading' | 'success' | 'error'  // 字面量联合，比 enum 更轻
type WithId = { id: string }
type User = WithId & { name: string }                   // 交叉类型 = 同时满足
```

String literal unions are a better fit for frontends than `enum`: smaller output, and you can compare strings directly.

### How to Constrain Generics

```typescript
function first<T>(list: T[]): T | undefined {
  return list[0]
}

function pick<T extends object, K extends keyof T>(obj: T, key: K): T[K] {
  return obj[key]
}
```

Here `extends` means a constraint (the minimum shape T must satisfy), not inheritance.

### Let the Compiler Narrow Types for You

TypeScript narrows types automatically based on control flow:

```typescript
function format(v: string | number | Date): string {
  if (typeof v === 'string') return v            // string
  if (typeof v === 'number') return String(v)    // number
  return v.toISOString()                          // Date
}
```

For a custom type guard, the return type must be written as `v is Person` for the compiler to take it at face value:

```typescript
function isPerson(v: unknown): v is Person {
  return typeof v === 'object' && v !== null && 'firstName' in v
}
```

### `unknown` or `any`—Which to Pick

- `any`: gives up checking, and infects every downstream variable
- `unknown`: means "not known yet"; you must narrow it before using it

External input (`JSON.parse`, event callbacks, `fetch` return values) should be declared as `unknown` and then validated.

---

## ES6+ Syntax Essentials

### `let`/`const` and the Temporal Dead Zone

```javascript
let x = 10
const y = 20
x = 15 // 允许
// y = 25 // TypeError: Assignment to constant variable
```

`const` only guarantees the binding doesn't change; the object's internals can still be mutated.

Also, variables declared with `let`/`const` throw a `ReferenceError` if accessed before their declaration.

That's the temporal dead zone; `var` at the same position gives you `undefined`.

### Where Does `this` Come From in Arrow Functions?

```javascript
const add = (a, b) => a + b
```

Arrow functions have no `this` of their own; they take the outer `this` from where they're defined.

- Want the outer `this` inside a callback → use an arrow function
- Need a dynamic `this` (object methods, methods in Vue's Options API) → use `function`

Arrow functions also can't be called with `new`, and they have no `arguments`.

### Template Strings and Parameter Destructuring

```javascript
const name = 'John'
console.log(`Hello, ${name}!`)

let [a, b] = [1, 2]
let { name: userName, age = 18 } = { name: 'John' }  // 可重命名、可设默认值
```

Destructuring is commonly used for function parameters; combined with default values it saves a pile of null checks:

```javascript
function connect({ host = '127.0.0.1', port = 6379 } = {}) { /* ... */ }
```

### Spread and Rest Parameters

```javascript
let arr2 = [1, ...[2, 3], 4]                 // [1, 2, 3, 4]
let { id, ...rest } = { id: 1, a: 2, b: 3 }  // rest = { a: 2, b: 3 }
```

Object spread is a shallow copy; nested objects remain the same reference.

### class and Prototypal Inheritance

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

`class` is syntactic sugar over prototypal inheritance, but there are behavioral differences.

Classes are in strict mode internally by default, methods are non-enumerable, and they must be called with `new`.

### Don't Write async/await Serially

```javascript
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function run() {
  await sleep(1000)
  console.log('done')
}
```

An `async` function always returns a Promise; `await` only pauses the current function, it doesn't block the thread.

Use `Promise.all` for concurrent work, and don't write it as serial `await`s—that's the most common performance mistake.

### How to Use ESM Modules

```javascript
// math.js
export function add(x, y) {
  return x + y
}

// main.js
import { add } from './math.js'
```

ESM is resolved statically, so `import` must be at the top level; bundlers rely on this for tree-shaking.

When mixing with CommonJS, note that `__dirname` and `require` don't exist in ESM.

---

## Common Pitfalls

1. `any` contagion: once an `any` variable is involved in an operation, the result is also `any`, and type checking collapses all the way down. Prefer `unknown` plus validation.
2. Overusing `as` assertions: `as` performs no runtime check, so a wrong assertion still compiles and only blows up at runtime. Rely on narrowing rather than assertions.
3. The output of `enum`: a regular `enum` generates a runtime object (extra size + unexpected behavior); string literal unions replace it in the vast majority of cases.
4. Optional properties vs `undefined`: `{ a?: string }` and `{ a: string | undefined }` have different semantics under `exactOptionalPropertyTypes`—the former means "this key may be absent."
5. Using `for...in` on arrays: it walks keys on the prototype chain, so always use `for...of` or `forEach` for arrays.

## Related Reading

- [Getting Started with Full-Stack Next.js Apps](/en/frontend/nextjs): how these syntax features are used in a framework
- [Getting Started with Caddy: Automatic HTTPS and Reverse Proxy](/en/devops/caddy): hosting and caching static output

## References

- [TypeScript Handbook: Everyday Types](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html)
- [Full tsconfig options reference](https://www.typescriptlang.org/tsconfig)
- [ECMAScript 2015 Specification](https://262.ecma-international.org/6.0/)