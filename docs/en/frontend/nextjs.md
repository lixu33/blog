---
isTimeLine: true
sticky: 1
title: Getting Started with Next.js Full-Stack Apps
description: "Build a Dashboard with the App Router: directory conventions, nested layouts, Tailwind v4 integration, Server Component data fetching and caching, Route Handler write endpoints, and the three boundary files: error, not-found, and loading."
date: 2024-05-13
updated: 2026-12-30
author: 烟霞不系舟
lang: zh-CN
categories:
- Frontend Technology
- Frontend
tags:
- Next.js
- React
- Frontend
- Full-stack
head:
- - meta
  - name: keywords
    content: Next.js,App Router,Server Component,Route Handler,Tailwind CSS v4,Data Acquisition,Caching
- - meta
  - property: og:type
    content: article
- - meta
  - property: og:title
    content: Next.js - Build a Full-Stack App from Scratch
- - meta
  - property: og:description
    content: "Build a Dashboard with the App Router: directory conventions, nested layouts, Tailwind v4, Server Component data fetching, Route Handlers, and three types of boundary files."
translatedFrom: da417145a9a57489
---
# Getting Started with Next.js Full-Stack Apps

Copying `getServerSideProps` from old tutorials into the `app/` directory will immediately throw an error.

API routes in `pages/api` won't be loaded in an App Router project either.

These are the first two things you'll run into when switching from Pages Router.

## Understand the two routers first

Page files are `page.tsx`; in Pages Router, they're `index.tsx` or `[id].tsx`.

Layouts use `layout.tsx` and can be nested; Pages Router only has a single global `_app.tsx`.

Data fetching relies on `async` and `fetch` inside components.

The old approach is `getStaticProps` and `getServerSideProps`.

API endpoints are written in `route.ts` by exporting `GET` and `POST`.

The old approach is `api/*.js` exporting a default handler.

The two can coexist, but new projects should only create `app/`.

If the same path exists under both `app/` and `pages/`, they will conflict. Delete `pages/` after migration is complete.

## Check the Node version before initializing

Next.js 16 requires Node 20.9 or higher, so verify the version first.

```bash
node -v
npx create-next-app@latest nextjs-dashboard --use-npm \
  --example "https://github.com/vercel/next-learn/tree/main/dashboard/starter-example"
```

The command is a single line. Add a backslash when breaking it, or a direct line break will cause the shell to split it into two commands.

`create-next-app` asks whether to use TypeScript, Tailwind, and a `src/` directory.

It also asks whether to enable App Router and Turbopack.

This starter already includes TypeScript and App Router preconfigured, so choose the defaults during the prompts.

## Which files in the directory become routes

```
├── app
│   ├── dashboard
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── lib
│   ├── ui
│   └── layout.tsx
├── public
├── scripts
├── next.config.ts
└── postcss.config.mjs
```

`app/` holds route segments and components, `lib/` holds data queries and utility functions, and `ui/` holds presentational components.

`lib/` and `ui/` don't add routes.

`public/` holds static assets, referenced from the root path: `/hero.png` corresponds to `public/hero.png`.

`scripts/` contains data initialization scripts, executed via the `seed` command in `package.json`.

`next.config.ts` is the configuration file. Starting with Next.js 15, the scaffold generates the TS version by default.

`next.config.js` is still compatible.

Only `page.tsx` and `route.ts` generate accessible routes.

Components, utility functions, and `layout.tsx` placed in `app/` won't be exposed as URLs.

## How folders become routes

Folder names are the path segments in the URL.

`app/dashboard/invoices/page.tsx` maps to `/dashboard/invoices`.

`layout.tsx` wraps that segment and all child routes beneath it.

During navigation, layouts stay mounted and don't re-render, preserving state and scroll position.

```tsx
// app/dashboard/layout.tsx
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-screen flex-col md:flex-row">
      <div className="w-full flex-none md:w-64">
        <SideNav />
      </div>
      <div className="grow p-6 md:p-12">{children}</div>
    </div>
  );
}
```

The root layout `app/layout.tsx` must contain `<html>` and `<body>`, and there can only be one.

Layouts are nested, and child layouts render in the parent layout's `children` position.

Directories in parentheses, like `(overview)`, are route groups. They don't affect the URL and are only used to share layouts.

### Dynamic segments and params

`app/dashboard/invoices/[id]/page.tsx` matches `/dashboard/invoices/123`.

Starting with Next.js 15, `params` and `searchParams` are Promises and must be `await`ed.

Destructuring them directly gives you a Promise, not the value.

```tsx
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // ...
}
```

Use `[...slug]` to catch all remaining segments and `[[...slug]]` for optional segments.

## Tailwind is now just one import line

The scaffold now installs Tailwind v4.

It no longer has the three `@tailwind base/components/utilities` directives.

By default, it also doesn't generate `tailwind.config.js`; instead, it uses a one-line import in CSS.

```css
/* app/ui/global.css */
@import "tailwindcss";

@theme {
  --color-primary: oklch(58% 0.2 255);
}
```

Mount `@tailwindcss/postcss` in `postcss.config.mjs`, and that's the entire integration.

If you keep using the v3 style, with `@tailwind` directives and a `content` configuration, styles won't be generated under v4.

Import the global styles in the root layout.

```tsx
import '@/app/ui/global.css';

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
```

After that, combine classes directly in components, for example `<h1 className="text-blue-500">`.

For conditional class names, I use `clsx` or template string concatenation rather than manually adding strings.

## Let Next handle fonts and images

`next/font` downloads and self-hosts font files at build time, eliminating requests to external domains.

It also automatically generates `size-adjust` to reduce layout shift.

```tsx
// app/ui/fonts.ts
import { Inter, Lusitana } from 'next/font/google';

export const inter = Inter({ subsets: ['latin'] });
export const lusitana = Lusitana({ weight: ['400', '700'], subsets: ['latin'] });
```

Use `inter` in the root layout.

```tsx
import { inter } from '@/app/ui/fonts';

<body className={`${inter.className} antialiased`}>{children}</body>
```

Chinese fonts are usually too large, and `next/font/google` is slow to download and doesn't have complete subsets.

For Chinese projects, the more practical approach is to use `next/font/local`, pointing to `woff2` files under `public/fonts`.

`next/image` provides size optimization, lazy loading, and format conversion.

```tsx
import Image from 'next/image';

<Image
  src="/hero-desktop.png"
  width={1000}
  height={760}
  alt="Dashboard 桌面版截图"
  className="hidden md:block"
/>
```

You must provide `width`/`height`, or use `fill` with a positioned parent element; otherwise, it will report missing dimensions.

Remote images require declaring their domains in `images.remotePatterns` in `next.config.ts`.

Undeclared domains will throw an error directly rather than silently falling back.

## Navigation without full page refresh, and slow data that doesn't block the page

`<Link>` prefetches the target route's code and RSC payload when in the viewport, so navigation doesn't require a full page refresh.

```tsx
import Link from 'next/link';

{links.map((link) => (
  <Link key={link.name} href={link.href}>{link.name}</Link>
))}
```

To highlight the current item, compare with `usePathname()` in a client component.

`Link` itself doesn't provide active styles.

### Chunked loading

Slow data shouldn't block the entire page.

Use `loading.tsx` to show a skeleton for the initial load of an entire route segment.

If an async component within a page needs a local skeleton, use `<Suspense fallback>`.

```tsx
import { Suspense } from 'react';

<div className="grid gap-6 md:grid-cols-4">
  <Suspense fallback={<RevenueChartSkeleton />}>
    <RevenueChart />
  </Suspense>
  <LatestInvoices latestInvoices={latestInvoices} />
</div>
```

Components inside a `<Suspense>` boundary stream independently, while the rest renders as soon as it's ready.

`loading.tsx` is essentially wrapping the entire segment in Suspense, and the two can be used together.

## Put search and pagination state in the URL

Keep search and pagination state in the URL and read it with `searchParams`.

Results render on the server, and links can be shared directly.

```tsx
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ query?: string; page?: string }>;
}) {
  const { query = '', page = '1' } = await searchParams;
  const currentPage = Number(page);
  // 用 query 和 currentPage 查数据
}
```

The input uses `useSearchParams()` and `useRouter().replace()` to update the URL.

Add a 300ms debounce to avoid sending a request on every keystroke.

Pagination links merge `page` into the query object before passing it to `href`.

Other query parameters must be carried over as-is.

Reuse the data query function so pagination and search follow the same path.

Query the total count separately with `COUNT`.

The `key` in `<Suspense key={query + currentPage}>` must change with the query conditions.

Otherwise, the old component's state will be reused when switching.

## How data is fetched on the server

Write `async` directly in Server Components; they execute on the server.

Neither `fetch` nor database queries end up in the client bundle.

```tsx
export default async function Page() {
  const invoices = await sql`SELECT * FROM invoices LIMIT 10`;
  return <Table invoices={invoices} />;
}
```

### Caching semantics

Starting with Next.js 15, `fetch` is not cached by default, equivalent to `cache: 'no-store'`.

In v14 and earlier, aggressive caching was the default; this is the biggest behavioral change after upgrading.

To fetch fresh data on every request, use `fetch(url)` or explicitly set `cache: 'no-store'`.

For periodic revalidation, use `fetch(url, { next: { revalidate: 60 } })`.

To fetch once at build time, write `export const dynamic = 'force-static'`.

To invalidate related pages after a write, call `revalidatePath('/dashboard/invoices')`.

Or call `revalidateTag('invoices')`.

The former invalidates by path; the latter invalidates in bulk by tag.

Before invalidating by tag, attach `next: { tags: ['invoices'] }` to `fetch`.

### How this maps to the Pages Router

`getStaticProps` corresponds to `fetch` inside a component plus `revalidate`.

`getServerSideProps` corresponds to `fetch` inside a component.

You can also use `cookies()` or `headers()`, which automatically switch the route to dynamic rendering.

`getStaticPaths` corresponds to `generateStaticParams()`.

If a client `useEffect` fetches data, prefer moving the fetch to the server.

Use `useSWR` or `useQuery` only when interactivity is needed.

Starting with Next.js 15, `cookies()` and `headers()` are also async and must be `await`ed.

Calling them opts the route out of static rendering.

This is a common accidental cause of making an entire page dynamic.

### Forms and mutations

Use Server Actions for CRUD.

Functions marked with `'use server'` can be used directly as `<form action={...}>` handlers.

They run on the server and trigger `revalidatePath` when complete.

This replaces the boilerplate of "create an API route + client `fetch`".

It only works for same-origin form submissions; external callers still need a Route Handler.

## APIs as route.ts

Place endpoints at `app/api/<path>/route.ts`, exporting a function named after each HTTP method.

```ts
// app/api/login/route.ts
import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  const { username, password } = await request.json();

  if (username === 'admin' && password === 'secret') {
    return NextResponse.json({ success: true });
  }
  return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
}
```

There are several differences from `pages/api`.

The file must be named `route.ts`, and it exports named functions rather than a default handler.

The only parameter is `request`, and the response is returned via the return value.

There is no `res.status().json()`.

Responses are not cached by default; if a `GET` needs caching, add `export const dynamic = 'force-static'`.

Route segments can be nested at multiple levels.

In `app/api/invoices/[id]/route.ts`, you need to `await params` to get the id.

## Which file to use for errors and 404

`error.tsx` handles the current segment and its children and must include `'use client'`.

`global-error.tsx` handles errors in the root layout itself.

It needs its own `<html>` and `<body>`.

`not-found.tsx` is triggered by `notFound()` or an unmatched route.

```tsx
'use client';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main>
      <h2>出错了</h2>
      <button onClick={() => reset()}>重试</button>
    </main>
  );
}
```

`error.tsx` can only catch errors thrown while rendering its child segments.

If a sibling `layout.tsx` throws, rely on the parent level or `global-error.tsx`.

`digest` is a hash of the server-side error.

Production does not send stack traces to the client; when debugging, I first match `digest` against the server logs.

When data does not exist, use `notFound()` to explicitly go to 404; this is clearer than returning an empty list.

## Choosing between metadata and generateMetadata

For static metadata, export a `metadata` object.

`keywords` is an array of strings, not a comma-separated string.

```tsx
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Invoices | Acme Dashboard',
  description: '管理发票与收款状态。',
  keywords: ['acme', 'dashboard', 'invoices'],
};
```

Use `generateMetadata` when metadata needs to be generated dynamically from data.

Like a page, it can be `async`.

```tsx
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const invoice = await getInvoice(id);
  return { title: `${invoice.name} | Invoices` };
}
```

Only one of `metadata` and `generateMetadata` can be used in the same file.

Child segments inherit fields from the parent segment when they do not declare them.

`title` can be written as `{ template: '%s | Acme', default: 'Acme' }` to add a suffix consistently.

## Related reading

- [TypeScript and ES6 syntax essentials](/en/frontend/typeScript): type system and compiler options
- [Getting started with Caddy: automatic HTTPS and reverse proxy](/en/devops/caddy): reverse proxy and HTTPS for production
- [Docker from beginner to practice](/en/devops/docker): images and deployment of frontend artifacts

## References

- [Next.js official docs: App Router](https://nextjs.org/docs/app)
- [Next.js data fetching and caching](https://nextjs.org/docs/app/getting-started/fetching-data)
- [Next.js Route Handlers](https://nextjs.org/docs/app/api-reference/file-conventions/route)
- [Tailwind CSS v4 upgrade guide](https://tailwindcss.com/docs/upgrade-guide)