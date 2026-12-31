---
isTimeLine: true
title: "Hermes: A Single-Process Agent"
description: Starting from how DIY bots, cron jobs, and memory stores become increasingly fragmented, this covers how Hermes Agent uses one gateway process to host state, tools, skills, and scheduling, plus practical trade-offs in installation, model switching, platform integrations, cron and subagents, Docker and VPS deployment, costs, and permission boundaries.
date: 2026-08-01
updated: 2026-12-31
tags:
- AI Agent
- Open-source tools
- Self-Evolution
- Personal assistant
categories:
- Artificial Intelligence
- AI
- Artificial Intelligence Applications
head:
  - - meta
    - name: keywords
      content: Hermes Agent,Hermes Agent Tutorial,Hermes Agent Installation,AI agents,AI Agent,Open-source AI,Self-Evolution,Persistent Memory,Skills,automation,Nous Research,Messaging bot,Self-hosted,Message Gateway,cron
translatedFrom: 6b7129035a3b7e9f
---
# Hermes: A Single-Process Agent

If you want to run an assistant on a server that can proactively send messages, run commands, and remember what you discussed last month, you usually have to assemble a bot framework yourself, then add scheduled tasks, logging, and a memory store—more components, more sprawl. Hermes Agent (by Nous Research, MIT licensed) bundles these parts into a single gateway process, with all state stored in one directory, `~/.hermes`, so backup and migration only require moving that directory.

<QuickTake>

- One gateway process plus one data directory (`~/.hermes`) is the entire state; backup and migration only need that directory
- Models and platforms are just configuration: `hermes model` switches models, `hermes gateway setup` connects platforms
- It can execute shell commands and read/write files, so you must define the permission boundary yourself; start it on a dedicated machine or in a container

</QuickTake>

## Six Components Packed into One Process

Hermes Agent is a self-hosted agent runtime that can run locally, on a VPS, in Docker, on an SSH target machine, and in a serverless sandbox. A single process contains six components: the messaging gateway, model layer, tool layer, memory, skill library, and scheduler. The gateway connects to platforms and maintains sessions, while the other five components share the same state.

Compared with web-based chat products, the differences center on three areas. State exists beyond the conversation: chat history, extracted preferences, and task results are written to local storage and can be recalled across sessions. Terminal, file read/write, browser operations, web scraping, and code execution all run in the same inference loop. After a complex task, the steps can be distilled into `SKILL.md` and executed as a skill next time.

<Diagram name="hermes-parts" caption="Relationships among the six components: Gateway connects to messaging platforms; the other five components are all in the same process" />

<LayerStack :labels="['Gateway', 'Model layer', 'Tool layer', 'Memory', 'Skill library', 'Scheduler']" hint="Click a component to see what it does">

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

Session storage, full-text search, and user profiles. All three are in the same process.

</template>

<template #layer4>

A directory of `SKILL.md` skills loaded on demand.

</template>

<template #layer5>

Cron jobs, with results delivered to a specified platform.

</template>

</LayerStack>

## Get One Conversation Working After Installation

The install script covers Linux, macOS, WSL2, and Termux, and the command is a single line. After it runs, reload your shell configuration first:

```bash
curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash
source ~/.bashrc   # 或 ~/.zshrc
```

On Windows, use PowerShell instead. The install command is also a single line:

```powershell
iex (irm https://hermes-agent.nousresearch.com/install.ps1)
```

macOS and Windows also have desktop installers that include both the CLI and a graphical interface. After installation, do only one thing first: get one clean conversation working.

`hermes setup` is an interactive wizard for choosing a provider and entering an API key. `hermes` goes straight into a conversation:

```bash
hermes setup    # 交互式向导：选供应商、填 API Key
hermes          # 进入对话
```

If it won't start or the conversation errors, check `hermes doctor` first. Don't rush to layer on gateway, cron, and plugins; the fewer components, the smaller the troubleshooting surface.

## Models Are Just Configuration

Models and providers are both configuration items. `hermes model` switches interactively, and a single invocation can specify them with `-m` / `--provider`. After installation, use `hermes status` to see the current model, provider, and component statuses; when the primary model fails, `hermes fallback` takes over:

```bash
hermes -m <model> --provider <provider>
hermes status           # 看当前模型、provider、各部件状态
hermes fallback         # 主模型失败时的备用供应商
```

Supported providers include Nous Portal, OpenRouter, OpenAI, Anthropic, DeepSeek, z.ai/GLM, Kimi, MiniMax, and any OpenAI-compatible endpoint can also be connected. Local inference runs through Ollama, vLLM, and SGLang; just point the base URL at it. Tiering model selection by task saves money: use cheaper models for frequent lightweight tasks, stronger models for long-chain reasoning, and keep privacy-sensitive tasks on local models.

## Lock Down Entry Points Before Connecting Platforms

Connecting platforms starts with `hermes gateway setup`; the wizard creates a bot for each platform, fills in the token, and gets the chat ID. Telegram, Discord, Slack, WhatsApp, Signal, Feishu, DingTalk, and WeCom are supported:

```bash
hermes gateway setup
```

Once configured, the same gateway process can connect to multiple platforms at once, sharing the same memory and persona settings. There are a few common pitfalls during configuration:

- Choose either long polling or webhook: use long polling locally or behind NAT, and use webhook only when you have a public domain
- Restrict the trigger scope in group chats: otherwise it responds to every message, burning tokens and annoying people
- Set up the allowlist first: only you should be able to DM it

## Cron vs. Subagents: How to Choose

The built-in cron scheduler uses natural language to describe tasks and delivery targets. Both task history and failure records can be reviewed:

```bash
# 每天早上 8 点把日程摘要发到 Telegram
hermes cron add "每天早上8点发送当日日程摘要" --deliver telegram

# 每周五备份并汇报
hermes cron add "每周五17点执行服务器备份并汇报结果" --deliver slack

hermes cron list
hermes cron runs <job>     # 看历史执行记录
```

When a task fails, check `hermes cron doctor` and `hermes cron incidents`, then compare with `hermes cron status` to confirm the scheduler is running. When work needs to be split in parallel, you can spawn isolated subagents; for multi-step pipelines, use `execute_code` to combine several tool calls into one programmatic execution, without having to feed context back at every step.

Cron is suited to daily reports, inspections, backups, and scheduled scraping; subagents are suited to independent parallel investigations; `execute_code` is suited to deterministic flows that loop over multiple tool calls. Choose among the three based on task shape so long tasks don't let the context balloon.

## The Gateway Runs on a 2 GB Machine

### On a VPS, Verify in the Foreground First

After installing on a VPS, verify in the foreground first. Once `hermes gateway start` works, hand it over to systemd or tmux to keep it running:

```bash
# 装完直接以前台方式验证，再交给 systemd 或 tmux 常驻
hermes gateway start
```

A machine with 2 GB of memory is enough to run the gateway plus a few cron jobs. Browser automation needs extra memory.

### For Docker, Mount Only the Data Directory

The core of Docker deployment is mounting the data directory. The image contains only the program; the Dockerfile and compose file define the image and volume respectively:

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

All data lands in `/root/.hermes`, so rebuilding the container doesn't lose memory or skills. To pass in API keys, use environment variables or a mounted config; do not write them into the image layer.

### Choose Other Backends as Needed

Beyond local, it can execute commands on other backends. SSH keeps the gateway on the local machine while running commands on a remote machine; Singularity targets HPC clusters. Serverless platforms such as Modal and Daytona sleep when idle and wake on demand, while Vercel Sandbox is a cloud development environment.

## Costs Come from Models and Hosting

The software itself is free; the expense is models and hosting. Running locally or on your own host is $0, a basic VPS is about $5 a month, and serverless with idle sleep is close to $0. With pay-as-you-go APIs, providers like DeepSeek and GLM cost $1–20 per month; if you mainly use high-end models, it can reach $20–100+.

There are three ways to save money: tier model selection by task, run inference locally when possible, and set cron frequency based on actual need. Don't use minute-level polling.

## It Executes Real Commands

It executes real commands under your account, so assess risk with that premise. Dangerous operations (deletions, writes to sensitive paths, privilege escalation) require confirmation by default; an allowlist can reduce repeated confirmations.

Put uncertain automation in an isolated container, mount only the directories it needs, and use separate least-privilege credentials for API keys and SSH keys—do not reuse your main account. Review session history and cron execution records regularly to confirm there are no out-of-bounds actions.

## Check These Six Places First When You Hit an Error

Most startup and configuration issues can be traced directly from the symptom to the cause. Work through the table first, then check the logs and `hermes status`—it saves time compared with repeatedly reinstalling.

| Symptom | Common Cause |
|---|---|
| `hermes` not found after installation | Shell not reloaded, so PATH was not updated |
| Chat returns 401 / 404 | Incorrect API Key or base URL; confirm with `hermes status` |
| Gateway receives no messages | Wrong long-polling vs. webhook mode, or expired platform token |
| cron does not execute | Scheduler not started; check `hermes cron status` |
| Context keeps growing | Long-running tasks do not converge; switch to a subagent or use `execute_code` to split into stages |
| Replies truncated on mobile | Platform single-message length limit; send long output as a file |

## Related Reading

- [Every Monday 9:40: Skill and cron inspection](/en/ai/hermesAgentGuide): How to write skills and schedule cron jobs after setup
- [OpenClaw: Messages, Memory & Permissions](/en/ai/openclaw): Another implementation of a similar self-hosted assistant
- [Agent Skills: The Gap in a SKILL.md](/en/ai/agentSkills): Add reusable skills to agents

## References

- [Hermes Agent Official Documentation](https://hermes-agent.nousresearch.com/docs)
- [Hermes Agent Official Website](https://hermes-agent.nousresearch.com)
- [GitHub Repository](https://github.com/NousResearch/hermes-agent)
- [Nous Research](https://nousresearch.com)