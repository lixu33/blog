---
isTimeLine: true
sticky: 1
title: "Next.js 16: Routing, Caching, and Boundaries"
description: Copying getServerSideProps from old tutorials into app/ errors immediately; file routing, nested layouts, Promise-based params, one-line Tailwind v4 import, Next 15 no caching by default, the division between Server Actions and route.ts, and the boundary between error and metadata.
date: 2024-05-13
updated: 2026-12-31
author: 烟霞不系舟
lang: zh-CN
categories:
- Front-end technology
- Frontend
tags:
- Next.js
- React
- Frontend
- Full Stack
head:
- - meta
  - name: keywords
    content: Next.js,App Router,Server Component,Route Handler,Tailwind CSS v4,Data Fetching,Cache
- - meta
  - property: og:type
    content: article
- - meta
  - property: og:title
    content: Next.js - Building a Full-Stack App from Scratch
- - meta
  - property: og:description
    content: "Build a Dashboard with App Router: directory conventions, nested layouts, Tailwind v4, Server Component data fetching, Route Handlers, and three types of boundary files."
translatedFrom: d088c4359c1f9cf3
---
# Next.js 16: Routing, Caching, and Boundaries

Copying `getServerSideProps` from old tutorials directly into `app/` will immediately throw an error; APIs in `pages/api` also won't be loaded in an App Router project. These are the first two things you'll hit when switching from Pages Router, because they belong to two incompatible sets of file conventions.

## Copying old tutorials into app/ causes errors

`app/` uses `page.tsx` to define pages and `layout.tsx` to define nestable layouts; components write `async` directly with `fetch` to get data, and APIs go in `route.ts` exporting `GET`, `POST`. The Pages Router equivalents are `index.tsx` or `[id].tsx`, the single global `_app.tsx`, `getStaticProps` and `getServerSideProps`, and default handlers exported from `api/*.js`. The two routers can coexist, but having the same path under both `app/` and `pages/` causes a conflict, so for new projects only create `app/`, and delete `pages/` after migration is complete.

## Node 20.9: Scaffolding and directory conventions

Next.js 16 requires Node 20.9 or higher; run `node -v` to confirm the version, then pull the scaffold:

```bash
node -v
npx create-next-app@latest nextjs-dashboard --use-npm \
  --example "https://github.com/vercel/next-learn/tree/main/dashboard/starter-example"
```

Line breaks in the command need a backslash; a direct line break will be split by the shell into two commands. `create-next-app` asks in sequence whether to use TypeScript, Tailwind, a `src/` directory, and whether to enable App Router and Turbopack; this starter already has TypeScript and App Router preset, so choose the defaults during interaction.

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

`app/` holds route segments and components, `lib/` holds data queries and utility functions, and `ui/` holds presentational components; `lib/` and `ui/` do not add routes. `public/` holds static assets referenced by root path, `/hero.png` corresponds to `public/hero.png`; `scripts/` contains data initialization scripts, run via the `seed` command in `package.json`. `next.config.ts` is the config file; since Next.js 15 the scaffold generates the TS version by default, and `next.config.js` remains compatible.

Only `page.tsx` and `route.ts` generate accessible routes; components, utility functions, and `layout.tsx` are not exposed as URLs even if placed in `app/`.

## Folders as routes: layouts don't remount

Folder names are the path segments in the URL; `app/dashboard/invoices/page.tsx` maps to `/dashboard/invoices`. The `layout.tsx` in the same segment wraps it and all child routes below; during navigation the layout stays mounted and is not re-rendered, so state and scroll position are preserved:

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

The root layout `app/layout.tsx` must contain `<html>` and `<body>`, and there can only be one; layouts are nested, with child layouts rendered at the parent layout's `children` position. Directories in parentheses such as `(overview)` are route groups; they don't affect the URL and are only used to share layouts.

### Dynamic segments: params must be awaited

`app/dashboard/invoices/[id]/page.tsx` matches `/dashboard/invoices/123`. Since Next.js 15, `params` and `searchParams` are Promises and must be `await`ed; destructuring directly gives you a Promise, so you can't get the value:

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

Use `[...slug]` to capture all subsequent segments; use `[[...slug]]` for an optional segment.

## Tailwind v4: the three directives no longer work

The scaffold now installs Tailwind v4; it no longer has the three `@tailwind base/components/utilities` directives and by default does not generate `tailwind.config.js`, instead using a single import in CSS:

```css
/* app/ui/global.css */
@import "tailwindcss";

@theme {
  --color-primary: oklch(58% 0.2 255);
}
```

Hook up `@tailwindcss/postcss` in `postcss.config.mjs`; that's all the integration needed. If you keep the v3 `@tailwind` directives and `content` config, styles won't be generated under v4. Import global styles in the root layout:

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

Then compose class names directly in components, e.g. `<h1 className="text-blue-500">`; for conditional class names use `clsx` or template strings, not manual string concatenation.

## Fonts and images: self-hosting and remote domains

`next/font` downloads font files at build time and self-hosts them, removing requests to external domains, and also automatically generates `size-adjust` to reduce layout shift:

```tsx
// app/ui/fonts.ts
import { Inter, Lusitana } from 'next/font/google';

export const inter = Inter({ subsets: ['latin'] });
export const lusitana = Lusitana({ weight: ['400', '700'], subsets: ['latin'] });
```

Use `inter` in the root layout; attach the font class name directly to `body`, and child components will inherit it:

```tsx
import { inter } from '@/app/ui/fonts';

<body className={`${inter.className} antialiased`}>{children}</body>
```

Chinese fonts are usually too large; `next/font/google` downloads slowly and subsets are incomplete, so for Chinese projects a more practical approach is to use `next/font/local` pointing to a `woff2` file under `public/fonts`. `next/image` provides size optimization, lazy loading, and format conversion:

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

`Image` must be given `width`/`height`, or use `fill` with a positioned parent element, otherwise it reports missing dimensions; remote images require their domains to be declared in `images.remotePatterns` in `next.config.ts`; undeclared domains throw an error directly rather than silently degrading.

## Prefetching on navigation, chunked loading for slow data

`<Link>` prefetches the target route's code and RSC payload when in the viewport; navigation does not require a full page refresh:

```tsx
import Link from 'next/link';

{links.map((link) => (
  <Link key={link.name} href={link.href}>{link.name}</Link>
))}
```

To highlight the current item, compare with `usePathname()` in a client component; `Link` itself does not provide active-state styles.

### Chunked loading: Suspense boundaries

Slow data should not block the whole page; use `loading.tsx` for a skeleton on the initial load of an entire route segment, and `<Suspense fallback>` for a local skeleton for an async component within the page:

```tsx
import { Suspense } from 'react';

<div className="grid gap-6 md:grid-cols-4">
  <Suspense fallback={<RevenueChartSkeleton />}>
    <RevenueChart />
  </Suspense>
  <LatestInvoices latestInvoices={latestInvoices} />
</div>
```

Components inside a `<Suspense>` boundary stream independently, while the rest renders as soon as it arrives; `loading.tsx` is essentially wrapping the whole segment in Suspense, and the two can be used together.

## Search and pagination: state in the URL

Keep search and pagination state in the URL and read it with `searchParams`; results are rendered on the server and links can be shared directly:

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

The input uses `useSearchParams()` and `useRouter().replace()` to update the URL, with a 300ms debounce to avoid sending a request on every keystroke; pagination links merge `page` into the query object before passing it to `href`, and all other query parameters must be carried over unchanged. Reuse the data query function so pagination and search go through the same path, and query the total count separately with `COUNT`. The `key` in `<Suspense key={query + currentPage}>` must change with the query conditions; otherwise, state from the old component will be reused when switching.

## Server-side data fetching: fetch is not cached by default

Server Components can be written directly as `async` and run on the server; neither `fetch` calls nor database queries end up in the client bundle:

```tsx
export default async function Page() {
  const invoices = await sql`SELECT * FROM invoices LIMIT 10`;
  return <Table invoices={invoices} />;
}
```

### Caching semantics: Next 15 defaults to no-store

Starting with Next.js 15, `fetch` is not cached by default, equivalent to `cache: 'no-store'`, whereas v14 and earlier cached aggressively by default; this is the biggest behavior change after upgrading. To fetch fresh data on every request, use `fetch(url)` or explicitly set `cache: 'no-store'`; for periodic revalidation, use `fetch(url, { next: { revalidate: 60 } })`; to fetch only once at build time, set `export const dynamic = 'force-static'`.

After a write, to invalidate related pages, call `revalidatePath('/dashboard/invoices')` or `revalidateTag('invoices')`; the former invalidates by path, while the latter invalidates in bulk by tag. Before using tags, attach `next: { tags: ['invoices'] }` to `fetch`.

### Migration from older methods: replace props with fetch

`getStaticProps` corresponds to `fetch` inside the component plus `revalidate`, and `getServerSideProps` corresponds to `fetch` inside the component. You can also use `cookies()` or `headers()` to automatically switch to dynamic rendering; `getStaticPaths` corresponds to `generateStaticParams()`. Prefer moving client-side `useEffect` data fetching to the server; use `useSWR` or `useQuery` only when interaction is needed. `cookies()` and `headers()` are also asynchronous starting in Next.js 15 and require `await`; calling them opts the route out of static rendering, which is a common unexpected cause of an entire page becoming dynamic.

### Form writes: Server Actions

For create/update/delete, use Server Actions: a function marked with `'use server'` can be passed directly as a `<form action={...}>` handler. It runs on the server and triggers `revalidatePath` after completion, replacing the boilerplate of “create an API route + client `fetch`”. It only works for same-origin form submissions; external callers still need a Route Handler.

## API route.ts: named exports

APIs live at `app/api/<path>/route.ts`; export functions named after the HTTP method:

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

There are several differences from `pages/api`: the file must be named `route.ts`, and you export named functions rather than a default handler; the only argument is `request`, and the response is returned as the return value instead of using `res.status().json()`. Routes are not cached by default; to cache a `GET`, add `export const dynamic = 'force-static'`. Route segments can be nested at multiple levels; in `app/api/invoices/[id]/route.ts`, you need to `await params` to get the id.

## error.tsx cannot catch errors in a sibling layout

`error.tsx` handles the current segment and its children and must include `'use client'`; `global-error.tsx` handles errors in the root layout itself and must include its own `<html>` and `<body>`. `not-found.tsx` is triggered by `notFound()` or by an unmatched path:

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

`error.tsx` can only catch errors thrown while rendering its child segments; errors in a sibling `layout.tsx` must be handled by the parent level or `global-error.tsx`. `digest` is a hash of the server-side error; production does not send stack traces to the client, so when debugging, match the `digest` against server logs first. When data does not exist, call `notFound()` to actively trigger a 404, which is clearer than returning an empty list.

## metadata vs. generateMetadata: choose one

Static metadata is exported as a `metadata` object; `keywords` is an array of strings, not a comma-separated string:

```tsx
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Invoices | Acme Dashboard',
  description: '管理发票与收款状态。',
  keywords: ['acme', 'dashboard', 'invoices'],
};
```

When metadata needs to be generated dynamically from data, use `generateMetadata`; like the page, it can be `async`:

```tsx
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const invoice = await getInvoice(id);
  return { title: `${invoice.name} | Invoices` };
}
```

`metadata` and `generateMetadata` can only be used one at a time in the same file; if a child segment does not declare them, it inherits fields from the parent segment. `title` can be written as `{ template: '%s | Acme', default: 'Acme' }` to add a consistent suffix.

## Related reading

- [TS: Type Boundaries and ES6 Pitfalls](/en/frontend/typeScript): type system and compiler options
- [Caddy Goes Live: Certificates, Reverse Proxy, and Troubleshooting](/en/devops/caddy): reverse proxy and HTTPS in production
- [Docker in Production: Images, Data, and Troubleshooting](/en/devops/docker): images and deployment of frontend artifacts

## References

- [Next.js official docs: App Router](https://nextjs.org/docs/app)
- [Next.js data fetching and caching](https://nextjs.org/docs/app/getting-started/fetching-data)
- [Next.js Route Handlers](https://nextjs.org/docs/app/api-reference/file-conventions/route)
- [Tailwind CSS v4 upgrade guide](https://tailwindcss.com/docs/upgrade-guide)