---
isTimeLine: true
title: "DeepSeek Harness (dsh): A framework that makes even the agent main loop a plugin"
description: DeepSeek Harness (dsh) places the tool registry, sessions, sandbox, and agent main loop in the plugin layer. Covers its Node version requirements, startup and configuration, profile override order, how to write ToolDefinition, the three sandbox tiers, and how to troubleshoot configs that don't take effect and port argument errors.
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
translatedFrom: 54fd3c2106d90e85
---
# DeepSeek Harness (dsh): A Framework That Makes the Agent Main Loop a Plugin Too

When you want to add your own tool to a local agent, you often get stuck at the same point.

The tool registry and main loop are baked into the framework. You can't change them, so you either fork or wait for upstream to merge your changes.

DeepSeek Harness (command name `dsh`, open-sourced by DeepSeek AI under the MIT license) moves these into the configuration layer.

Tools, sessions, sandboxes, and model adapters are all plugins, and the agent main loop itself is swappable.

Below is the order you'll encounter during installation: version, startup, how configuration layers, and how to write plugins.

The version referenced here is `@deepseek-ai/dsh` 0.2.2-rc.1 on npm. It's officially labeled a developer preview, so interfaces will change.

<QuickTake>

- Tools, sessions, sandboxes, and model adapters are all plugins, and the agent main loop itself is swappable
- Check Node before installing: `engines.node` requires `>=24.9.0`; the `^20.19 || >=22` written in older tutorials is outdated
- Configuration stacks in four layers from bundles to `--patch`, replacing whole values line by line with no deep merge
- Three sandbox permission levels: `read-only`, `workspace-write`, `danger-full-access`

</QuickTake>

## What It Actually Manages

An agent equals a model plus a harness. dsh doesn't touch the model half.

It manages the layer that lets the model read and write files, run commands, be constrained by permissions, and leave an audit trail for calls.

Compared with web-based chat, the difference is where it lands.

Web chat only lets you upload attachments, and the intermediate steps are invisible. dsh operates directly on the directory you specify. Every tool call and return value is written to the session log, so you can review it afterward.

Under the hood is the Cordis plugin framework. The author wrote a paper on the design philosophy.

For me, only one point matters: there is no privileged kernel. All capability registrations are revocable side effects.

When a plugin is unloaded, its tools, listeners, and timers are cleaned up together.

That's why you can swap implementations without forking.

## Check the Node Version First

On npm, `@deepseek-ai/dsh` requires `engines.node` to be `>=24.9.0`.

Several introductory articles currently circulating say `^20.19 || >=22`, but that was the requirement for an older version. Follow them and startup will fail.

```bash
node -v            # 需要 v24.9.0 及以上
npx @deepseek-ai/dsh web
```

By default it listens on `http://127.0.0.1:3080`, and starting it locally opens the browser automatically. Two commonly used arguments:

```bash
npx @deepseek-ai/dsh web --no-open      # 只起服务，不开浏览器
npx @deepseek-ai/dsh web --port 8080    # 换端口
```

`--port` is a web app argument, so it must come after the launcher arguments. If you put it first, the launcher treats it as its own option and reports an unknown argument.

There are still two more steps after the service is up.

In Settings under "Models", enter your DeepSeek Open Platform API Key. Saving takes effect immediately without a restart. Then add the project directory where you started `dsh` to the workspace and select it. Until it's selected, the session input box is grayed out.

It also supports other providers and custom OpenAI-compatible endpoints.

## A Plugin Is Just an apply Function

The official minimal plugin has no other conventions:

```ts
import type { Context } from '@deepseek-ai/cordis'

export const name = 'hello-plugin'

export function apply(ctx: Context) {
  console.log('[hello-plugin] plugin loaded!')
}
```

`apply(ctx)` is the lifecycle entry point, and capabilities are all registered through `ctx`.

Whatever you register follows the plugin.

Tools, event listeners, and timers are cleaned up automatically on unload, so you don't need to manually write `removeListener`. For external resources such as network connections, use `ctx.effect()` to hand over a disposer.

Remember these four common locations.

Tools live in `ctx.tools`, and session history lives in `ctx.sessions`, which is an append-only event log. The sandbox and permissions live in `ctx.sandbox`, and the main loop lives in `ctx.agentLoop`.

The fact that the main loop is swappable is what sets it apart from most harnesses.

In other frameworks, the loop is fixed and extensions can only hang off the outside. Here, the loop itself is one implementation of the `agent-loop` package, so replacing it means replacing a whole set of execution semantics.

## Configuration Is Layered On Top

`$DSH_HOME` defaults to `~/.dsh`.

Each profile is a directory under `$DSH_HOME/profiles/<name>`, and it contains only two things.

`package.json` records plugin dependencies and the order in which `dsh.profile.bundles` take effect, while `cordis.patch.yml` is your patch layer.

The final configuration layers in this order. Later layers replace earlier ones line by line with whole values, with no deep merge:

1. The patch from each bundle in `dsh.profile.bundles`
2. The profile's own `cordis.patch.yml`
3. The home-level `$DSH_HOME/cordis.patch.yml`, shared by all profiles
4. Each `--patch <file>` on the command line

<Figure src="https://img.lixu.dev/rest/2026/12/rYndkPk.png" alt="dsh configuration layering order: bundle patch, profile, home, and command line, with each later layer replacing the previous one line by line with whole values" caption="Four-layer stacking order: each later layer replaces the previous one line by line with whole values, with no deep merge" />

If configuration changes don't take effect, first inspect the resulting tree:

```bash
dsh --profile web --dump-config                   # 含自己所有补丁层
dsh --profile web --dump-default-config           # 只含内置 bundle 层
```

The output marks which file each line came from and which overlay modified it. Patch targets that don't match are printed to stderr.

One more thing that's easy to forget: configuration files are hot-reloaded only when `dsh-hmr` is enabled. Otherwise, you need to restart after changing them.

## Four Ways to Run

<StepTabs :labels="['Web UI', 'headless', 'SDK', 'ACP']">

<template #step0>

The most intuitive one: `dsh web` starts the service, and tool calls and results expand step by step in the interface.

</template>

<template #step1>

For scripts and CI: `dsh --profile headless "run tests"`.

Only the final answer is printed to stdout, reasoning deltas go to stderr, exit code `0` means completion and non-zero means failure, and no port is opened.

</template>

<template #step2>

To embed it in your own program: `dsh --profile sdk`, JSON-RPC over stdio.

</template>

<template #step3>

Editors and other automation clients generally connect via `--profile acp`.

</template>

</StepTabs>

## Add Your Own Tool

The tool type is `ToolDefinition`.

`name`, `description`, and `parameters` are shown to the model, `output` declares the JSON Schema for the output, and `execute` does the work.

When assembling a request, the registry takes values by whitelist. Host fields such as `output`, `execute`, and `timeoutMs` won't enter the request, so you can rest easy on that point.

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

`inject: ['tools']` declares the dependency. Cordis waits for the `tools` service to be ready before calling `apply`, so you don't need to check for null yourself.

## Only Three Permission Levels

Subprocess execution is constrained by a set of file effect policies: `read-only` can only read, `workspace-write` can only write to the session workspace, and `danger-full-access` imposes no file restrictions.

A single call denied by policy can be retried with one-time elevated permission approved by the user. The approval applies only to that call.

The official security note is very direct: sandboxes, approvals, and permission controls reduce risk, but they do not guarantee isolation and cannot prevent harm.

It's recommended to run it in a disposable VM or container and grant only the minimum necessary permissions.

## Common Stumbling Blocks

A Node version mismatch is the first one, namely the `>=24.9.0` requirement above. A grayed-out session input box means no workspace has been selected.

If configuration changes have no effect, it's most likely because HMR isn't enabled. Restart first. If it's still wrong, use `--dump-config` to see the overlay result.

If you change one configuration item and other items in the same block disappear, it's because a patch replaces the entire `config` as a whole value on that line. You need to write out the full line.

If startup fails and only says that some plugin didn't start, check `$DSH_HOME/logs/startup-<timestamp>.log`, which lists the failed plugins and the original stack traces.

If `--port` reports an unknown argument, it's in the wrong position. Write it as `dsh --profile web --port 8080`.

## Related Reading

- [AI Agent Skills Primer: From Concept to a Runnable Skill Package](/en/ai/agentSkills): dsh skills are plugins too; understand the `SKILL.md` loading mechanism first for an easier start
- [Hermes Agent: A Self-Hostable Open-Source AI Agent](/en/ai/hermesAgent): another self-hosted harness, with a persistent gateway, where skills accumulate from tasks
- [OpenClaw Open-Source AI Assistant Deployment Guide](/en/ai/openclaw): how to deploy an agent connected to messaging platforms

## References

- Repository: <https://github.com/deepseek-ai/deepseek-harness>
- Documentation: <https://deepseek-harness.github.io/deepseek-harness/>
- Security notes: `SAFETY.zh.md` in the repository root
- Cordis design paper: <https://arxiv.org/abs/2608.25512>