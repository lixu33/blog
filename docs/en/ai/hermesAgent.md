---
isTimeLine: true
title: "Hermes Agent: A Self-Hostable Open-Source AI Agent"
description: Hermes Agent is an MIT-licensed open-source agent from Nous Research that turns task processes into reusable skill files and stays online long-term in a messaging gateway. It covers memory and retrieval, cron scheduling, sub-agents, and other mechanisms, plus installation, model configuration, platform integration, Docker and VPS deployment steps, and cost estimates.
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
- AI Applications
head:
  - - meta
    - name: keywords
      content: Hermes Agent,Hermes Agent Tutorial,Hermes Agent Installation,AI agent,AI Agent,Open-source AI,Self-evolution,Persistent memory,Skills,Automation,Nous Research,Messaging Bot,Self-hosted,Message Gateway,cron
translatedFrom: 8551ff1298fa90f8
---
# Hermes Agent: A Self-Hostable Open-Source AI Agent

If you want an assistant on your server that can proactively send messages, run commands, and still remember what you discussed last month, the usual approach is to assemble your own bot framework.

Then you add scheduled tasks, logging, and a memory store, and the setup becomes increasingly fragmented.

Hermes Agent (by Nous Research, MIT licensed) bundles these pieces into a single process.

The messaging gateway connects to platforms, the model layer can switch providers, the tool layer performs real actions, and skills and memory are persisted to disk.

Below is a walkthrough covering components, installation, model and platform configuration, scheduling, deployment, and cost.

<QuickTake>

- A gateway process plus a data directory (`~/.hermes`) is the entire state; backup and migration just mean moving this directory
- Models and platforms are just configuration: `hermes model` switches models, and `hermes gateway setup` connects platforms
- It can execute shell commands and read/write files, so you must define permission boundaries yourself; start by running it on an isolated machine or in a container

</QuickTake>

## What It Is

Hermes Agent is a self-hosted agent runtime.

It can run locally, on a VPS, in Docker, on an SSH target machine, or in a serverless sandbox.

Compared with web-based chat products, I think the differences come down to three areas.

- State beyond the session: conversation history, extracted preferences, and task results are all written to local storage and can be recalled in a new session
- Tools: terminal commands, file I/O, browser operations, web scraping, and code execution all live in the same reasoning loop
- Processes can be captured: after completing a complex task, organize the steps into a `SKILL.md` and execute it directly as a skill next time

<Diagram name="hermes-parts" caption="Relationships among the six components: the Gateway connects to messaging platforms, while the other five live in the same process" />

<LayerStack :labels="['Gateway', 'Model layer', 'Tool layer', 'Memory', 'Skill library', 'Scheduling']" hint="Click a component to see what it does">

<template #layer0>

Connects to messaging platforms and maintains sessions and delivery.

</template>

<template #layer1>

Calls the selected provider, with support for switching and fallback.

</template>

<template #layer2>

Performs actual actions such as terminal, file, browser, and search operations.

</template>

<template #layer3>

Session storage, full-text search, and user profiles.

</template>

<template #layer4>

A directory of `SKILL.md` files loaded on demand.

</template>

<template #layer5>

Cron jobs, with results delivered to the specified platform.

</template>

</LayerStack>

## Installation

Linux, macOS, WSL2, and Termux use the same one-line command:

```bash
curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash
source ~/.bashrc   # 或 ~/.zshrc
```

Windows uses PowerShell:

```powershell
iex (irm https://hermes-agent.nousresearch.com/install.ps1)
```

macOS and Windows also have desktop installers that include both the CLI and a graphical interface.

After installation, do only one thing first: get a clean conversation working.

```bash
hermes setup    # 交互式向导：选供应商、填 API Key
hermes          # 进入对话
```

If it won't start or the chat errors, check `hermes doctor` first.

Don't rush to layer on gateway, cron, and plugins; the smaller the troubleshooting surface, the easier it is to pinpoint issues.

## Switching Models

Models are configuration, not a binding.

`hermes model` interactively selects the provider and model.

For a single call, you can also specify them with `-m` / `--provider`:

```bash
hermes -m <model> --provider <provider>
hermes status           # 看当前模型、provider、各部件状态
hermes fallback         # 主模型失败时的备用供应商
```

Supported providers include Nous Portal, OpenRouter, OpenAI, Anthropic, DeepSeek, z.ai/GLM, Kimi, and MiniMax.

Any OpenAI-compatible endpoint can also be connected.

For local inference, use Ollama, vLLM, or SGLang; just point the base URL at it.

Tiering model selection by task is more cost-effective.

Use cheaper models for high-frequency, lightweight tasks, stronger models for long-chain reasoning, and keep privacy-sensitive tasks on local models.

## Connecting Messaging Platforms

```bash
hermes gateway setup
```

Select a platform when prompted.

Telegram, Discord, Slack, WhatsApp, Signal, Feishu, DingTalk, and WeCom are all supported.

The wizard guides you through creating a bot, entering the token, and getting the chat ID.

Once configured, the same gateway process can connect to multiple platforms at once and share the same memory and persona settings.

A few practical gotchas:

- Choose between long polling and webhooks: use long polling locally or behind NAT, and use webhooks only when you have a public domain
- Restrict trigger scope in group chats: otherwise it responds to every message, burning tokens and being noisy
- Set up the allowlist first: only you should be able to DM it

## Scheduled Tasks and Parallelism

The built-in cron scheduler lets you describe the task and delivery target in natural language:

```bash
# 每天早上 8 点把日程摘要发到 Telegram
hermes cron add "每天早上8点发送当日日程摘要" --deliver telegram

# 每周五备份并汇报
hermes cron add "每周五17点执行服务器备份并汇报结果" --deliver slack

hermes cron list
hermes cron runs <job>     # 看历史执行记录
```

When a task fails, check `hermes cron doctor` and `hermes cron incidents`.

Then cross-check with `hermes cron status` to confirm the scheduler is running.

When work needs to be split in parallel, you can spawn isolated subagents to handle each part.

For multi-step pipelines, use `execute_code` to merge several tool calls into a single programmatic execution.

This avoids feeding context back at every step.

Cron is good for daily reports, inspections, backups, and scheduled scraping.

Subagents are good for independent parallel investigations.

execute_code is good for deterministic workflows that need to loop over tool calls multiple times.

## Deployment Forms

### VPS

```bash
# 装完直接以前台方式验证，再交给 systemd 或 tmux 常驻
hermes gateway start
```

A 2 GB RAM machine is enough to run the gateway plus a small number of cron jobs.

Leave extra memory for browser automation.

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

All data lives in `/root/.hermes`, so rebuilding the container does not lose memory or skills.

Pass API keys in via environment variables or a mounted config; do not bake them into the image layer.

### Other Backends

Besides local execution, it can also run commands on other backends.

With SSH, the gateway runs locally and commands execute on the remote machine.

Singularity is for HPC clusters.

Serverless platforms such as Modal and Daytona sleep when idle and wake on demand.

Vercel Sandbox is a cloud development environment.

## Cost

The software itself is free; the cost is in models and hosting.

Running locally or on your own host: $0.

A basic VPS is about $5 per month.

Serverless sleeps when idle, so it is close to $0.

With pay-as-you-go APIs, models like DeepSeek and GLM cost about $1-20 per month; primarily using high-end models can reach $20-100+.

Three ways to save money: tier model selection by task, run inference locally where possible, and set cron frequency based on actual need.

Don't poll at minute-level intervals.

## Security Boundaries

It executes real commands under your account; assess risk with that assumption.

Command approval: dangerous operations (deletion, writes to sensitive paths, privilege escalation) require confirmation by default; an allowlist can reduce repeated confirmations.

Container isolation: put uncertain automation in a container and mount only the directories it needs.

Least-privilege credentials: use dedicated, least-privilege credentials for API keys and SSH keys; do not reuse your main account.

Auditing: regularly review session history and cron execution records to confirm there are no out-of-bounds actions.

## Common Issues

| Symptom | Common cause |
|---|---|
| `hermes` not found after installation | Shell not reloaded; PATH not updated |
| Chat returns 401 / 404 | API key or base URL misconfigured; check with `hermes status` |
| Gateway receives no messages | Wrong choice between long polling and webhook mode, or expired platform token |
| Cron not running | Scheduler not started; check `hermes cron status` |
| Context keeps growing | Long task not converging; switch to subagents or split into segments with `execute_code` |
| Replies truncated on mobile | Platform per-message length limit; send long output as a file |

## Related Reading

- [Getting started with Hermes Agent: Skills and scheduled tasks](/en/ai/hermesAgentGuide): how to write skills and schedule cron jobs after installation
- [OpenClaw open-source AI assistant deployment guide](/en/ai/openclaw): another implementation of a similar self-hosted assistant
- [Introduction to AI Agent Skills: from concepts to runnable skill packages](/en/ai/agentSkills): add reusable skills to agents

## References

- [Hermes Agent official documentation](https://hermes-agent.nousresearch.com/docs)
- [Hermes Agent official website](https://hermes-agent.nousresearch.com)
- [GitHub repository](https://github.com/NousResearch/hermes-agent)
- [Nous Research](https://nousresearch.com)