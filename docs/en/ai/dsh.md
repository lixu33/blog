---
isTimeLine: true
title: "dsh Customization: Plugins, Configuration, and Sandbox"
description: Starting from Node 20 startup failures, "--port" being reported as an unknown argument, and patches overwriting the entire config block, this post covers dsh's Node 24.9 requirement, the plugin apply lifecycle, four-layer config merging, ToolDefinition registration, and the boundaries of the three sandbox tiers.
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
    content: DeepSeek Harness,dsh,AI Agent,Agent Framework,Cordis,Plugin,profile,Sandbox,headless,ToolDefinition,DeepSeek
translatedFrom: b20193509ad0c6e9
---
# dsh Customization: Plugins, Configuration, and Sandbox

In a Node 20 environment, following an introductory article to run `npx @deepseek-ai/dsh web`, the process exits before it starts listening: `@deepseek-ai/dsh` on npm declares `engines.node` as `>=24.9.0`, while several circulating introductory articles still say `^20.19 || >=22`. After switching to Node 24.9, `dsh --port 8080 web` reports an unknown argument, because `--port` must come after the launcher arguments.

When editing `cordis.patch.yml`, changing just one config item overwrote the other items in the same block, because the patch replaces the entire `config` by whole-value line replacement. These scenarios all point to the same thing: dsh separates the launcher, profile, and plugin capabilities into different layers, each with its own arguments and replacement rules.

DeepSeek Harness (command name `dsh`, open-sourced by DeepSeek AI under the MIT license) puts the tool registry, sessions, sandbox, and model adapters into the plugin layer. To add your own tool to a local agent, you no longer need to fork the framework or wait for an upstream merge—and the agent main loop itself can also be replaced.

<QuickTake>

- Tools, sessions, sandbox, and model adapters are all plugins; the agent main loop itself can also be replaced
- Check Node before installing: `engines.node` requires `>=24.9.0`; the `^20.19 || >=22` in old tutorials is outdated
- Configuration stacks in four layers, from bundles to `--patch`, replacing whole values by line with no deep merge
- Three sandbox permission levels: `read-only`, `workspace-write`, `danger-full-access`

</QuickTake>

## From Node 24.9: Startup and Workspace

The version is based on `@deepseek-ai/dsh` 0.2.2-rc.1 on npm; it is officially labeled a developer preview, so interfaces will change. `engines.node` requires `>=24.9.0`; the `^20.19 || >=22` written in several currently circulating introductory articles is the requirement for older versions, and following it will fail at startup. Confirm the version before starting the service:

```bash
node -v            # 需要 v24.9.0 及以上
npx @deepseek-ai/dsh web
```

By default, it listens on `http://127.0.0.1:3080`, and starting it locally automatically opens a browser. `--no-open` starts the service without opening a browser; `--port 8080` changes the port, but `--port` is a web app argument and must come after the launcher arguments, as in `dsh --profile web --port 8080`. If placed before them, the launcher treats it as its own option and reports an unknown argument.

```bash
npx @deepseek-ai/dsh web --no-open      # 只起服务，不开浏览器
npx @deepseek-ai/dsh web --port 8080    # 换端口
```

Two steps remain after the service starts: enter the DeepSeek Open Platform API Key under "Model" in settings, which takes effect on save without a restart; then add the project directory from which `dsh` was started to the workspace and select it—before selecting, the session input box is grayed out. It also connects to other providers and custom OpenAI-compatible endpoints.

## A Plugin Is Just an apply Function

```ts
import type { Context } from '@deepseek-ai/cordis'

export const name = 'hello-plugin'

export function apply(ctx: Context) {
  console.log('[hello-plugin] plugin loaded!')
}
```

`apply(ctx)` is the lifecycle entry point. The official minimal plugin has no other conventions and only exports the two symbols `name` and `apply`. All capabilities are registered from `ctx`, and anything registered follows the plugin: tools, event listeners, and timers are automatically cleaned up on unload, so you do not need to write `removeListener` by hand. For external resources such as network connections, hand over a disposer with `ctx.effect()`.

Underneath is the Cordis plugin framework, and the author wrote a paper explaining its design. In practice, only one point matters: there is no privileged kernel. All capability registrations are revocable side effects and are cleaned up together when the plugin unloads; that is why replacing an implementation does not require a fork.

Distinguish the four commonly used locations: tools are registered on `ctx.tools`; session history is an append-only event log in `ctx.sessions`; the sandbox and permissions are on `ctx.sandbox`; and the main loop is on `ctx.agentLoop`. The fact that the main loop can be replaced is what separates it from most harnesses: in other frameworks the loop is fixed and extensions can only hang outside the loop; here the loop itself is an implementation in the `agent-loop` package, so replacing it means replacing the entire execution semantics.

When a plugin fails to load, the error often only says that some plugin did not start; the real cause is in `$DSH_HOME/logs/startup-<时间戳>.log`, which lists the failed plugins and the original stack trace.

## Four Configuration Layers: Replacement by Line

`$DSH_HOME` defaults to `~/.dsh`. Each profile is a directory under `$DSH_HOME/profiles/<name>` containing only two things: `package.json` records plugin dependencies and the effective order of `dsh.profile.bundles`, while `cordis.patch.yml` is the patch layer. The final configuration stacks in the following order, with each later layer replacing the earlier ones by whole value per line and without deep merging:

- The patch of each bundle in `dsh.profile.bundles`
- The profile's own `cordis.patch.yml`
- The home-level `$DSH_HOME/cordis.patch.yml`, shared by all profiles
- Each `--patch <file>` on the command line

<Diagram name="dsh-layers" caption="Four-layer stacking order: each later layer replaces the previous one by whole value per line, with no deep merge" />

The easiest pitfall with this line-by-line whole-value replacement is changing only one config item and losing the other items in the same block: the patch replaces the entire `config` line, so that line must be written in full. Configuration files are also hot-reloaded only when `dsh-hmr` is enabled; otherwise you must restart after changes. If restarting does not help, use `--dump-config` to inspect the resulting merged tree:

```bash
dsh --profile web --dump-config                   # 含自己所有补丁层
dsh --profile web --dump-default-config           # 只含内置 bundle 层
```

The output marks which file each line comes from and which overlay modified it; patch targets that did not match are written to stderr. `--dump-default-config`, by contrast, outputs only the built-in bundle layer.

## Four Ways to Run: Web, headless, SDK, ACP

The same core exposes four entry points by integration mode, differing in output form and whether the process stays resident. In the four tabs, the first two are common forms for local and CI use, while the latter two are for programs or editors.

<StepTabs :labels="['Web UI', 'headless', 'SDK', 'ACP']">

<template #step0>

The most intuitive form: `dsh web` starts the service, and tool calls and results expand step by step in the UI.

</template>

<template #step1>

For scripts and CI: `dsh --profile headless "run tests"`. Only the final answer is printed to stdout, reasoning deltas go to stderr, exit code `0` means completion and non-zero means failure, and no port is opened.

</template>

<template #step2>

Embed it in your own program: `dsh --profile sdk`. It communicates with the host via JSON-RPC over stdio.

</template>

<template #step3>

Editors and other automation clients generally connect via `--profile acp`.

</template>

</StepTabs>

## Adding Tools: ToolDefinition and inject

A tool's type is `ToolDefinition`: `name`, `description`, and `parameters` are shown to the model; `output` declares the JSON Schema for the output; and `execute` does the work. When the registry assembles a request, it selects fields by whitelist, so host fields such as `output`, `execute`, and `timeoutMs` will not enter the request—you can rest assured about that.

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

`inject: ['tools']` declares the dependency; Cordis waits for the `tools` service to be ready before executing `apply`, so no manual null checks are needed. Tools are registered on `ctx.tools`, and dependency declarations use the same Cordis service injection.

## Three Permission Tiers: Sandboxing Doesn't Guarantee Isolation

Subprocess execution is governed by a file-effect policy: `read-only` allows reads only, `workspace-write` restricts writes to the session workspace, and `danger-full-access` imposes no file restrictions. A single call rejected by the policy can be retried once with elevated permissions after user approval, and that approval applies only to that call.

The official security documentation puts it bluntly: sandboxing, approvals, and permission controls reduce risk, but they don't guarantee isolation and won't prevent harm. It recommends running in a disposable VM or container and granting only the minimum permissions required.

## Related Reading

- [Agent Skills: The Gap in a SKILL.md](/en/ai/agentSkills): skills in dsh are likewise plugins; understanding the `SKILL.md` loading mechanism first will make it easier to get started
- [Hermes: A Single-Process Agent](/en/ai/hermesAgent): another self-hosted harness, with a persistent gateway, where skills are distilled from tasks
- [OpenClaw: Messages, Memory & Permissions](/en/ai/openclaw): a deployment model that connects the agent to a messaging platform

## References

- Repository: <https://github.com/deepseek-ai/deepseek-harness>
- Documentation: <https://deepseek-harness.github.io/deepseek-harness/>
- Security notes: `SAFETY.zh.md` in the repository root
- Cordis design paper: <https://arxiv.org/abs/2608.25512>