---
isTimeLine: true
title: "Hermes Agent: A Self-Hostable Open-Source AI Agent"
description: Hermes Agent is an MIT-licensed agent open-sourced by Nous Research that turns task processes into reusable skill files and stays persistently online in messaging gateways. It covers memory and retrieval, cron scheduling, sub-agents, plus installation, model configuration, platform integration, Docker and VPS deployment steps, and cost estimates.
date: 2026-08-01
updated: 2026-12-26
tags:
- AI Agent
- Open-source tools
- Self-Evolution
- Personal assistant
categories:
- Artificial Intelligence
- AI
- Artificial intelligence applications
head:
  - - meta
    - name: keywords
      content: Hermes Agent,AI Agent,AI Agent,Open-source AI,Self-Evolution,Persistent Memory,Skills,Automation,Nous Research,Messaging Bot,Self-hosted,Message Gateway,cron
translatedFrom: 7e33d996d5b24593
---
# Hermes Agent: A Self-Hostable Open-Source AI Agent

If you want an assistant on a server that can proactively send messages, run commands, and still remember what you talked about last month, the usual approach is to assemble your own bot framework.

Then add scheduled tasks, logging, and a memory store—and the more pieces you add, the more scattered it becomes.

Hermes Agent (from Nous Research, MIT licensed) bundles these pieces into a single process.

The messaging gateway connects to platforms, the model layer lets you switch providers, the tool layer performs actual operations, and skills and memory are persisted to disk.

Below is a walkthrough of the components, installation, model and platform configuration, scheduling, deployment, and cost.

<QuickTake>

- One gateway process plus one data directory (`~/.hermes`) is the entire state; backup and migration only require moving this directory
- Models and platforms are just configuration items: `hermes model` switches models, and `hermes gateway setup` connects platforms
- It can execute shell commands and read/write files, so you have to define the permission boundaries yourself; run it on a dedicated machine or in a container first

</QuickTake>

## What it is

Hermes Agent is a self-hosted agent runtime.

It can run locally, on a VPS, in Docker, on an SSH target machine, or in a serverless sandbox.

Compared with web-based chat products, I think the differences come down to three things.

- State beyond the session: conversation history, distilled preferences, and task results are all written to local storage and can be recalled when you switch sessions
- Tools: terminal commands, file reads/writes, browser operations, web scraping, and code execution all live in the same reasoning loop
- Processes can be captured: after completing a complex task, organize the steps into `SKILL.md` and execute them directly as a skill next time

<Figure src="https://img.lixu.dev/rest/2026/12/rWkdkPk.png" alt="Hermes Agent's six components: messaging platforms connect to the Gateway, which connects to the model layer, tool layer, memory, skill library, and scheduler" caption="Relationships among the six components: the Gateway connects to messaging platforms, and the other five components live in the same process" />

<LayerStack :labels="['Gateway', 'Model Layer', 'Tool Layer', 'Memory', 'Skill Library', 'Scheduler']" hint="Click a component to see what it is responsible for">

<template #layer0>

Connects to messaging platforms and maintains sessions and delivery.

</template>

<template #layer1>

Calls the selected provider, with switching and fallback support.

</template>

<template #layer2>

Performs actual actions such as terminal, files, browser, and search.

</template>

<template #layer3>

Session storage, full-text search, and user profiles.

</template>

<template #layer4>

An on-demand loaded directory of `SKILL.md` files.

</template>

<template #layer5>

cron jobs, with results delivered to the specified platform.

</template>

</LayerStack>

## Installation

Linux, macOS, WSL2, and Termux all use the same one-line command:

```bash
curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash
source ~/.bashrc   # 或 ~/.zshrc
```

Windows uses PowerShell:

```powershell
iex (irm https://hermes-agent.nousresearch.com/install.ps1)
```

macOS and Windows also have desktop installers, which install both the CLI and the graphical interface.

After installation, do just one thing first: get a clean conversation working.

```bash
hermes setup    # 交互式向导：选供应商、填 API Key
hermes          # 进入对话
```

If it won't start or the conversation errors out, check `hermes doctor` first.

Don't rush to layer on the gateway, cron, and plugins; the smaller the troubleshooting surface, the easier it is to locate the problem.

## Switching models

Models are a configuration item, not a binding relationship.

`hermes model` interactively selects a provider and model.

For a single invocation, you can also specify them with `-m` / `--provider`:

```bash
hermes -m <model> --provider <provider>
hermes status           # 看当前模型、provider、各部件状态
hermes fallback         # 主模型失败时的备用供应商
```

Supported providers include Nous Portal, OpenRouter, OpenAI, Anthropic, DeepSeek, z.ai/GLM, Kimi, and MiniMax.

Any OpenAI-compatible endpoint can also be connected.

For local inference, use Ollama, vLLM, or SGLang—just point the base URL at it.

Choosing models by task tier saves money.

Use cheaper models for frequent, lightweight tasks, stronger models for long-chain reasoning, and keep privacy-sensitive tasks on local models.

## Connecting messaging platforms

```bash
hermes gateway setup
```

Select a platform when prompted.

Telegram, Discord, Slack, WhatsApp, Signal, Feishu, DingTalk, and WeCom all work.

The wizard guides you through creating a bot, entering the token, and getting the chat ID.

Once configured, the same gateway process can connect to multiple platforms at once and share the same memory and persona settings.

A few practical pitfalls:

- Choose between long polling and webhook: use long polling locally or behind NAT, and webhook only when you have a public domain
- Restrict the trigger scope in group chats: otherwise it responds to every message, burning tokens and disturbing people
- Set up the allowlist first: the only person who should be able to DM it is you

## Scheduled tasks and parallelism

Built-in cron scheduler; describe tasks and delivery targets in natural language:

```bash
# 每天早上 8 点把日程摘要发到 Telegram
hermes cron add "每天早上8点发送当日日程摘要" --deliver telegram

# 每周五备份并汇报
hermes cron add "每周五17点执行服务器备份并汇报结果" --deliver slack

hermes cron list
hermes cron runs <job>     # 看历史执行记录
```

When a task fails, check `hermes cron doctor` and `hermes cron incidents`.

Then compare with `hermes cron status` to confirm the scheduler is running.

When you need to split work in parallel, you can spawn isolated subagents to handle each part.

For multi-step pipelines, `execute_code` can combine several tool calls into one programmatic execution.

That way you don't have to feed the context back at every step.

cron is suitable for daily reports, inspections, backups, and scheduled scraping.

subagents are suitable for multiple independent investigations.

execute_code is suitable for deterministic workflows that need to loop over tool calls many times.

## Deployment forms

### VPS

```bash
# 装完直接以前台方式验证，再交给 systemd 或 tmux 常驻
hermes gateway start
```

A machine with 2 GB of memory is enough to run the gateway plus a small number of cron jobs.

Browser automation needs extra memory.

### Docker

```dockerfile
FROM python:3.12-slim
RUN curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash
VOLUME ["/root/.hermes"]
WORKDIR /app
CMD ["hermes", "gateway", "start"]
```

```yaml
services:
  hermes:
    build: .
    volumes:
      - hermes-data:/root/.hermes
    restart: always
volumes:
  hermes-data:
```

All data lives in `/root/.hermes`, so rebuilding the container doesn't lose memory or skills.

To pass in API keys, use environment variables or mount a config; don't write them into the image layer.

### Other backends

Besides local, it can also run commands on other backends.

With SSH, the gateway is local and commands execute on the remote machine.

Singularity is aimed at HPC clusters.

Serverless platforms like Modal and Daytona sleep when idle and wake on demand.

Vercel Sandbox is a cloud development environment.

## Cost

The software itself is free; the cost is in models and hosting.

Running locally or on your own host: $0.

A basic VPS is about $5 a month.

Serverless sleeps when idle, so it's close to $0.

With pay-as-you-go APIs, DeepSeek, GLM, and the like cost $1-20 per month; heavy use of high-end models will reach $20-100+.

Three ways to save money: choose models by task tier, run inference locally when possible, and set cron frequency to what you actually need.

Don't poll at minute-level intervals.

## Security boundaries

It executes real commands under your account; assess risk on that premise.

Command approval: dangerous operations (deletion, writing to sensitive paths, privilege escalation) require confirmation by default, and allowlists can reduce repeated confirmations.

Container isolation: put uncertain automation in a container, and only mount the directories it needs.

Least-privilege credentials: use separate least-privilege credentials for API keys and SSH keys; don't reuse your main account.

Auditing: regularly review session history and cron execution records to confirm there are no out-of-bounds actions.

## Common issues reference

| Symptom | Common cause |
|---|---|
| `hermes` not found after installation | Shell not reloaded, PATH not updated |
| Conversation reports 401 / 404 | API key or base URL is misconfigured; `hermes status` can confirm |
| Gateway receives no messages | Wrong choice between long polling and webhook mode, or platform token expired |
| cron doesn't execute | Scheduler not started; check with `hermes cron status` |
| Context keeps growing | Long task isn't converging; use subagents or `execute_code` to split it into segments |
| Replies truncated on mobile | Platform per-message length limit; send long output as a file |

## Related reading

- [OpenClaw Open-Source AI Assistant Deployment Guide](/en/ai/openclaw): another implementation of a similar self-hosted assistant
- [AI Agent Skills Primer: From Concepts to Runnable Skill Packages](/en/ai/agentSkills): add reusable skills to agents

## References

- [Hermes Agent Official Documentation](https://hermes-agent.nousresearch.com/docs)
- [Hermes Agent Official Website](https://hermes-agent.nousresearch.com)
- [GitHub Repository](https://github.com/NousResearch/hermes-agent)
- [Nous Research](https://nousresearch.com)