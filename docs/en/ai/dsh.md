---
isTimeLine: true
title: "DeepSeek Harness Customization: Plugins, Configuration, and Sandbox"
description: Starting from real-world issues—startup failure under Node 20, --port reporting an unknown argument, and patches overwriting the entire config block—this covers dsh’s Node 24.9 requirement, plugin apply lifecycle, four-layer configuration overlay, ToolDefinition registration, and three-tier sandbox boundaries.
date: 2026-11-11
updated: 2026-12-31
tags:
- AI Agent
- Open-source tools
- AI
- LLM
categories:
- Artificial Intelligence
- AI
- AI Applications
head:
- - meta
  - name: keywords
    content: DeepSeek Harness,dsh,AI Agent,Agent framework,Cordis,Plugin,profile,Sandbox,headless,ToolDefinition,DeepSeek
translatedFrom: 1f7e90c289c3566c
---
# DeepSeek Harness Customization: Plugins, Configuration, and Sandbox

Running `npx @deepseek-ai/dsh web` in a Node 20 environment according to a getting-started article makes the process exit before it starts listening: the npm `engines.node` requirement for `@deepseek-ai/dsh` is `>=24.9.0`, while several circulating getting-started articles still say `^20.19 || >=22`. After switching to Node 24.9, `dsh --port 8080 web` then reports an unknown option, because `--port` has to come after the launcher arguments.

When editing `cordis.patch.yml` next, changing just one configuration item overwrote the other items in the same block, because the patch replaced the entire `config` value on that line. These situations all point to the same thing: dsh splits the launcher, profile, and plugin capabilities into different layers, and each layer has its own arguments and replacement rules.

DeepSeek Harness (command name `dsh`, open-sourced by DeepSeek AI under the MIT license) puts the tool registry, sessions, sandbox, and model adapters in the plugin layer. To add your own tool to the local agent, you no longer need to fork the framework or wait for an upstream merge; even the agent main loop itself can be replaced.

<QuickTake>

- Tools, sessions, sandbox, and model adapters are all plugins; even the agent main loop itself can be replaced
- Check Node before installing: `engines.node` requires `>=24.9.0`; the `^20.19 || >=22` written in older tutorials is already outdated
- Configuration stacks across four layers, from bundles to `--patch`, using line-level whole-value replacement with no deep merge
- Sandbox permissions have three levels: `read-only`, `workspace-write`, and `danger-full-access`

</QuickTake>

## Starting with Node 24.9: Startup and Workspace

The version referenced here is `@deepseek-ai/dsh` 0.2.2-rc.1 on npm. It is officially labeled a developer preview, so the API will change. `engines.node` requires `>=24.9.0`; the `^20.19 || >=22` written in several currently circulating getting-started articles is the requirement for an older version, and following it will fail at the startup stage. Check the version before starting the service:

```bash
node -v            # 需要 v24.9.0 及以上
npx @deepseek-ai/dsh web
```

By default it listens on `http://127.0.0.1:3080`. A local start automatically opens the browser; `--no-open` starts only the service without opening the browser, and `--port 8080` changes the port. However, `--port` is a web app argument and has to be written after the launcher arguments, as in `dsh --profile web --port 8080`; if placed before them, the launcher treats it as its own option and reports an unknown argument.

```bash
npx @deepseek-ai/dsh web --no-open      # 只起服务，不开浏览器
npx @deepseek-ai/dsh web --port 8080    # 换端口
```

Two more steps remain after the service is up: fill in your DeepSeek Open Platform API key under “Models” in Settings, and it takes effect as soon as you save, with no restart required; then add the project directory from which you started `dsh` to the workspace and select it. Until you select one, the session input box is grayed out. It also connects to other providers and custom OpenAI-compatible endpoints.

## A Plugin Is Just an apply Function

```ts
import type { Context } from '@deepseek-ai/cordis'

export const name = 'hello-plugin'

export function apply(ctx: Context) {
  console.log('[hello-plugin] plugin loaded!')
}
```

`apply(ctx)` is the lifecycle entry point. The official minimal plugin has no other convention and exports only two symbols, `name` and `apply`; capabilities are all registered from `ctx`, and anything registered follows the plugin: tools, event listeners, and timers are automatically cleared on uninstall, so you do not need to write `removeListener`; for external resources such as network connections, use `ctx.effect()` to hand over a disposer.

Underneath is the Cordis plugin framework, and its author wrote a paper explaining the design. In practical use, only one point matters: there is no privileged kernel; all capability registrations are revocable side effects, and everything is cleared together when the plugin is unloaded. This is why swapping an implementation does not require forking.

Four commonly used locations need to be distinguished: tools are registered on `ctx.tools`, session history is an append-only event log in `ctx.sessions`, the sandbox and permissions are in `ctx.sandbox`, and the main loop is in `ctx.agentLoop`. The fact that the main loop can be replaced is what sets it apart from most harnesses: in other frameworks the loop is fixed and extensions can only be attached outside it; here the loop itself is an implementation from the `agent-loop` package, and replacing it amounts to replacing the execution semantics.

When a plugin fails to load, the error often only says that a plugin did not start; the real cause is in `$DSH_HOME/logs/startup-<时间戳>.log`, which lists the failed plugin and the original stack trace.

## Configuration Stacks Across Four Layers: Line-Level Replacement

`$DSH_HOME` defaults to `~/.dsh`. Each profile is a directory under `$DSH_HOME/profiles/<name>` containing only two things: `package.json`, which records plugin dependencies and the effective order of `dsh.profile.bundles`, and `cordis.patch.yml`, which is the patch layer. The final configuration stacks in the following order, with each later layer replacing earlier ones line by line as whole values, with no deep merge:

- The patch for each bundle in `dsh.profile.bundles`
- The profile’s own `cordis.patch.yml`
- The home-level `$DSH_HOME/cordis.patch.yml`, shared by all profiles
- Each `--patch <file>` on the command line

<Diagram name="dsh-layers" caption="四层叠加顺序：后一层按行整值替换前一层，不做深合并" />

The most common pitfall with this line-level whole-value replacement is changing only one configuration item and losing the other items in the same block: the patch replaces the whole `config` line, so you have to write that line in full. Configuration files are also hot-reloaded only when `dsh-hmr` is enabled; otherwise you have to restart after making changes. If restarting does not help, use `--dump-config` to inspect the resulting tree:

```bash
dsh --profile web --dump-config                   # 含自己所有补丁层
dsh --profile web --dump-default-config           # 只含内置 bundle 层
```

The output marks which file each line came from and which overlay modified it, while unmatched patch targets are printed to stderr; `--dump-default-config` outputs only the built-in bundle layer.

## Four Ways to Run: Web, headless, SDK, and ACP

The same core has four entry points depending on how it is accessed; they differ in output form and whether the process stays resident. Of the four tabs, the first two are the common forms for local use and CI, while the last two are for programs or editors.

<StepTabs :labels="['Web UI', 'headless', 'SDK', 'ACP']">

<template #step0>

The most intuitive one: `dsh web` starts the service, and tool calls and results unfold step by step in the interface.

</template>

<template #step1>

For scripts and CI: `dsh --profile headless "跑测试"`. It prints only the final answer to stdout, sends reasoning deltas to stderr, uses exit code `0` for completion and non-zero for failure, and does not bind a port.

</template>

<template #step2>

Embed it in your own program: `dsh --profile sdk`. It communicates with the host via JSON-RPC over stdio.

</template>

<template #step3>

Editors and other automation clients generally use `--profile acp`.

</template>

</StepTabs>

## Adding Tools: ToolDefinition and inject

A tool’s type is `ToolDefinition`: `name`, `description`, and `parameters` are shown to the model, `output` declares the output JSON Schema, and `execute` does the work. When the registry assembles a request, it selects values by whitelist, so host fields such as `output`, `execute`, and `timeoutMs` do not enter the request; you do not need to worry about that.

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

`inject: ['tools']` declares the dependency, and Cordis waits for the `tools` service to be ready before running `apply`, so you do not need to check for null yourself. Tools are registered on `ctx.tools`, and dependency declarations use the same Cordis service injection mechanism.

## Three Permission Tiers: the Sandbox Does Not Guarantee Isolation

Subprocess execution is governed by a file-effect policy: `read-only` allows reading only; `workspace-write` allows writing only within the session workspace; `danger-full-access` imposes no file restrictions. A single call that the policy rejects can be retried with a one-time elevation approved by the user, and that approval applies only to that call.

The official safety notes are blunt: sandboxes, approvals, and permission controls reduce risk, but they do not guarantee isolation and do not prevent damage. The recommendation is to run it in a disposable VM or container and grant only the minimum permissions required.

## Related Reading

- [Agent Skills: The Gap in a SKILL.md](/en/ai/agentSkills): dsh's skills are plugins too, so understanding the `SKILL.md` loading mechanism first makes getting started easier
- [Hermes: All Components in One Process](/en/ai/hermesAgent): another self-hosted harness, with a resident gateway and skills built up from tasks
- [OpenClaw: Messages, Memory & Permissions](/en/ai/openclaw): a deployment model that connects the agent to a messaging platform

## References

- Repository: <https://github.com/deepseek-ai/deepseek-harness>
- Documentation: <https://deepseek-harness.github.io/deepseek-harness/>
- Safety notes: `SAFETY.zh.md` in the repository root
- Cordis design paper: <https://arxiv.org/abs/2608.25512>