import { defineLocaleConfig } from '@sugarat/theme/node'
import { buildOml2dSelf } from '../oml2d-self'

export const themeEN = defineLocaleConfig({
  author: 'Ray',
  // 列表/推荐卡片的相对时间（默认是中文“刚刚/分钟前”，这里换成英文）
  formatShowDate: {
    justNow: 'just now',
    secondsAgo: 's ago',
    minutesAgo: ' min ago',
    hoursAgo: 'h ago',
    daysAgo: 'd ago',
    weeksAgo: 'w ago'
  },
  buttonAfterArticle: {
    openTitle: 'Buy Me A ☕️',
    closeTitle: 'Bye Bye 👋🏻',
    content: '<img src="https://img.lixu.dev/rest/2024/05/t7g1meK.webp">',
    icon: 'wechatPay',
  },
  article: {
    // readingTimePosition: 'top',
    // readingTime: false,
    analyzeTitles: {
      topWordCount: '{{value}} word counts',
      topReadTime: '{{value}} min read time',
      inlineWordCount: '{{value}} word counts',
      inlineReadTime: '{{value}} min read time',
      wordCount: 'Total word count',
      readTime: 'Total read time',
      author: 'Author',
      publishDate: 'Published on',
      lastUpdated: 'Last updated on',
      tag: 'Tags',
    }
  },
  // 看板娘英文文案：按 locale 用这里的 oml2dSelf 浅覆盖根配置（浅合并，必须整键给全——
  // 结构由 oml2d-self.ts 的工厂生成，与中文同源，只有文案不同）
  // 键名与 blog-theme.ts 一致，主题不认这个键，由 theme/index.ts 自管实例
  oml2dSelf: buildOml2dSelf({
    welcome: [
      'Deep-sea signal connected~',
      "Blowing bubbles to say I'm here~",
      'Popping up for air — and to see you~',
      'Swim beautifully today~',
      'The current brought you here~',
      "Don't rush off — rest a while~"
    ],
    messages: [
      'Remember to drink water~',
      'Tired? Click me to take a break',
      'Hit "Rest" and I will step aside'
    ],
    playLabel: 'Play',
    restLabel: 'Rest'
  }),
})