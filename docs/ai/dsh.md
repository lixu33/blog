---
isTimeLine: true
title: DeepSeek Harness 定制：插件、配置与沙箱
description: 从 Node 20 下启动失败、--port 报未知参数、补丁覆盖整个 config 块这些现场出发，讲 dsh 的 Node 24.9 要求、插件 apply 生命周期、四层配置叠加、ToolDefinition 注册与三档沙箱边界。
date: 2026-11-11
updated: 2026-12-31
tags:
- AI Agent
- 开源工具
- AI
- LLM
categories:
- 人工智能
- AI
- 人工智能应用
head:
- - meta
  - name: keywords
    content: DeepSeek Harness, dsh, AI Agent, 智能体框架, Cordis, 插件, profile, 沙箱, headless, ToolDefinition, DeepSeek
---

# DeepSeek Harness 定制：插件、配置与沙箱

在 Node 20 环境里照着一篇入门文执行 `npx @deepseek-ai/dsh web`，进程还没开始监听就退出了：`@deepseek-ai/dsh` 在 npm 上的 `engines.node` 要求 `>=24.9.0`，而流传的几篇入门文还写着 `^20.19 || >=22`。换上 Node 24.9 后，`dsh --port 8080 web` 又报未知参数，因为 `--port` 得写在 launcher 参数后面。

再改 `cordis.patch.yml` 时，只改了一个配置项却把同一块的其他项覆盖掉，原因是补丁按行整值替换了整个 `config`。这些现场对应的是同一件事：dsh 把启动器、profile 和插件能力拆成了不同的层，每层有自己的参数和替换规则。

DeepSeek Harness（命令名 `dsh`，DeepSeek AI 开源，MIT 许可）把工具注册表、会话、沙箱和模型适配器都放进了插件层。想给本地 agent 加一个自己的工具，不用再 fork 框架或者等上游合并，agent 主循环本身也能换。

<QuickTake>

- 工具、会话、沙箱和模型适配器都是插件，agent 主循环本身也能换
- 装之前先看 Node：`engines.node` 要求 `>=24.9.0`，旧教程写的 `^20.19 || >=22` 已经过时
- 配置从 bundle 到 `--patch` 四层叠加，按行整值替换，不做深合并
- 沙箱权限三档：`read-only`、`workspace-write`、`danger-full-access`

</QuickTake>

## Node 24.9 起：启动与工作区

版本以 npm 上 `@deepseek-ai/dsh` 的 0.2.2-rc.1 为准，官方标着开发者预览，接口会变；`engines.node` 要求 `>=24.9.0`，现在流传的几篇入门文写的 `^20.19 || >=22` 是旧版本的要求，照做会在启动阶段失败。先确认版本再起服务：

```bash
node -v            # 需要 v24.9.0 及以上
npx @deepseek-ai/dsh web
```

默认监听 `http://127.0.0.1:3080`，本机启动会自动开浏览器；`--no-open` 只起服务不开浏览器，`--port 8080` 换端口，但 `--port` 属于 web app 的参数，得写在 launcher 参数后面，写成 `dsh --profile web --port 8080`，放到前面会被 launcher 当成自己的选项并报未知参数。

```bash
npx @deepseek-ai/dsh web --no-open      # 只起服务，不开浏览器
npx @deepseek-ai/dsh web --port 8080    # 换端口
```

服务起来还差两步：设置里的「模型」填 DeepSeek 开放平台的 API Key，保存就生效，不用重启；然后在工作区添上启动 `dsh` 时的项目目录并选中，没选之前会话输入框是灰的。它也接其他供应商和自定义的 OpenAI 兼容端点。

## 插件只是一个 apply 函数

```ts
import type { Context } from '@deepseek-ai/cordis'

export const name = 'hello-plugin'

export function apply(ctx: Context) {
  console.log('[hello-plugin] plugin loaded!')
}
```

`apply(ctx)` 是生命周期入口，官方给的最小插件没有别的约定，只导出 `name` 和 `apply` 两个符号；能力都从 `ctx` 上注册，注册的东西跟着插件走：工具、事件监听、定时器在卸载时自动清掉，不用手写 `removeListener`；有网络连接这类外部资源，用 `ctx.effect()` 交出 disposer。

底层是 Cordis 插件框架，作者写了篇论文讲设计思路；落到使用上只有一条有意义：没有特权内核，所有能力注册都是可撤销副作用，插件卸载时一起清掉，换实现不用 fork 的原因就在这里。

常用的四个位置要分清：工具注册在 `ctx.tools`，会话历史是 `ctx.sessions` 里一条只追加的事件日志，沙箱和权限在 `ctx.sandbox`，主循环在 `ctx.agentLoop`。主循环能换这件事，是它和多数 harness 的分界：别的框架里循环固定，扩展只能挂在循环外面；这里的循环本身是 `agent-loop` 包的一个实现，换掉等于换一套执行语义。

插件加载失败时，错误往往只说某个插件没起来；真正的原因在 `$DSH_HOME/logs/startup-<时间戳>.log` 里，那里列了失败的插件和原始堆栈。

## 配置四层叠加：按行替换

`$DSH_HOME` 默认是 `~/.dsh`，每个 profile 是 `$DSH_HOME/profiles/<name>` 下的一个目录，里面只有两样东西：`package.json` 记插件依赖和 `dsh.profile.bundles` 的生效顺序，`cordis.patch.yml` 是补丁层。最终配置按下面的顺序叠，后面按行整值替换前面，不做深合并：

- `dsh.profile.bundles` 里每个 bundle 的 patch
- profile 自己的 `cordis.patch.yml`
- home 级 `$DSH_HOME/cordis.patch.yml`，所有 profile 共享
- 命令行里的每个 `--patch <file>`

<Diagram name="dsh-layers" caption="四层叠加顺序：后一层按行整值替换前一层，不做深合并" />

这种按行整值替换最容易踩的坑是只改一个配置项，结果同一块里的其他项丢了：补丁替换的是整个 `config` 行，得把该行写全。配置文件也只在开了 `dsh-hmr` 时热加载，否则改完得重启；确认重启无效，再用 `--dump-config` 看叠出来的树：

```bash
dsh --profile web --dump-config                   # 含自己所有补丁层
dsh --profile web --dump-default-config           # 只含内置 bundle 层
```

输出会标出每一行来自哪个文件、被哪个 overlay 改过，没命中的补丁目标打到 stderr；`--dump-default-config` 则只输出内置 bundle 层。

## 四种跑法：Web、headless、SDK、ACP

同一个核心按接入方式分四种入口，区别在输出形态和进程是否常驻。四个标签页里，前两种是本地和 CI 的常用形态，后两种给程序或编辑器调用。

<StepTabs :labels="['Web UI', 'headless', 'SDK', 'ACP']">

<template #step0>

最直观的一种：`dsh web` 起服务，工具调用和结果在界面上逐步展开。

</template>

<template #step1>

脚本和 CI 里用：`dsh --profile headless "跑测试"`。只把最终答案打到 stdout，推理增量走 stderr，退出码 `0` 是完成、非 0 是失败，也不挂端口。

</template>

<template #step2>

嵌进自己的程序：`dsh --profile sdk`。它和宿主之间走 JSON-RPC over stdio。

</template>

<template #step3>

编辑器和别的自动化客户端一般接 `--profile acp`。

</template>

</StepTabs>

## 加工具：ToolDefinition 与 inject

工具的类型是 `ToolDefinition`：`name`、`description`、`parameters` 给模型看，`output` 声明输出的 JSON Schema，`execute` 干活。注册表组装请求时按白名单取值，`output`、`execute`、`timeoutMs` 这些宿主字段不会进请求，这点可以放心。

```ts
export const inject = ['tools']

export function apply(ctx: Context) {
  ctx.tools.register({
    name: 'text_stats',
    description: '统计一段文本的字符数、行数与单词数',
    parameters: {
      type: 'object',
      properties: { text: { type: 'string' } },
      required: ['text']
    },
    output: {
      schema: { type: 'object' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }]
    },
    async execute(args) {
      const text = String((args as { text: string }).text ?? '')
      return {
        characters: [...text].length,
        lines: text ? text.split(/\r?\n/).length : 0,
        words: text.trim() ? text.trim().split(/\s+/).length : 0
      }
    }
  })
}
```

`inject: ['tools']` 声明依赖，Cordis 会等 `tools` 服务就绪再执行 `apply`，不用自己判空。工具注册在 `ctx.tools` 上，依赖声明也走 Cordis 的同一套服务注入。

## 权限三档：沙箱不保证隔离

子进程执行受一套文件效果策略约束：`read-only` 只能读，`workspace-write` 只能写会话工作区，`danger-full-access` 不做文件限制。被策略拒绝的单次调用，可以走用户批准的一次性提权重试，批准只对当次生效。

官方安全说明写得很直接：沙箱、审批和权限控制能降低风险，但不保证隔离，也防不住损害。建议放在一次性虚拟机或容器里跑，只授必需的最小权限。

## 相关阅读

- [Agent Skills：一份 SKILL.md 的差距](/ai/agentSkills)：dsh 的技能同样是插件，先弄清 `SKILL.md` 的加载机制更好上手
- [Hermes：所有部件都在一个进程里](/ai/hermesAgent)：另一种自托管 harness，常驻网关，技能靠任务沉淀
- [OpenClaw：消息、记忆与权限](/ai/openclaw)：把 agent 接进消息平台的部署形态

## 参考

- 仓库：<https://github.com/deepseek-ai/deepseek-harness>
- 文档：<https://deepseek-harness.github.io/deepseek-harness/>
- 安全说明：仓库根目录 `SAFETY.zh.md`
- Cordis 设计论文：<https://arxiv.org/abs/2608.25512>
