# 文章组件库（Phase 2）

在 Markdown 里直接用（已在 `theme/index.ts` 全局注册）。组件块**前后留空行**，块里的 Markdown 才会被解析。
组件内**不要写 `##` / `###` 标题**——i18n 脚本按 `##` 切块翻译，标题会把组件切断。

## QuickTake — 一分钟速览

```md
<QuickTake>

- 要点一
- 要点二（支持 `行内代码`、**加粗**）

</QuickTake>
```

`title` 可覆盖默认标题；默认按语言取「一分钟速览 / Quick take」。

## Figure — 带图注的图

```md
<Figure src="/logo.png" alt="图片说明" caption="图注" />
<Figure src="/wide.png" caption="宽幅图注" wide />
```

`wide` 在桌面端左右各溢出正文栏 96px。普通 `![](src)` 也会被 markdown 规则包成同一套 `.md-figure`（图注取 alt），但不会宽幅；照片类统一用 `<Figure>`（唯一写法，别两套混用）。

## Diagram — 架构图 / 原理图（内联 SVG）

```md
<Diagram name="dsh-layers" caption="四层叠加顺序：后一层按行整值替换前一层，不做深合并" />
```

`name` 可选：`dsh-layers`、`openclaw-arch`、`openclaw-boundary`、`skills-flow`、`hermes-parts`、`netty-flow`。输出内联 `<svg>`：颜色走 `--vp-c-*` 变量、字体跟正文（不是位图，不随主题掉队）。样式在 `theme/diagram.scss`，改图改 `components/Diagram.vue`。图表一律用它，别再用 PNG。

## StepTabs — 分步 tab 演示

```md
<StepTabs :labels="['第一步', '第二步']">

<template #step0>

第一步的内容（markdown 随便写，代码块也行）

</template>

<template #step1>

第二步的内容

</template>

</StepTabs>
```

`labels` 有几个，就要有 `#step0` … `#stepN-1` 对应数量的插槽。适合「几种跑法 / 几种方案」这种并列选项；**线性流程（第 1 步→第 2 步）用 `Steps`，不要用 StepTabs 把步骤藏起来**。

## Steps — 分步流程（全部可见）

```md
<Steps :labels="['鉴权', '组装上下文']">

<template #step0>

这一步的说明。

</template>

<template #step1>

第二步的说明。

</template>

</Steps>
```

竖排编号 + 连接线，所有步骤一次展开；`labels` 与 `#step0…` 插槽一一对应。

## LayerStack — 可点击的层级图

```md
<LayerStack :labels="['模型层', '工具层', '沙箱层']">

<template #layer0>

模型层负责决策。

</template>

<template #layer1>

工具层……

</template>

<template #layer2>

沙箱层……

</template>

</LayerStack>
```

`#layer0` … 与 `labels` 一一对应；`hint` 可覆盖顶部提示语（默认按语言取）。

## Compare — 双栏对比

```md
<Compare left="方案 A" right="方案 B">

<template #left>

- 左栏要点

</template>

<template #right>

- 右栏要点

</template>

</Compare>
```

手机上自动叠成单栏。

## i18n

组件里的文案会被 `pnpm i18n --only <相对 docs/ 的路径>` 正常翻译（`labels` 数组、`left/right/title/caption` 属性和插槽正文都会翻，标签结构保留）。
