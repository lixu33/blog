---
isTimeLine: true
title: "Hermes Agent: Self-Hostable Open-Source AI Agent"
description: Hermes Agent is an MIT-licensed agent open-sourced by Nous Research that turns task processes into reusable skill files and stays online long-term within a messaging gateway. The content covers mechanisms like memory and retrieval, cron scheduling, and sub-agents, along with installation, model configuration, platform integration, Docker and VPS deployment steps, and cost estimates.
date: 2026-08-01
updated: 2026-10-31
tags:
- AI Agent
- Open-source tools
- Self-Evolution
- Personal assistant
categories:
- Artificial Intelligence
- AI
- AI applications
head:
  - - meta
    - name: keywords
      content: Hermes Agent,AI Agent,AI Agent,Open-source AI,Self-evolution,Persistent Memory,Skills,Automation,Nous Research,Messaging Bot,Self-hosted,Messaging Gateway,cron
translatedFrom: 97e14415396e916f
---
# Hermes Agent: A Self-Hostable Open-Source AI Agent

If you want an assistant running on a server that can proactively send messages, run commands, and still remember what you talked about last month, the usual approach is to assemble your own bot framework and then bolt on scheduled jobs, logging, and a memory store—and the pieces get more scattered as you go. Hermes Agent (from Nous Research, MIT licensed) brings these parts into one process: a message gateway connects to platforms, the model layer can switch providers, the tool layer performs actual operations, and skills and memory are persisted to disk.

The sections below cover, in order: components, installation, model and platform configuration, scheduling and parallelism, deployment options, cost, and security boundaries.

<QuickTake>

- One gateway process + one data directory (`~/.hermes`) is the entire state; backup and migration only require moving this directory
- Models and platforms are both just configuration items: `hermes model` switches models, `hermes gateway setup` connects platforms
- You need to define permission boundaries yourself; it can execute shell commands and read/write files—start by running it on a separate machine or in a container

</QuickTake>

## 1. What It Is

Hermes Agent is a self-hosted agent runtime that can run locally, on a VPS, in Docker, on an SSH target machine, or in a serverless sandbox. Its differences from web-based chat products come down to three areas:

- **State beyond the session**: conversation history, distilled preferences, and task results are written to local storage and can be recalled across sessions
- **Tools**: terminal commands, file read/write, browser operations, web scraping, and code execution all run within the same reasoning loop
- **Workflows can be captured**: after completing a complex task, you can organize the steps into a `SKILL.md` skill and follow it directly next time

<Figure src="https://img.lixu.dev/rest/2026/12/rWkdkPk.png" alt="The six components of Hermes Agent: messaging platforms connect to the Gateway, which links the model layer, tool layer, memory, skill library, and scheduler" caption="How the six parts fit together: the Gateway connects to messaging platforms, and the other five live in the same process" />

<LayerStack :labels="['Gateway', 'Model layer', 'Tool layer', 'Memory', 'Skill library', 'Scheduler']" hint="Click a component to see what it does">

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

Session storage, full-text search, and user profile.

</template>

<template #layer4>

`SKILL.md` directories loaded on demand.

</template>

<template #layer5>

Cron jobs, with results delivered to the specified platform.

</template>

</LayerStack>

## 2. Installation

Linux / macOS / WSL2 / Termux:

```bash
curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash
source ~/.bashrc   # 或 ~/.zshrc
```

Windows (PowerShell):

```powershell
iex (irm https://hermes-agent.nousresearch.com/install.ps1)
```

macOS and Windows also have desktop installers; after installation you get both the CLI and a graphical interface.

After installation, do just one thing first: get a clean conversation working end to end.

```bash
hermes setup    # 交互式向导：选供应商、填 API Key
hermes          # 进入对话
```

If `hermes` fails to start or the conversation errors, check `hermes doctor` first; do not rush to layer on gateway, cron, and plugins. The smaller the troubleshooting surface, the easier it is to isolate the problem.

## 3. Model Configuration

Models are a configuration choice, not a binding. `hermes model` lets you interactively select a provider and model; you can also specify them per invocation with `-m` / `--provider`:

```bash
hermes -m <model> --provider <provider>
hermes status           # 看当前模型、provider、各部件状态
hermes fallback         # 主模型失败时的备用供应商
```

Supported options include Nous Portal, OpenRouter, OpenAI, Anthropic, DeepSeek, z.ai/GLM, Kimi, MiniMax, and any OpenAI-compatible endpoint. For local inference, use Ollama, vLLM, or SGLang by pointing the base URL there.

Tiering models by task saves money: use cheaper models for high-frequency lightweight tasks, stronger models for long-chain reasoning, and keep privacy-sensitive tasks on local models.

## 4. Connecting Messaging Platforms

```bash
hermes gateway setup
```

Select a platform when prompted (Telegram, Discord, Slack, WhatsApp, Signal, Feishu, DingTalk, WeCom, etc.); the wizard walks you through creating a bot, entering the token, and obtaining the chat ID. Once configured, the same gateway process can connect to multiple platforms at once, sharing the same memory and persona settings.

A few practical pitfalls:

- **Choose one: long polling or webhook**: use long polling locally or behind NAT; use a webhook only when you have a public domain
- **Restrict triggers in group chats**: otherwise it will respond to every message, burning tokens and annoying people
- **Set up the allowlist first**: only you should be able to DM it

## 5. Scheduled Tasks and Parallelism

A built-in cron scheduler lets you describe tasks and delivery targets in natural language:

```bash
# 每天早上 8 点把日程摘要发到 Telegram
hermes cron add "每天早上8点发送当日日程摘要" --deliver telegram

# 每周五备份并汇报
hermes cron add "每周五17点执行服务器备份并汇报结果" --deliver slack

hermes cron list
hermes cron runs <job>     # 看历史执行记录
```

If tasks fail, check `hermes cron doctor` and `hermes cron incidents`, and compare with `hermes cron status` to confirm the scheduler is running.

When you need to split work in parallel, you can spawn isolated subagents to handle each part; for multi-step pipelines, use `execute_code` to combine several tool calls into a single programmatic execution, avoiding feeding context back at every step.

| Capability | Use case |
|---|---|
| cron | Daily reports, health checks, backups, scheduled scraping |
| subagent | Independent parallel investigations |
| execute_code | Deterministic workflows involving repeated tool calls in loops |

## 6. Deployment Options

### 6.1 VPS

```bash
# 装完直接以前台方式验证，再交给 systemd 或 tmux 常驻
hermes gateway start
```

A machine with 2 GB of RAM is enough for the gateway plus a few cron jobs; browser automation needs extra memory.

### 6.2 Docker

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

All data is stored under `/root/.hermes`, so rebuilding the container does not lose memory or skills; to pass API keys in, use environment variables or a mounted config, not an image layer.

### 6.3 Other Backends

| Backend | Purpose |
|---|---|
| Local | Run directly on a laptop/desktop; simplest option |
| SSH | Gateway runs locally, commands execute on the remote machine |
| Singularity | HPC clusters |
| Modal / Daytona | Serverless with idle sleep and on-demand wake-up |
| Vercel Sandbox | Cloud development environment |

## 7. Cost

The software itself is free; costs come from models and hosting:

| Item | Monthly cost |
|---|---|
| Local / self-hosted machine | $0 |
| Basic VPS | about $5 |
| Serverless (idle sleep) | close to $0 |
| Metered API (DeepSeek, GLM, etc.) | $1-20 |
| Mainly high-end models | $20-100+ |

Three ways to reduce costs: tier model selection by task, keep inference local when it can be run locally, and set cron frequency according to actual need rather than minute-level polling.

## 8. Security Boundaries

It executes real commands under your account, so assess risk on that basis:

- **Command approval**: dangerous operations (deletion, writes to sensitive paths, privilege escalation) require confirmation by default; an allowlist can reduce repeated confirmations
- **Container isolation**: put uncertain automation in a container, mounting only the directories it needs
- **Least-privilege credentials**: use dedicated API keys and SSH keys with minimal permissions; do not reuse your main account
- **Auditing**: regularly review session history and cron execution logs to confirm there are no out-of-bounds actions

## 9. Common Issues Reference

| Symptom | Common Cause |
|---|---|
| `hermes` not found after installation | Shell was not reloaded, so PATH was not updated |
| Conversation returns 401 / 404 | API Key or base URL is misconfigured; `hermes status` can confirm |
| Gateway receives no messages | Wrong mode selected between long polling and webhook, or the platform token has expired |
| cron does not run | The scheduler is not started; check with `hermes cron status` |
| Context keeps growing | Long-running tasks are not converging; switch to a subagent or use `execute_code` for segmentation |
| Replies truncated on mobile | Single-message length limit of the platform; send long output as a file instead |

## Related Reading

- [OpenClaw Open Source AI Assistant Deployment Guide](/en/ai/openclaw): Another implementation of a similar self-hosted assistant
- [Getting Started with AI Agent Skills: From Concept to Runnable Skill Packages](/en/ai/agentSkills): Add reusable skills to your agents

## References

- [Hermes Agent Official Documentation](https://hermes-agent.nousresearch.com/docs)
- [Hermes Agent Official Website](https://hermes-agent.nousresearch.com)
- [GitHub Repository](https://github.com/NousResearch/hermes-agent)
- [Nous Research](https://nousresearch.com)