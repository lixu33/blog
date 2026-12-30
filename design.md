# 交互与动效设计（design.md）

> 真正有质感的网页，不一定有多炫酷。但每一次点击、滑动、展开和关闭，都应该让人感觉舒服。

这份文档管的是「动效」这一层：时长、曲线、什么该动什么不该动，以及新加交互时的检查表。
视觉（配色、字体、版式）不在这里，见 `docs/.vitepress/theme/user-theme.css` 和 `article.scss`。

## 一、原则

1. **反馈要快，动作要短。** 悬停、颜色变化 120ms；状态切换 200ms；页面级 320ms 封顶。
2. **只动便宜的属性。** 只用 `transform` / `opacity` / `color` / `background-color` / `border-color`；不动 `width`、`height`、`top`、`left`、`box-shadow` 的大范围动画。
3. **一种感觉。** 全站共用一套 token，组件里不许再写 `0.2s ease` 这种手写值。
4. **可关门。** 系统开了 `prefers-reduced-motion: reduce` 时，所有 animation / transition 压到 0.01ms。
5. **少即是多。** 文章页不放滚动触发动画、不放背景粒子；本站的调性是「纸感阅读」，动效只用来做反馈和状态过渡。

## 二、Token（定义在 `docs/.vitepress/theme/motion.scss`）

| 变量 | 值 | 用途 |
|---|---|---|
| `--motion-dur-fast` | 120ms | 悬停变色、按下缩放、小图标状态 |
| `--motion-dur-base` | 200ms | tab / 面板切换、淡入 |
| `--motion-dur-slow` | 320ms | 预留：页面级过渡（目前未用） |
| `--motion-ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | 进入、展开（快起慢停） |
| `--motion-ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | 位置互换（预留） |
| `--motion-ease-spring` | `cubic-bezier(0.34, 1.3, 0.64, 1)` | 小回弹（近似 Motion spring，预留） |
| `--motion-rise` | 4px | 进入时的上移距离 |

> 若以后真要用 Motion（Vue 版 `motion-v`），弹簧参数用 `stiffness: 400, damping: 32, mass: 1`，
> 收敛时间约 0.2s，与这里的 base 档对齐。

## 三、各类交互怎么动

| 交互 | 动效 | 实现 |
|---|---|---|
| 正文链接、导航菜单 | 颜色过渡 | `color` + fast + ease-out |
| 首页文章标题、侧栏系列、相关阅读、时间线 | 颜色过渡 | fast + ease-out |
| StepTabs / LayerStack 切换 | 面板淡入 + 4px 上移 | `.motion-pane-in` + `@keyframes motion-rise-in`，base + ease-out |
| 上述两个组件的按钮按下 | `scale(0.98)` | `:active`，fast + ease-out |
| 表格行悬停 | 背景色过渡 | fast + ease-out |
| 阅读进度条 | 0.1s linear（数据驱动，保持） | 原样 |
| 页面切换 | **不做**整页转场 | VitePress SPA 本身即时切换；加淡入反而闪 |
| 搜索弹窗 / 导航下拉 | 用 VitePress 默认 | 它自带 fade/scale |
| 主题色切换 | 不做全局颜色过渡 | 会牵涉全站重绘，收益小 |

## 四、9 个开源库的评估（按需引入）

| 仓库 | 是什么 | 结论 | 原因 |
|---|---|---|---|
| motiondivision/motion | JS/React/Vue 动画库，spring / 手势 | 不引入 | 本站只需要 CSS 过渡；Vue 版 `motion-v` 要加依赖和包体，收益不够 |
| barvian/number-flow | 数字滚动 | 不引入 | 站内没有需要滚动计数的数字 |
| DavidHDev/react-bits | 220+ React 动效组件 | 不引入 | React-only；风格偏展示页，与纸感阅读不搭 |
| rdev/liquid-glass-react | 液态玻璃折射 | 不引入 | React-only + WebGL，移动端性能风险，风格不符 |
| clauderic/dnd-kit | 拖拽 | 不引入 | 站内没有拖拽场景 |
| imskyleen/animate-ui | React 动效组件 | 不引入 | React-only |
| magicuidesign/magicui | React 特效组件 | 不引入 | React-only |
| flohoeller/affectui | AI 应用界面组件 | 不引入 | 本站没有 AI 对话界面 |
| gre/bezier-easing | JS 缓动函数 | 不引入 | CSS `cubic-bezier()` 等价，零 JS |

**结论：0 新增依赖，0 KB JS 增加。** 用 CSS 变量 + Vue 自带能力实现。
（VitePress 是 Vue 3，生态里多数动效库是 React-only，硬接反而破坏现有设计。）

## 五、性能与无障碍

- 动画只走合成层属性（transform / opacity）与颜色；不触发布局
- 单个动效 ≤ 320ms；无循环动画、无视差、无滚动监听
- `@media (prefers-reduced-motion: reduce)` 全局压到 0.01ms
- 手机 390px 实测无横向溢出；动效元素少，无 backdrop-filter 动画
- 实测（ego，1440 视口）：tab 切换后 `getAnimations()` 有 `motion-rise-in` 0.2s；按钮 transition 0.12s；reduced-motion 时 1e-05s

## 六、优化前后（2026-12-30 实测）

| 项 | 之前 | 之后 |
|---|---|---|
| StepTabs 切 tab | 面板 `v-show` 瞬切，0 动画 | 淡入 + 4px 上移，200ms ease-out |
| LayerStack 切层 | 同上，瞬切 | 同上 |
| 首页标题悬停 | `transition-duration: 0s`（直接跳色） | 0.12s ease-out |
| 首页「全部文章」悬停 | 0s | 0.12s |
| StepTabs / LayerStack 按钮 | 0.2s（`all`） | 0.12s 四属性（拆掉 `all`） |
| prefers-reduced-motion | 无处理 | 全局 0.01ms |
| 依赖 | — | 0 新增 |

## 七、以后加交互的检查表

- [ ] 用现有 token，不新造时长；要加档先改这份文档
- [ ] 只动 transform / opacity / 颜色
- [ ] 可点的东西有 hover + active + focus 三态
- [ ] `prefers-reduced-motion` 下不崩
- [ ] 手机 390 看一眼没有溢出 / 卡顿
- [ ] 用 ego 实测 computed 值和 `getAnimations()`
- [ ] 不引入 React-only 库；要引先问一遍「CSS 能不能做」
