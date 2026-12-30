---
version: alpha
name: 烟霞手记
description: "一个中文技术博客的纸感编辑设计：米色纸底、墨色正文、陶土橙作唯一强调色，宋体做标题、无衬线做正文，长文阅读优先，动效克制。"

colors:
  primary: "#ad4f2f"
  primary-hover: "#9c4527"
  primary-active: "#8b3b20"
  primary-soft: "rgba(173, 79, 47, 0.1)"
  primary-tint: "#f4e8de"
  on-primary: "#f8f4ec"
  bg: "#f8f4ec"
  bg-alt: "#f3eee1"
  bg-soft: "#fcf9f2"
  nav-bg: "rgba(248, 244, 236, 0.88)"
  text-1: "#1c1a17"
  text-2: "#3e382d"
  text-3: "#6e675c"
  text-4: "#8a8274"
  divider: "#ddd4c2"
  border: "#d8cebd"
  divider-soft: "#e8dfcd"
  neutral-soft: "#ece4d3"
  lead-border: "#e5dcc8"

typography:
  hero:
    fontFamily: "Noto Serif SC, Songti SC, SimSun, STSong, Georgia, serif"
    fontSize: 78px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: 0.015em
  hero-mobile:
    fontFamily: "Noto Serif SC, Songti SC, SimSun, STSong, Georgia, serif"
    fontSize: 42px
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: 0.01em
  h1:
    fontFamily: "Noto Serif SC, Songti SC, SimSun, STSong, Georgia, serif"
    fontSize: 44px
    fontWeight: 700
    lineHeight: 1.32
    letterSpacing: 0px
  h1-mobile:
    fontFamily: "Noto Serif SC, Songti SC, SimSun, STSong, Georgia, serif"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 1.34
    letterSpacing: 0px
  h2:
    fontFamily: "Noto Serif SC, Songti SC, SimSun, STSong, Georgia, serif"
    fontSize: 31px
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: 0.01em
  h2-mobile:
    fontFamily: "Noto Serif SC, Songti SC, SimSun, STSong, Georgia, serif"
    fontSize: 25px
    fontWeight: 700
    lineHeight: 1.4
    letterSpacing: 0.01em
  h3:
    fontFamily: "Noto Serif SC, Songti SC, SimSun, STSong, Georgia, serif"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 1.4
    letterSpacing: -0.01em
  lead:
    fontFamily: "Noto Serif SC, Songti SC, SimSun, STSong, Georgia, serif"
    fontSize: 22px
    fontWeight: 400
    lineHeight: 1.8
    letterSpacing: 0px
  lead-mobile:
    fontFamily: "Noto Serif SC, Songti SC, SimSun, STSong, Georgia, serif"
    fontSize: 18px
    fontWeight: 400
    lineHeight: 1.8
    letterSpacing: 0px
  body:
    fontFamily: "PingFang SC, Hiragino Sans GB, Microsoft YaHei, Noto Sans SC, ui-sans-serif, system-ui, sans-serif"
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.85
    letterSpacing: 0px
  body-sm:
    fontFamily: "PingFang SC, Hiragino Sans GB, Microsoft YaHei, Noto Sans SC, ui-sans-serif, system-ui, sans-serif"
    fontSize: 14.5px
    fontWeight: 400
    lineHeight: 1.75
    letterSpacing: 0px
  meta:
    fontFamily: "PingFang SC, Hiragino Sans GB, Microsoft YaHei, Noto Sans SC, ui-sans-serif, system-ui, sans-serif"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: 0px
  label:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: 0.12em
  site-title:
    fontFamily: "Noto Serif SC, Songti SC, SimSun, STSong, Georgia, serif"
    fontSize: 21px
    fontWeight: 700
    lineHeight: 1.4
    letterSpacing: 0.04em
  nav-link:
    fontFamily: "PingFang SC, Hiragino Sans GB, Microsoft YaHei, Noto Sans SC, ui-sans-serif, system-ui, sans-serif"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: 0px
  code:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: 14.5px
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: 0px

rounded:
  sm: 10px
  md: 12px
  lg: 14px
  xl: 16px
  full: 9999px

spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  xxl: 48px
  section: 72px
  prose-width: 688px
  home-width: 1120px
  nav-height: 64px

motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: "cubic-bezier(0.22, 1, 0.36, 1)"
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: "cubic-bezier(0.22, 1, 0.36, 1)"
  press:
    duration: 120ms
    delay: 0ms
    timingFunction: "cubic-bezier(0.22, 1, 0.36, 1)"
  read-progress:
    duration: 100ms
    delay: 0ms
    timingFunction: "linear"

components:
  nav-bar:
    backgroundColor: "{colors.nav-bg}"
    textColor: "{colors.text-2}"
    typography: "{typography.nav-link}"
    height: 64px
  nav-link:
    textColor: "{colors.text-2}"
    typography: "{typography.nav-link}"
  nav-link-hover:
    textColor: "{colors.primary}"
  site-title:
    textColor: "{colors.text-1}"
    typography: "{typography.site-title}"
  post-row:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.text-1}"
    typography: "{typography.h3}"
    padding: 24px 0 22px
  post-row-lead:
    backgroundColor: "{colors.bg-alt}"
    textColor: "{colors.text-1}"
    typography: "{typography.h2}"
    rounded: "{rounded.xl}"
    padding: 22px 24px 24px
  quick-take:
    backgroundColor: "{colors.bg-soft}"
    textColor: "{colors.text-2}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: 15px 20px 16px
  step-tab:
    backgroundColor: "{colors.bg-soft}"
    textColor: "{colors.text-2}"
    typography: "{typography.meta}"
    rounded: "{rounded.full}"
    padding: 4px 10px 4px 4px
  step-tab-hover:
    backgroundColor: "{colors.neutral-soft}"
    textColor: "{colors.text-1}"
  step-tab-active:
    backgroundColor: "{colors.primary-tint}"
    textColor: "{colors.primary-hover}"
  step-tab-panel:
    backgroundColor: "{colors.bg-soft}"
    textColor: "{colors.text-1}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
  layer-card:
    backgroundColor: "{colors.bg-soft}"
    textColor: "{colors.text-2}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.sm}"
    padding: 10px 12px
  layer-card-active:
    backgroundColor: "{colors.primary-tint}"
    textColor: "{colors.primary-hover}"
  layer-detail:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.text-2}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: 14px 18px
  article-table:
    backgroundColor: "{colors.bg-soft}"
    textColor: "{colors.text-2}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.lg}"
  article-meta:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.text-3}"
    typography: "{typography.meta}"
  meta-tag:
    textColor: "{colors.primary}"
    typography: "{typography.meta}"
---

# 烟霞手记 · DESIGN.md

> 真正有质感的网页，不一定有多炫酷。但每一次点击、滑动、展开和关闭，都应该让人感觉舒服。

这份文件是给「改这个站点的人和 agent」看的说明书：上面 YAML 是精确的 token，下面是为什么这么选、什么不做。
站点实现见 `docs/.vitepress/theme/`；视觉 token 源在 `user-theme.css`，动效 token 源在 `motion.scss`。

## Overview

**Brand & Style**：烟霞手记是博主（Ray）的个人技术博客，跑在 VitePress 1.6 + `@sugarat/theme`（`blog.lixu.dev`）。
它不是产品官网，也不是 SaaS 控制台——是一本放在屏幕上的**纸刊**：读者大多从搜索引擎或 RSS 进来，坐下读 5–20 分钟。

- **气质**：暖、静、有编辑感。米色纸底 + 墨色文字 + 唯一的一抹陶土橙。
- **角色**：杂志编辑，不是仪表盘。界面退后，把注意力留给正文。
- **受众**：中文开发者、运维、自学者；桌面与手机都有，手机用 Chrome 读。
- **要的感觉**：像翻开一本排得不错的书，而不是打开一个后台。
- **不做**：玻璃拟态、霓虹渐变、粒子/视差背景、弹窗引导、滚动进场动画、多套主题色。

## Colors

全站只有一个强调色，其余都是纸与墨。

- **Primary（#ad4f2f，陶土橙）**：唯一的交互色。用在链接、章节编号、激活态、少量装饰线。
  加深过的橙（不是原始插画色）是为了让文字在纸底上对比度到 4.86:1。悬停 #9c4527，按下 #8b3b20。
- **Canvas（#f8f4ec）**：纸底，大面积铺。略深一档的 `#f3eee1` 用来做首页 lead 卡与区块底，`#fcf9f2` 做正文里的卡片底。
- **Ink（#1c1a17 / #3e382d / #6e675c / #8a8274）**：四级墨色，从标题、正文、辅助说明到最弱标注。不要用纯黑 `#000`，太硬。
- **Lines（#ddd4c2 / #d8cebd / #e8dfcd）**：发丝线。全站 99% 的「层级」靠 1px 线 + 底色，不靠阴影。
- **少数例外**：插画里用更浅的橙、鲸鱼娘用自有配色；它们不进 UI token 系统。
- **对比度**：`text-3` 在纸底 5.09:1、`primary` 4.86:1、`text-2` 10.59:1，都过 WCAG AA。
- **橙底小字**：brand #ad4f2f 放在 10% 橙底上只有 4.43:1，不达标；激活态文字改用 #9c4527（5.30:1）。
- **没有暗色模式**（`appearance: false`）。要加，必须整组重算纸/墨/线，不要机械反色。

## Typography

一套「宋体标题 + 无衬线正文」的中文杂志排版。

- **标题（hero / h1 / h2 / h3 / 导语）**：宋体（Noto Serif SC → Songti SC → SimSun → STSong → Georgia）。
  首页 hero 78px（手机 42px）；文章 H1 44px（手机 28px）；H2 31px（手机 25px）；H3 22px。
- **正文**：系统无衬线（PingFang SC → 微软雅黑 → Noto Sans SC），**17px / 行高 1.85**，行宽 688px——每行约 36–40 个汉字。
- **导语**（文章 meta 后第一段）：宋体 22px（手机 18px），像杂志开篇。
- **辅助文字**：meta 13px；标签/编号用等宽体 11px + 0.12em 字距（章节号 01、02…）。
- **代码**：等宽 14.5px，行高 1.6。
- **中文排版细节**：标题 `word-break: keep-all`（不把「上手」拆成「上 / 手」）；桌面才开 `text-wrap: balance`；段落 `text-wrap: pretty`；汉字与西文之间 `text-autospace: normal`；表格数字 `tabular-nums`。
- **不引 web font**：全国内访问稳、首屏快；靠系统字体栈。macOS 上效果最好，Windows 下用雅黑/宋体也能读。

## Layout

- **首页**：内容容器 `min(1120px, 100% - 48px)`，手机 `100% - 32px`；hero → 「最近写的」两栏（文章列表 + 右栏系列/RSS）→ 页脚。
- **文章页**：VitePress 默认三栏（左导航 / 正文 / 右目录），正文 `max-width: 688px`。
- **间距**：按 8px 节奏（4/8/12/16/24/32/48px）；段落 18px，H2 上留 48px，卡片内边距 14–24px。
- **留白哲学**：宁可多空一点，也不塞满。首页 hero 顶部 40px 起，区块之间 48–72px。
- **窄屏**：表格横向滚动（`min-width: 520px`），不压字；目录自动收起；首页三栏在 ≤900px 折成单栏。

## Elevation & Depth

**平的，不靠阴影。** 层级用三种手段表达：

1. **色阶**：纸底 `bg` → 稍深 `bg-alt`（lead 卡、区块底）→ 稍浅 `bg-soft`（正文卡片、表格）。
2. **发丝线**：1px `divider` / `border`。卡片、代码块、表格都是「线围出来的」。
3. **字重与字号**：标题宋体加粗、正文常规。

唯一例外是时间线圆点的 8px 光晕（`box-shadow: 0 0 8px primary-soft`），只在悬停时出现。
**不要加浮起阴影、毛玻璃、渐变罩**——会让纸感变成塑料感。

## Shapes

- **圆角是分层的**：容器小圆角 10–12px（步骤/层级卡），卡片 14px（QuickTake、表格），大卡 16px（首页 lead），胶囊 `9999px`（标签、搜索框、步骤 tab）。
- 正文与标题本身不套圆角；图片 12px；行内代码小块圆角 4px 级别。
- **边框**：1px 实线，颜色只用 divider / border 两档。
- **插画**：全部是内联手绘 SVG（`Diagram.vue`，走 `--vp-c-*` 变量），不用位图；鲸鱼娘是唯一的角色形象。
- **装饰**：章节号（01、02…）+ 细线，不用图案底纹。

## Motion & Micro-interaction

动效是**反馈**，不是表演。快、短、只动便宜的属性。

- **什么动**：悬停变色、按下回弹、tab/层级切换（淡入 + 4px 上移）、阅读进度条。
- **什么不动**：页面转场（VitePress SPA 本身即时）、滚动进场动画、循环动画、背景动效、弹窗（用默认）。
- **时长节奏**：小反馈 120ms；状态切换 200ms；320ms 封顶。
- **曲线**：进入/展开用减速曲线 `cubic-bezier(0.22, 1, 0.36, 1)`；保留 `cubic-bezier(0.34, 1.3, 0.64, 1)` 当小回弹备用。
- **克制**：只动 `transform` / `opacity` / `color` / `background-color` / `border-color`；不动 width/height/top/left；不写 `transition: all`。
- **无障碍**：`prefers-reduced-motion: reduce` 时全站 animation/transition 压到 0.01ms。
- **Token 名按用途起**（`state-change` / `surface-enter` / `press` / `read-progress`），CSS 变量是 `--motion-dur-fast/base/slow` + `--motion-ease-out/in-out/spring`。

### 9 个动效库的评估（按需引入，结论：0 新增依赖）

| 仓库 | 是什么 | 结论 | 原因 |
|---|---|---|---|
| motiondivision/motion | JS/React/Vue 动画库，spring / 手势 | 不引入 | 只需要 CSS 过渡；Vue 版 `motion-v` 要加依赖和包体，收益不够（弹簧参数记在下面备用） |
| barvian/number-flow | 数字滚动 | 不引入 | 站内没有需要滚动计数的数字 |
| DavidHDev/react-bits | 220+ React 动效组件 | 不引入 | React-only；风格偏展示页，与纸感阅读不搭 |
| rdev/liquid-glass-react | 液态玻璃折射 | 不引入 | React-only + WebGL，移动端性能风险，风格不符 |
| clauderic/dnd-kit | 拖拽 | 不引入 | 站内没有拖拽场景 |
| imskyleen/animate-ui | React 动效组件 | 不引入 | React-only |
| magicuidesign/magicui | React 特效组件 | 不引入 | React-only |
| flohoeller/affectui | AI 应用界面组件 | 不引入 | 本站没有 AI 对话界面 |
| gre/bezier-easing | JS 缓动函数 | 不引入 | CSS `cubic-bezier()` 等价，零 JS |

若以后真要用 Motion（Vue 版 `motion-v`）：弹簧用 `stiffness: 400, damping: 32, mass: 1`（收敛约 0.2s，与 `surface-enter` 对齐）。

### 实测（ego，1440 视口）

- StepTabs 切 tab：`getAnimations()` 有 `motion-rise-in`，0.2s
- 按钮 transition：`0.12s`（四个属性：bg/color/border/transform）
- 首页标题 hover：`0.12s`（之前 `0s`）
- reduced-motion 模拟：`1e-05s`
- 手机 390：`scrollWidth == innerWidth`（无横向溢出）

## Voice & Content Strategy

文字也是设计的一部分。

- **语气**：平实、直接、偶尔自嘲。像一个懂行的朋友讲自己踩过的坑。不用「赋能」「一站式」「极致」这类词，不用感叹号堆情绪。
- **称呼**：对读者用「你」；第一人称「我」克制用（写作审计要求 0–4 次/千字）。
- **大小写**：中文为主；英文专名保留原样（Hermes Agent、Skill、VitePress）。
- **术语**：叫「系列」不叫「分类」；叫「文章」不叫「博客」；一篇只用一个词，不换来换去。
- **按钮与链接**：动词短语说明结果（「全部文章 →」「请求编入索引」），不写「点击这里」。
- **入口文案**：摘要 = 读完能拿到什么，不写「本文将介绍……」。
- **空/载/错状态**：空列表说清这里会有什么并给入口；错误说清哪一步失败 + 下一步做什么；404 给回首页的路。
- **数字、日期**：日期 `2026-12-30`；数字与英文单位之间空格；阅读时长写「约 8 分钟」；表格数字等宽对齐。
- **隐私红线**：不写邮箱、手机号、QQ、真实姓名、住址、服务器 IP/端口/面板地址、SSH 端口、订阅链接、家庭网络信息；示例值用 `example.com`、`192.0.2.x`、`203.0.113.x`。机器扫描：`node scripts/privacy-audit.mjs`。
- **写作审计**：`node scripts/writing-audit.mjs`——均段 30–50 字、均句 ≤60 字、每篇 ≤1 个表格、≤2 处粗体、第一人称 0–4/千字、黑名单词 0。

## Components

组件都在这几个文件里（VitePress 主题组件，Vue 3）：

- **首页（hero、post 列表、右栏）** → `@docs/.vitepress/theme/components/HomeC2.vue` — `post-row`、`post-row-lead`、`nav-link`
- **QuickTake 速览卡** → `@docs/.vitepress/theme/components/QuickTake.vue` — `quick-take`（宋体导语块，3 行以内结论）
- **StepTabs 步骤切换** → `@docs/.vitepress/theme/components/StepTabs.vue` — `step-tab`、`step-tab-active`、`step-tab-panel`
- **LayerStack 层级堆叠** → `@docs/.vitepress/theme/components/LayerStack.vue` — `layer-card`、`layer-card-active`、`layer-detail`
- **Steps 编号步骤** → `@docs/.vitepress/theme/components/Steps.vue`
- **Diagram 内联架构图** → `@docs/.vitepress/theme/components/Diagram.vue`（6 种图，纯 SVG，不用位图）
- **Figure / Compare** → `@docs/.vitepress/theme/components/Figure.vue`、`Compare.vue`
- **正文排版（表格、代码块、引用、标题编号、图片）** → `@docs/.vitepress/theme/article.scss`
- **导航、站名、搜索框、导语** → `@docs/.vitepress/theme/c2.scss`
- **时间线归档 / 分类列表 / 相关阅读** → `@docs/.vitepress/theme/TimelineArchive.vue`、`CategoryArticles.vue`、`ArticleRelated.vue`
- **搜索**：VitePress 自带本地搜索（⌘/Ctrl + K），不写自定义弹窗。

### 组件规则

- 所有可点组件三态：hover（变色）、active（`scale(0.98)`）、focus-visible（要可见）。
- 组件里不写死色值和时长，引 `--vp-c-*` / `--motion-*`。
- 组件内不放 `##` 标题（翻译脚本按 `##` 切块）；组件标签前后留空行。

## Do's and Don'ts

- Do 用现有 token；要加新值先改这份文件和 CSS 变量，再改组件。
- Don't 在组件里写 `0.2s ease`、`#ad4f2f` 这类硬编码。
- Don't 用 `transition: all`——只列真正要动的属性。
- Do 只动 `transform` / `opacity` / 颜色；Don't 动 `width` / `height` / `top` / `left`。
- Don't 把陶土橙铺成大块背景；它是「一抹」，不是主题墙。
- Do 保持正文 17px / 1.85 / 688px；Don't 把行宽拉到满屏。
- Do 用 `<Diagram>` 内联 SVG 画原理图；Don't 回位图。
- Do 给标题 `word-break: keep-all`；Don't 让中文标题从词中间断行。
- Do 给新交互加 `prefers-reduced-motion` 兜底。
- Don't 引入 React-only 的 UI / 动效库；先问「CSS 能不能做」。
- Do 改完稿跑 `writing-audit.mjs` 和 `privacy-audit.mjs`；Don't 让红项上线。
- Don't 加第二强调色、暗色模式（除非重算整组 token）。

## Responsive Behavior

- **断点**：640（手机排版收紧）、768（标题尺寸切换 / balance）、900（首页三栏折叠）、1280（右目录显隐，VitePress 默认）。
- **手机字号**：H1 28、H2 25、导语 18；首屏 hero 42。
- **触控目标**：目标 ≥32px 高（理想 44px）；现状有 14–28px 的小件，见 Known Gaps。
- **折叠策略**：首页两栏 → 单栏；表格横滚；导航收进汉堡菜单；TOC 隐藏。
- **鲸鱼娘**：桌面在左下角（`canvas` 浮层）；手机端会盖住正文，待处理（见 Known Gaps）。

## Iteration Guide

1. 先读这份文件 + `docs/.vitepress/theme/motion.scss`。
2. 改 token（front matter）→ 同步 `user-theme.css` / `motion.scss` 变量 → 再改组件。
3. 校验：`npx @google/design.md lint design.md`（对照 DESIGN.md 规范，含对比度检查）。
4. 构建与实测：`cd ~/blog && pnpm build`；ego 截图 1440 与 390；看 computed style 与 `getAnimations()`；模拟 reduced-motion；`scrollWidth` 查溢出。
5. 内容：`node scripts/writing-audit.mjs`、`node scripts/privacy-audit.mjs`。
6. 上线：commit + push → 轮询 Vercel success → 线上 curl / ego 复核。
7. 每周一 09:40 有 cron「博客周检」（`~/.hermes/scripts/blog-weekly-check.sh`）会跑 build + 审计 + 链接 + 封面。

## Known Gaps

以下问题已在 2026-12-30 的审查里实测确认，尚未修：

- **focus-visible 是浏览器默认黑框**（`outline: auto 1px rgb(16,16,16)`，搜索按钮 4px）——要改成 `2px solid var(--vp-c-brand-1)`。
- **手机触控目标偏小**：RSS 14px、全部文章/系列链接 24px、顶栏按钮 28×28、标签 22px。
- **鲸鱼娘在 390 屏盖住 lead 卡正文**。
- **StepTabs / LayerStack 没有键盘方向键切换**，`aria-controls` / `id` 未配对。
- **10.5–11px 小字**（QuickTake 标题、tab 序号、meta）在手机上偏小。
- **`::selection` 还是浏览器默认蓝**。
- **首页卡片 hover 只有标题变色**，无边框/位移反馈。
- **CategoryArticles 的 hover 是 opacity 0.8**，与全站「标题变色」不一致。
- `--motion-ease-spring` 预留未用；`--motion-dur-slow` 预留未用。
