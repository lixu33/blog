import { defineConfig, type DefaultTheme } from 'vitepress'
import { pagefindPlugin } from 'vitepress-plugin-pagefind'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// 构建期用来判断「另一种语言的同名页面是否存在」，用于输出 hreflang
const DOCS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const toPublicUrl = (rel) => {
  const p = rel.replace(/\.md$/, '').replace(/(^|\/)index$/, '$1')
  return p === '' ? siteUrl : `${siteUrl}/${p}`
}

// 导入主题的配置
import { blogTheme } from './blog-theme'
// 文章版式的 markdown-it 规则（图片包 figure + 图注、尾注标题不加编号）
import { markdownArticle } from './markdown-article'
// Vitepress 默认配置
// 详见文档：https://vitepress.dev/reference/site-config
const base = '/'
// 站点权威域名（canonical 与结构化数据共用）
const siteUrl = 'https://blog.lixu.dev'
const siteTitle = '总要写点什么'
const siteDesc = '烟霞不系舟的个人博客 — AI、前后端、DevOps、安全领域的实战经验与技术笔记'
const authorName = '烟霞不系舟'

// 英文站文案：VitePress 的 locales.<key> 会覆盖顶层同名配置（title/description/themeConfig）。
// 标题与英文首页 frontmatter 里的 blog.name 保持一致。
const siteTitleEN = 'Write Something Today'
const siteDescEN = 'Personal blog — practical notes on AI, web & backend development, DevOps and security'

// 顶部导航，中英各一份。英文站目前只有首页，所以不放中文专属的时间线页。
const navZH: DefaultTheme.NavItem[] = [
  { text: '首页', link: '/' },
  { text: '时间线', link: '/timeline' },
  {
    text: '系列',
    items: [
      { text: 'AI 工具拆解', link: '/ai/' },
      { text: '后端手记', link: '/backend/' },
      { text: '运维手册', link: '/devops/' },
      { text: '前端笔记', link: '/frontend/' },
      { text: '安全笔记', link: '/security/' }
    ]
  },
  {
    text: '个人链接',
    items: [
      { text: 'Lobe-Chat', link: 'https://lobe.lixu.dev' },
      { text: 'IT工具', link: 'https://tools.lixu.dev' },
      { text: 'Alist', link: 'https://alist.lixu.dev' },
      { text: 'AI睡前故事', link: 'https://ai-story.lixu.dev' }
    ]
  }
]

const navEN: DefaultTheme.NavItem[] = [
  { text: 'Home', link: '/en/' },
  { text: 'Timeline', link: '/en/timeline' },
  {
    text: 'Series',
    items: [
      { text: 'AI Tools', link: '/en/ai/' },
      { text: 'Backend Notes', link: '/en/backend/' },
      { text: 'DevOps Notes', link: '/en/devops/' },
      { text: 'Frontend Notes', link: '/en/frontend/' },
      { text: 'Security Notes', link: '/en/security/' }
    ]
  },
  {
    text: 'Links',
    items: [
      { text: 'Lobe-Chat', link: 'https://lobe.lixu.dev' },
      { text: 'IT Tools', link: 'https://tools.lixu.dev' },
      { text: 'Alist', link: 'https://alist.lixu.dev' },
      { text: 'AI Bedtime Story', link: 'https://ai-story.lixu.dev' }
    ]
  }
]

export default defineConfig({
  // 继承博客主题(@sugarat/theme)
  extends: blogTheme,
  sitemap: {
    hostname: 'https://blog.lixu.dev',
    // sitemap 收录范围：首页 + 中文时间线 + 纯文章页（共 19 条）。
    // 首页**必须**收录——它既是权威入口，也是 Google 发现全站内链的主路径；此前被这条过滤
    // 误排除，直接导致首页在 GSC 里长期是「Google 无法识别此网址」。
    // 时间线收录是因为它链着全部文章，是站内最好的爬取枢纽。
    // 排除：分类目录页（/ai/ 等薄列表页）与英文时间线（空页）。
    transformItems: (items) =>
      items
        .filter((item) => {
          let url = item.url
          // VitePress 生成 item.url：首页为空串、目录页为 "ai/"、文章页为 "ai/xxx"，统一规范化
          if (url.startsWith('http')) url = new URL(url).pathname
          const path = url.replace(/^\/+|\/+$/g, '')
          // 首页（'' 与 'en'）：权威入口，也是 Google 发现全站内链的主路径
          if (path === '' || path === 'en') return true
          // 中文时间线：链着全部 17 篇文章，是最好的爬取枢纽，值得收录
          if (path === 'timeline') return true
          // 英文时间线：英文文章已由 i18n 流水线补齐，同样是英文站的爬取枢纽
          if (path === 'en/timeline') return true
          if (url.endsWith('/')) return false // 分类目录页（index.md → "ai/"）：薄列表页，Google 通常不收
          return true
        })
        // 给中英互有的页面补 xhtml:link，告诉搜索引擎两个 URL 是同一内容的不同语言
        .map((item) => {
          let url = item.url
          if (url.startsWith('http')) url = new URL(url).pathname
          const p = url.replace(/^\/+|\/+$/g, '')
          const isENp = p === 'en' || p.startsWith('en/')
          const zhPath = isENp ? p.replace(/^en\/?/, '') : p
          const enPath = isENp ? p : p ? `en/${p}` : 'en'
          const zhRel = zhPath ? `${zhPath}.md` : 'index.md'
          const enRel = enPath ? `${enPath}.md` : 'en/index.md'
          const links = []
          if (fs.existsSync(path.join(DOCS_DIR, zhRel))) links.push({ lang: 'zh-CN', url: toPublicUrl(zhRel) })
          if (fs.existsSync(path.join(DOCS_DIR, enRel))) links.push({ lang: 'en', url: toPublicUrl(enRel) })
          return links.length > 1 ? { ...item, links } : item
        }),
  },
  markdown: {
    // 默认 github-light 的蓝/紫 token 与米纸+陶土主题不符，换低饱和的 vitesse-light
    theme: 'vitesse-light',
    config(md) {
      md.use(markdownArticle)
    }
  },
  appearance: false,
  cleanUrls: true,
  // 带尾斜杠的入口会让主题的路由匹配失效（文章元数据取不到，日期渲染成 NaN），
  // 交给 Vercel 308 重定向到规范地址，避免非规范 URL 被索引
  trailingSlash: false,
  base,
  lang: 'zh-CN',
  title: siteTitle,
  description: siteDesc,
  lastUpdated: true,
  locales: {
    root: {
      label: '简体中文',
      lang: 'zh-CN'
    },
    en: {
      label: 'English',
      lang: 'en',
      link: '/en/',
      // 英文站专属：站点名、描述、顶部导航与默认文案
      title: siteTitleEN,
      description: siteDescEN,
      themeConfig: {
        nav: navEN,
        outline: { level: [2, 3], label: 'On this page' },
        returnToTopLabel: 'Return to top',
        sidebarMenuLabel: 'Related articles',
        lastUpdatedText: 'Last updated'
      }
    }
  },
  // 详见：https://vitepress.dev/zh/reference/site-config#head
  head: [
    ['link', { rel: 'icon', href: `${base}favicon.ico` }],
    ['meta', { name: "baidu-site-verification", content: "codeva-4Bhgo9DJEi" }],
    // 默认 og 标签（文章页会被下方 transformHead 覆盖为动态值）
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:image', content: `${siteUrl}/og/default.png` }],
    ['meta', { name: 'twitter:card', content: 'summary' }],
    ['meta', { name: 'twitter:title', content: siteTitle }],
    ['meta', { name: 'twitter:description', content: siteDesc }],
    ['meta', { name: 'twitter:image', content: `${siteUrl}/og/default.png` }],
    // 统计：Google Analytics 4（度量 ID G-231Y53GHPL），走**同域第一方反代**以在大陆可用。
    // 背景：www.googletagmanager.com / www.google-analytics.com 在大陆被墙；Vercel 的边缘节点在墙外，
    // 所以由 vercel.json 的 rewrites 把 /ga/js 与 /ga/g/collect 反代到 Google —— 页面只请求 blog.lixu.dev，
    // 全程不碰 Google 域名（顺带也绕开广告拦截器对 Google 域名的拦截）。
    // transport_url 决定上报端点（transport_url + /g/collect）；first_party_collection 让后续事件也走该端点。
    // 注意：blog.lixu.dev 用的是国内优选 CNAME（vercel-cname.xingpingcn.top），所以这条路径国内可达。
    // 变更历史：2026-10-08 曾短暂移除 GA；同日改为反代方案后重新启用，并去掉 Cloudflare Web Analytics beacon。
    // 加载时机：极早跳出的人少记一次，但换来 load 前不被这条 177KB 抢带宽（4G 下 load 约 -1s）。
    [
      'script',
      {},
      `(function () {
      window.dataLayer = window.dataLayer || [];
      function gtag(){dataLayer.push(arguments);}
      window.gtag = gtag;
      gtag('js', new Date());
      gtag('config', 'G-231Y53GHPL', {
        transport_url: 'https://blog.lixu.dev/ga',
        first_party_collection: true
      });
      function inject() {
        var s = document.createElement('script');
        s.async = true;
        s.src = '${base}ga/js?id=G-231Y53GHPL';
        document.head.appendChild(s);
      }
      function idle() {
        if ('requestIdleCallback' in window) requestIdleCallback(inject, { timeout: 3000 });
        else setTimeout(inject, 1200);
      }
      if (document.readyState === 'complete') idle();
      else window.addEventListener('load', function () { setTimeout(idle, 500); }, { once: true });
    })();`
    ]
  ],
  themeConfig: {
    // 404 页：VitePress 只生成一个，这里的文案给中文站用；
    // 英文站由 theme/index.ts 的 patchNotFound() 按 /en 前缀覆盖
    notFound: {
      code: '404',
      title: '页面未找到',
      quote: '但是如果你没有改变方向，一直向前走，你可能会到达你本来就想去的地方。',
      linkLabel: '返回首页',
      linkText: '带我回首页'
    },
    // 展示 2,3 级标题在目录中
    outline: {
      level: [2, 3],
      label: '目录'
    },
    // 默认文案修改
    returnToTopLabel: '回到顶部',
    sidebarMenuLabel: '相关文章',
    lastUpdatedText: '上次更新于',
    // C2：站名放宋体字标，logo 换成手绘小浪花 mark
    siteTitle: '烟霞不系舟',
    logo: '/mark.svg',
    nav: navZH,
    socialLinks: [
      { icon: 'github', link: 'https://github.com/lixu33/blog' }
    ]
  },
  vite: {
    plugins: [pagefindPlugin()],
    css: {
      preprocessorOptions: {
        // sass 1.107 会对 Vite 默认走的 legacy JS API 抛弃用警告（Dart Sass 2.0 将移除）。
        // 项目只有一个 style.scss，切到 modern API 编译结果一致，警告随之消失。
        scss: { api: 'modern' },
      },
    },
  },
  // 每页动态注入 canonical / JSON-LD 结构化数据 / 文章级 og 标签
  // 参考：https://vitepress.dev/reference/site-config#transformhead
  transformHead({ pageData, title, description }) {
    const head = []
    const isArticle = !!pageData.frontmatter?.date
    const rawPath = pageData.relativePath || ''
    // /en/ 下的页面用英文站点名与描述，避免英文页的 og / 结构化数据里出现中文站名
    const isEN = rawPath.startsWith('en/')
    const pageSiteTitle = isEN ? siteTitleEN : siteTitle
    const pageSiteDesc = isEN ? siteDescEN : siteDesc
    // 转成线上规范路径：xxx.md → /xxx；index.md → /
    const cleanPath = rawPath
      .replace(/\.md$/, '')
      .replace(/(^|\/)index$/, '$1')
    const url = cleanPath === '' ? siteUrl : `${siteUrl}/${cleanPath}`

    // 1. canonical：声明当前页权威地址（cleanUrls 下避免重复内容）
    head.push(['link', { rel: 'canonical', href: url }])

    // 1.5 hreflang：告诉搜索引擎中英两版是同一篇文章的两种语言
    const zhRel = isEN ? rawPath.slice(3) : rawPath
    const enRel = isEN ? rawPath : `en/${rawPath}`
    const zhExists = fs.existsSync(path.join(DOCS_DIR, zhRel))
    const enExists = fs.existsSync(path.join(DOCS_DIR, enRel))
    if (zhExists) head.push(['link', { rel: 'alternate', hreflang: 'zh-CN', href: toPublicUrl(zhRel) }])
    if (enExists) head.push(['link', { rel: 'alternate', hreflang: 'en', href: toPublicUrl(enRel) }])
    // x-default 指向中文原版（没有中文版时才退到英文）
    if (zhExists) head.push(['link', { rel: 'alternate', hreflang: 'x-default', href: toPublicUrl(zhRel) }])
    else if (enExists) head.push(['link', { rel: 'alternate', hreflang: 'x-default', href: toPublicUrl(enRel) }])

    // og:locale / og:locale:alternate
    head.push(['meta', { property: 'og:locale', content: isEN ? 'en_US' : 'zh_CN' }])
    if (isEN ? zhExists : enExists) {
      head.push(['meta', { property: 'og:locale:alternate', content: isEN ? 'zh_CN' : 'en_US' }])
    }

    // 2. 动态 og / twitter 标签（文章页用文章标题与描述，而非站点名）
    head.push(['meta', { property: 'og:title', content: title }])
    head.push(['meta', { property: 'og:description', content: description || pageSiteDesc }])
    head.push(['meta', { property: 'og:url', content: url }])
    head.push(['meta', { name: 'twitter:title', content: title }])
    head.push(['meta', { name: 'twitter:description', content: description || pageSiteDesc }])

    // 2.5 分享图：文章页用 scripts/gen-covers.mjs 生成的 1200×630 封面，
    //     其他页面退回站点 logo；twitter 卡片按有无封面切换
    const coverRel = `og/${rawPath.replace(/\.md$/, '').replace(/\//g, '-')}.png`
    const hasCover = isArticle && fs.existsSync(path.join(DOCS_DIR, 'public', coverRel))
    const ogImage = hasCover ? `${siteUrl}/${coverRel}` : `${siteUrl}/og/default.png`
    head.push(['meta', { property: 'og:image', content: ogImage }])
    head.push(['meta', { name: 'twitter:image', content: ogImage }])
    head.push(['meta', { name: 'twitter:card', content: hasCover ? 'summary_large_image' : 'summary' }])
    if (hasCover) {
      head.push(['meta', { property: 'og:image:width', content: '1200' }])
      head.push(['meta', { property: 'og:image:height', content: '630' }])
      head.push(['meta', { property: 'og:image:alt', content: title }])
    }

    // 3. JSON-LD 结构化数据（文章页 → BlogPosting；首页 → WebSite）
    if (isArticle) {
      const fm = pageData.frontmatter
      const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: title,
        description: description || pageSiteDesc,
        datePublished: fm.date || '',
        dateModified: fm.updated || fm.date || '',
        author: { '@type': 'Person', name: authorName },
        publisher: { '@type': 'Person', name: authorName },
        mainEntityOfPage: url,
        image: ogImage,
        keywords: Array.isArray(fm.tags) ? fm.tags.join(', ') : ''
      }
      head.push(['script', { type: 'application/ld+json' }, JSON.stringify(jsonLd)])
    } else {
      const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: pageSiteTitle,
        description: pageSiteDesc,
        url: siteUrl
      }
      head.push(['script', { type: 'application/ld+json' }, JSON.stringify(jsonLd)])
    }

    return head
  }
})
