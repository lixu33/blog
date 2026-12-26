// 文章「系列」映射：把路由前缀（ai/backend/devops/frontend/security）翻译成
// C2 首页/文章页用的系列名与篇号。编号按该系列内发布日期升序（最早 = 01）。
import { computed } from 'vue'
import { useData } from 'vitepress'
import type { Theme } from '@sugarat/theme'

export interface SeriesDef {
  key: string
  zh: string
  en: string
}

export const SERIES: SeriesDef[] = [
  { key: 'ai', zh: 'AI 工具拆解', en: 'AI Tools' },
  { key: 'backend', zh: '后端手记', en: 'Backend Notes' },
  { key: 'devops', zh: '运维手册', en: 'DevOps Notes' },
  { key: 'frontend', zh: '前端笔记', en: 'Frontend Notes' },
  { key: 'security', zh: '安全笔记', en: 'Security Notes' }
]

/** 路由或 relativePath → 系列定义 */
export function seriesForPath(p: string): SeriesDef | undefined {
  const clean = (p || '')
    .replace(/^\/+/, '')
    .replace(/\.html$/, '')
    .replace(/\.md$/, '')
  const segs = clean.split('/')
  if (segs[0] === 'en') segs.shift()
  return SERIES.find((s) => s.key === segs[0])
}

export function seriesName(s: SeriesDef, isEN: boolean): string {
  return isEN ? s.en : s.zh
}

export function postDate(d: unknown): string {
  return String(d ?? '').slice(0, 10).replaceAll('/', '-')
}

type AnyPost = { route: string; meta: Record<string, any> }

/** 真实文章列表（有 date、未 hidden），按日期倒序 */
export function sortedPosts(docs: Theme.PageData[] | undefined): AnyPost[] {
  return ((docs ?? []) as unknown as AnyPost[])
    .filter((d) => d?.meta?.date && !d.meta.hidden)
    .sort((a, b) => +new Date(b.meta.date) - +new Date(a.meta.date))
}

/** route → { series, num } —— 篇号按系列内日期升序 */
export function seriesIndex(posts: AnyPost[], isEN: boolean): Map<string, { s: SeriesDef; num: string; name: string }> {
  const map = new Map<string, { s: SeriesDef; num: string; name: string }>()
  for (const s of SERIES) {
    const list = posts
      .filter((p) => seriesForPath(p.route)?.key === s.key)
      .sort((a, b) => +new Date(a.meta.date) - +new Date(b.meta.date))
    list.forEach((p, i) => {
      map.set(p.route, { s, num: String(i + 1).padStart(2, '0'), name: seriesName(s, isEN) })
    })
  }
  return map
}

/** 当前语言的文章数据（@sugarat/theme 的 useArticles 走内部 inject，客户端入口没导出；
 *  这里直接读 site themeConfig 里插件注入的 pagesData，逻辑与主题一致） */
export function useBlogArticles() {
  const { theme, localeIndex, site } = useData()
  return computed<AnyPost[]>(() => {
    const b: any = (theme.value as any)?.blog
    const localeKeys = Object.keys((site.value as any)?.locales || {})
    if (!localeKeys.length) return (b?.pagesData || []) as AnyPost[]
    return (b?.locales?.[localeIndex.value]?.pagesData || []) as AnyPost[]
  })
}
