// 文章版式的 markdown-it 规则（Phase 1 改版）
//
// 1) 独占一段的图片 → <figure class="md-figure"><img><figcaption>alt</figcaption></figure>
//    图注直接用图片 alt；没有 alt 就不出图注。只处理段落里只有一个 image 的情况。
// 2) 给 H2 打标：
//    - .h2-tail：尾注标题（「参考 / 相关阅读 / References」等），不参与自动编号和章节计数
//    - .h2-manual：整篇里有「一、」「1.」「I.」这类手写编号时，全篇都不自动编号
//    其余 H2 由 CSS counter 自动编号 01、02…

const PLAIN_HEADINGS = new Set([
  '参考',
  '参考资料',
  '相关阅读',
  'References',
  'Related reading',
  'Related Reading',
  'Further reading',
  'Further Reading'
])

export function markdownArticle(md: any) {
  md.core.ruler.after('inline', 'article-figure', (state: any) => {
    const tokens = state.tokens
    for (let i = 1; i < tokens.length - 1; i++) {
      const inline = tokens[i]
      if (inline.type !== 'inline' || !inline.children) continue
      const open = tokens[i - 1]
      const close = tokens[i + 1]
      if (open.type !== 'paragraph_open' || close.type !== 'paragraph_close') continue

      const meaningful = inline.children.filter(
        (t: any) => t.type !== 'softbreak' && t.type !== 'hardbreak'
      )
      if (meaningful.length !== 1 || meaningful[0].type !== 'image') continue

      const img = meaningful[0]
      open.tag = 'figure'
      close.tag = 'figure'
      open.attrSet('class', 'md-figure')
      img.attrSet('loading', 'lazy')
      img.attrSet('decoding', 'async')

      const alt = String(img.content ?? '').trim()
      if (alt) {
        inline.children.push({
          type: 'html_inline',
          content: `<figcaption>${state.md.utils.escapeHtml(alt)}</figcaption>`,
          level: img.level,
          children: null
        })
      }
    }
  })

  md.core.ruler.after('article-figure', 'article-heading-classes', (state: any) => {
    const tokens = state.tokens
    const h2s: { idx: number; text: string }[] = []
    for (let i = 0; i < tokens.length - 1; i++) {
      if (tokens[i].type !== 'heading_open' || tokens[i].tag !== 'h2') continue
      h2s.push({ idx: i, text: String(tokens[i + 1]?.content ?? '').trim() })
    }
    // 整篇有一个手写编号标题，就全篇都不自动编号：老文章用「一、二、」自己的体系
    const selfNumbered = /^([一二三四五六七八九十]+、|\d+[.、)]|[IVXLC]+[.)、]\s)/
    const manual = h2s.some((h) => selfNumbered.test(h.text))
    for (const { idx, text } of h2s) {
      const cls: string[] = []
      if (PLAIN_HEADINGS.has(text)) cls.push('h2-tail')
      else if (manual) cls.push('h2-manual')
      if (cls.length) tokens[idx].attrSet('class', cls.join(' '))
    }
  })
}
