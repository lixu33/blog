---
isTimeLine: true
title: "dsh: Making the Agent Main Loop a Plugin Too"
description: DeepSeek Harness (dsh) puts the tool registry, sessions, sandbox, and the agent main loop all in the plugin layer. This covers its Node version requirements, startup and configuration, the profile override order, how to write a ToolDefinition, the three sandbox tiers, and how to troubleshoot configs that don't take effect and port parameter errors.
date: 2026-11-11
updated: 2026-11-11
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
    content: DeepSeek Harness,dsh,AI Agent,Agent Framework,Cordis,Plugin,profile,Sandbox,headless,ToolDefinition,DeepSeek
translatedFrom: 25446a33f4f06bda
---
# dsh: Making the Agent Main Loop a Plugin Too

When you want to add your own tool to a local agent, you usually get stuck at the same point.

The tool registry and main loop are both baked into the framework; you can't change them, so you either fork or wait for an upstream merge.

DeepSeek Harness (command name `dsh`, open-sourced by DeepSeek AI under the MIT license) moves these into the configuration layer.

Tools, sessions, sandboxes, and model adapters are all plugins, and the agent main loop itself can be swapped out.

Below, I'll cover things in the order you'll encounter them during installation: version, startup, how configs stack, and how to write plugins.

The version referenced here is `@deepseek-ai/dsh` 0.2.2-rc.1 on npm. It's officially marked as a developer preview, so the API will change.

<QuickTake>

- Tools, sessions, sandboxes, and model adapters are all plugins; the agent main loop itself can also be swapped out
- Check Node before installing: `engines.node` requires `>=24.9.0`; the `^20.19 || >=22` in older tutorials is outdated
- Configuration stacks in four layers from bundle to `--patch`, replacing whole values line by line with no deep merge
- Sandbox permissions have three levels: `read-only`, `workspace-write`, and `danger-full-access`

</QuickTake>

## What it actually handles

An agent is a model plus a harness. dsh doesn't touch the model half.

It handles the layer that lets the model read and write files, run commands, be constrained by permissions, and leave an audit trail of calls.

Compared with web-based chat, the difference is where the actions take place.

Web chat only lets you upload attachments, and intermediate steps are invisible. dsh operates directly in the directory you specify, and every tool call and return is written to the session log so you can inspect it later.

Under the hood is the Cordis plugin framework; the author wrote a paper explaining the design.

For me, only one point matters: there is no privileged core; all capability registrations are reversible side effects.

When a plugin is unloaded, its tools, listeners, and timers are cleaned up together.

That's why you can swap implementations without forking.

## Check the Node version first

On npm, `@deepseek-ai/dsh` requires `engines.node` to be `>=24.9.0`.

Several introductory articles currently circulating say `^20.19 || >=22`, but that's from an older version. Follow them and startup will fail.

```bash
node -v            # 需要 v24.9.0 及以上
npx @deepseek-ai/dsh web
```

It listens on `http://127.0.0.1:3080` by default, and launching it locally opens the browser automatically. Two commonly used options:

```bash
npx @deepseek-ai/dsh web --no-open      # 只起服务，不开浏览器
npx @deepseek-ai/dsh web --port 8080    # 换端口
```

`--port` is a web app option and must come after the launcher options. If you put it first, the launcher treats it as its own option and reports an unknown argument.

After the server is up, there are still two steps.

In Settings, under “Model”, enter your DeepSeek Open Platform API key; it takes effect on save, no restart needed. Then add the project directory from which you started `dsh` as a workspace and select it. Until you do, the session input box is grayed out.

It also supports other providers and custom OpenAI-compatible endpoints.

## A plugin is just an apply function

The minimal plugin from the official docs has no other conventions:

```ts
import type { Context } from '@deepseek-ai/cordis'

export const name = 'hello-plugin'

export function apply(ctx: Context) {
  console.log('[hello-plugin] plugin loaded!')
}
```

`apply(ctx)` is the lifecycle entry point, and all capabilities are registered through `ctx`.

Everything you register is tied to the plugin.

Tools, event listeners, and timers are cleaned up automatically on unload, so you don't need to write `removeListener` by hand. For external resources such as network connections, hand over a disposer with `ctx.effect()`.

Remember these four common locations.

Tools live on `ctx.tools`; session history lives on `ctx.sessions`, which is an append-only event log; the sandbox and permissions live on `ctx.sandbox`; and the main loop lives on `ctx.agentLoop`.

The fact that the main loop can be swapped out is what distinguishes it from most harnesses.

In other frameworks, the loop is fixed and extensions can only hook around it. Here the loop itself is an implementation from the `agent-loop` package; replacing it means replacing the execution semantics.

## Configuration stacks in layers

`$DSH_HOME` defaults to `~/.dsh`.

Each profile is a directory under `$DSH_HOME/profiles/<name>` containing only two things.

`package.json` records plugin dependencies and the effective order of `dsh.profile.bundles`, while `cordis.patch.yml` is your patch layer.

The final configuration is stacked in this order; later layers replace earlier ones line by line with whole values, with no deep merge:

1. The patch from each bundle in `dsh.profile.bundles`
2. The profile's own `cordis.patch.yml`
3. The home-level `$DSH_HOME/cordis.patch.yml`, shared by all profiles
4. Each `--patch <file>` on the command line

<Figure src="https://img.lixu.dev/rest/2026/12/rYndkPk.png" alt="dsh configuration layering order: four layers—bundle patch, profile, home, command line—with each later layer replacing the previous one line by line with whole values" caption="Four-layer stacking order: each later layer replaces the previous one line by line with whole values, with no deep merge" />

If a config change doesn't take effect, first look at the resulting stacked tree:

```bash
dsh --profile web --dump-config                   # 含自己所有补丁层
dsh --profile web --dump-default-config           # 只含内置 bundle 层
```

The output marks which file each line came from and which overlay changed it. Patch targets that didn't match are printed to stderr.

One more thing that's easy to forget: config files are hot-reloaded only when `dsh-hmr` is enabled; otherwise you have to restart after changing them.

## Four ways to run it

<StepTabs :labels="['Web UI', 'headless', 'SDK', 'ACP']">

<template #step0>

The most intuitive one: `dsh web` starts the server, and tool calls and results unfold step by step in the UI.

</template>

<template #step1>

For scripts and CI: `dsh --profile headless "跑测试"`.

It prints only the final answer to stdout; reasoning deltas go to stderr. Exit code `0` means completion and non-zero means failure, and it doesn't bind a port.

</template>

<template #step2>

Embed it in your own program: `dsh --profile sdk`, JSON-RPC over stdio.

</template>

<template #step3>

Editors and other automation clients generally connect via `--profile acp`.

</template>

</StepTabs>

## Adding your own tool

A tool's type is `ToolDefinition`.

`name`, `description`, and `parameters` are shown to the model; `output` declares the output JSON Schema; and `execute` does the work.

When assembling requests, the registry takes values by whitelist. Host fields such as `output`, `execute`, and `timeoutMs` won't enter the request, so that's safe.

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

`inject: ['tools']` declares the dependency. Cordis waits until the `tools` service is ready before running `apply`, so you don't need to check for null yourself.

## There are only three permission levels

Subprocess execution is governed by a file-effect policy: `read-only` allows reading only, `workspace-write` allows writing only within the session workspace, and `danger-full-access` imposes no file restrictions.

A single call rejected by the policy can go through a one-time privileged retry approved by the user. The approval applies only to that call.

The official security note is blunt: sandboxes, approvals, and permission controls reduce risk, but they don't guarantee isolation and can't prevent damage.

It's recommended to run it in a disposable VM or container and grant only the minimum permissions required.

## A few places where people get stuck

Node version mismatch is number one: the `>=24.9.0` requirement mentioned above. If the session input box is gray, you haven't selected a workspace.

If config changes have no effect, it's most likely because HMR isn't enabled; restart first. If it's still wrong, use `--dump-config` to inspect the stacked result.

If you change only one config item and other items in the same block disappear, that's because the patch replaces the entire `config` line by line with whole values; you need to write out the whole line.

If startup fails and only says a plugin didn't start, check `$DSH_HOME/logs/startup-<时间戳>.log`, which lists the failed plugins and the original stack traces.

If `--port` reports an unknown argument, it's in the wrong position; write it as `dsh --profile web --port 8080`.

## Related Reading

- [AI Agent Skills Primer: From Concept to Runnable Skill Packages](/en/ai/agentSkills): dsh skills are also plugins, so understanding the `SKILL.md` loading mechanism first makes it easier to get started
- [Hermes Agent: A Self-Hostable Open-Source AI Agent](/en/ai/hermesAgent): Another self-hosted harness, with a persistent gateway where skills accumulate through tasks
- [OpenClaw Open-Source AI Assistant Deployment Guide](/en/ai/openclaw): A deployment model for connecting agents to messaging platforms

## References

- Repository: <https://github.com/deepseek-ai/deepseek-harness>
- Documentation: <https://deepseek-harness.github.io/deepseek-harness/>
- Security notes: `SAFETY.zh.md` in the repository root
- Cordis design paper: <https://arxiv.org/abs/2608.25512>