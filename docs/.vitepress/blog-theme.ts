// 主题独有配置
import { getThemeConfig } from '@sugarat/theme/node'
import type { Theme } from '@sugarat/theme'
import { themeEN } from './locales/en'
import { buildOml2dSelf } from './oml2d-self'

const baseUrl = 'https://blog.lixu.dev'
const copyright = 'MIT License | 烟霞不系舟'
const RSS: Theme.RSSOptions = {
  title: '总要写点什么',
  // 插件默认的 RSS 图标是 448×512 实心方块，与 VitePress 的 GitHub 图标不是一套；
  // 换成同口径的 simple-icons 弧线 RSS 图标
  icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><title>RSS</title><path d="M19.199 24C19.199 13.467 10.533 4.8 0 4.8V0c13.165 0 24 10.835 24 24h-4.801zM3.291 17.415c1.814 0 3.293 1.479 3.293 3.295 0 1.813-1.485 3.29-3.301 3.29C1.47 24 0 22.526 0 20.71c0-1.816 1.475-3.294 3.291-3.295zM15.909 24h-4.665c0-6.169-5.075-11.245-11.244-11.245V8.09c8.727 0 15.909 7.184 15.909 15.91z"/></svg>',
  baseUrl,
  language: 'zh-CN',
  copyright: copyright,
  // feed 内嵌全文，21 条 ≈ 826KB；限最近 10 条
  // filter：排除首页与分类目录页（index.md → /ai/、/backend/ …），只留真正的文章
  limit: 10,
  filter: (post) => !/(^|\/)index\.md$/.test(post.filepath)
}


// 所有配置项，详见文档: https://theme.sugarat.top/
const blogTheme = getThemeConfig({
  locales: {
    en: themeEN
  },
  // 开启RSS支持
  RSS,
  // 页脚
  footer: {
    copyright: copyright
  },
  // 主题色修改
  themeColor: 'el-blue',
  // 文章默认作者
  author: '烟霞不系舟',
  // C2：文章页去掉左侧「相关文章」栏（右边留目录），版面回到 700 栏 + TOC
  recommend: false,
  // 评论（giscus）——放顶层，中文/英文站都生效
  // 注意：曾只配置在 locales/en.ts，导致中文文章页无评论
  comment: {
    type: 'giscus',
    options: {
      repo: 'lixu33/blog',
      repoId: 'R_kgDOL5oFuA',
      category: 'Announcements',
      categoryId: 'DIC_kwDOL5oFuM4CfhlD',
      inputPosition: 'top'
    },
    label: '评论',
    mobileMinify: false,
  },
  // 文章底部打赏按钮
  // 主题默认在**所有文档页**的 doc-after 插槽渲染（BlogApp.vue），所以时间线、分类目录页等
  // 非文章页要在各自 frontmatter 里写 `buttonAfterArticle: false` 关掉（见 blog.mjs#useButtonAfterConfig）
  // 英文文案在 locales/en.ts 覆盖
  buttonAfterArticle: {
    openTitle: '请我喝杯咖啡 ☕️',
    closeTitle: '下次一定 👋🏻',
    content: '<img src="/figures/tip-qr.png">',
    icon: 'wechatPay'
  },
  // 看板娘（l2d-widget）：鲸鱼娘 Live2D（Cubism 3），PC 与移动端均显示，移动端单独小尺寸
  // 模型为 CC BY-NC-SA 4.0（非商业 + 署名）：形象 上善无形（OC 溟月）/ 二次设计 ZipZipPipe / 模型 氵六青
  // 授权与来源全文见 /live2d/whale-girl-v1/NOTICE.txt、AUTHORS.txt、PROVENANCE.txt（随模型一起分发）
  //
  // 键名叫 oml2dSelf 而不是 oml2d：主题只认 oml2d，改名后它不再自动渲染看板娘，
  // 改由 theme/index.ts 自己持有实例（切语言不销毁重建，只就地换文案）。
  // 结构与 l2d API 的坑集中在 oml2d-self.ts 的工厂里，这里只给中文文案；
  // 英文在 locales/en.ts（按 locale 浅合并 blog 配置，en 侧必须整键给全——同用工厂保证）。
  oml2dSelf: buildOml2dSelf({
    welcome: [
      '深海信号已连接～',
      '冒个泡泡，表示我在线',
      '上来换口气，顺便看看你',
      '今天也要游得漂亮哦',
      '洋流把你带到这儿啦',
      '别急着走，先歇一会儿'
    ],
    messages: [
      '记得多喝水～',
      '累了就点我休息一下',
      '点「休息」我就退到一边啦'
    ],
    playLabel: '玩耍',
    restLabel: '休息'
  })
})

export { blogTheme }
