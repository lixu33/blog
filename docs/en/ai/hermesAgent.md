---
isTimeLine: true
title: "Hermes: All Components in One Process"
description: Starting from how self-assembled bots, scheduled tasks, and memory stores become increasingly fragmented, explaining how Hermes Agent uses a single gateway process to host state, tools, skills, and scheduling — plus the practical trade-offs of installation, switching models, connecting platforms, cron and subagents, Docker and VPS deployment, and cost and permission boundaries.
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
- AI Applications
head:
  - - meta
    - name: keywords
      content: Hermes Agent,Hermes Agent Tutorial,Hermes Agent Installation,AI Agent,AI Agent,Open Source AI,Self-Evolution,Persistent memory,Skills,Automation,Nous Research,Messaging Bot,Self-hosted,Message Gateway,cron
translatedFrom: 82e3737d25c5c05f
---
# Hermes: All Components in One Process

If you want to run an assistant on a server that can proactively send messages, run commands, and remember what you talked about last month, you usually have to assemble a bot framework yourself and then add scheduled tasks, logging, and a memory store—leaving the components increasingly scattered. Hermes Agent (by Nous Research, MIT licensed) consolidates these parts into a single gateway process, with all state stored in one directory, `~/.hermes`, so backup and migration mean moving just that directory.

<QuickTake>

- One gateway process plus one data directory (`~/.hermes`) is the entire state; backup and migration require moving only that directory
- Models and platforms are just configuration items: `hermes model` switches models, `hermes gateway setup` connects platforms
- It can execute shell commands and read/write files, so you have to define the permission boundaries yourself; start by running it on a separate machine or in a container

</QuickTake>

## Six Components in One Process

Hermes Agent is a self-hosted agent runtime that runs locally, on a VPS, in Docker, on SSH targets, and in serverless sandboxes. The process packs six components—messaging gateway, model layer, tool layer, memory, skills library, and scheduler. The gateway connects to platforms and maintains sessions, while the other five components share the same state.

Compared with web-based chat products, the differences come down to three things. State exists outside a session: conversation logs, distilled preferences, and task results are all written to local storage and can be recalled in a new session. Terminal, file read/write, browser actions, web scraping, and code execution live in the same reasoning loop, and after a complex task is completed, its steps can be organized into a `SKILL.md` and executed as a skill next time.

<Diagram name="hermes-parts" caption="Relationships among the six components: the Gateway connects to messaging platforms, and the other five components are all in the same process" />

<LayerStack :labels="['Gateway', 'Model Layer', 'Tool Layer', 'Memory', 'Skills Library', 'Scheduler']" hint="Click a component to see what it does">

<template #layer0>

Connects to messaging platforms and maintains sessions and delivery.

</template>

<template #layer1>

Calls the selected provider, with switching and fallback support.

</template>

<template #layer2>

Actual actions such as terminal, files, browser, and search.

</template>

<template #layer3>

Session storage, full-text search, and user profile. All three are in the same process.

</template>

<template #layer4>

An on-demand directory of `SKILL.md` files.

</template>

<template #layer5>

Cron jobs, with results delivered to the specified platform.

</template>

</LayerStack>

## After Installation, Get One Conversation Working First

The install script covers Linux, macOS, WSL2, and Termux, and the command is a single line. After it runs, reload your shell configuration first:

```bash
curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash
source ~/.bashrc   # 或 ~/.zshrc
```

On Windows, use PowerShell instead. The install command is likewise a single line:

```powershell
iex (irm https://hermes-agent.nousresearch.com/install.ps1)
```

macOS and Windows also have desktop installers that include both a CLI and a graphical interface. After installation, do just one thing first: get a clean conversation working.

`hermes setup` is an interactive wizard for choosing a provider and entering an API key. `hermes` goes straight into a conversation:

```bash
hermes setup    # 交互式向导：选供应商、填 API Key
hermes          # 进入对话
```

If it won't start or the conversation errors, check `hermes doctor` first. Don't rush to layer on the gateway, cron, and plugins; the fewer components, the smaller the troubleshooting surface.

## The Model Is Only a Configuration Item

Models and providers are both configuration items. `hermes model` switches interactively, and a single invocation can specify them with `-m` / `--provider`. After installation, use `hermes status` to see the current model, provider, and status of each component; when the primary model fails, `hermes fallback` takes over:

```bash
hermes -m <model> --provider <provider>
hermes status           # 看当前模型、provider、各部件状态
hermes fallback         # 主模型失败时的备用供应商
```

Supported providers include Nous Portal, OpenRouter, OpenAI, Anthropic, DeepSeek, z.ai/GLM, Kimi, and MiniMax; any OpenAI-compatible endpoint can also be connected. Local inference runs through Ollama, vLLM, or SGLang—just point the base URL at it. Tiering model selection by task saves money: use cheaper models for high-frequency lightweight tasks, stronger models for long-chain reasoning, and keep privacy-sensitive tasks on local models.

## When Connecting Platforms, Control the Entry Points First

Connecting a platform starts with `hermes gateway setup`; the wizard creates a bot for the platform, enters the token, and gets the chat ID. Telegram, Discord, Slack, WhatsApp, Signal, Feishu, DingTalk, and WeCom are all supported:

```bash
hermes gateway setup
```

Once configured, the same gateway process can connect to multiple platforms at once, sharing the same memory and persona settings. There are a few common pitfalls during configuration:

- Choose either long polling or webhook: use long polling locally or behind NAT, and use webhook only when you have a public domain
- Restrict triggers in group chats: otherwise it responds to every message, burning tokens and annoying people
- Configure the allowlist first: you should be the only person who can DM it

## How cron and Subagents Divide Work

The built-in cron scheduler takes tasks and delivery targets described in natural language. Task history and failure records can both be reviewed:

```bash
# 每天早上 8 点把日程摘要发到 Telegram
hermes cron add "每天早上8点发送当日日程摘要" --deliver telegram

# 每周五备份并汇报
hermes cron add "每周五17点执行服务器备份并汇报结果" --deliver slack

hermes cron list
hermes cron runs <job>     # 看历史执行记录
```

When a task fails, check `hermes cron doctor` and `hermes cron incidents`, then compare with `hermes cron status` to confirm the scheduler is running. When parallel work needs to be split out, you can spawn isolated subagents; for multi-step pipelines, use `execute_code` to combine several tool calls into one programmatic execution, without feeding context back at every step.

Cron suits daily reports, inspections, backups, and scheduled scraping; subagents suit independent parallel investigations; and execute_code suits deterministic flows that need to loop over tool calls many times. Choose among the three based on the task shape so that long-running tasks don't keep inflating the context.

## A 2 GB Machine Can Run the Gateway

### On a VPS, Validate in the Foreground First

After installing on a VPS, validate in the foreground first. Once `hermes gateway start` works, hand it over to systemd or tmux to keep it running:

```bash
# 装完直接以前台方式验证，再交给 systemd 或 tmux 常驻
hermes gateway start
```

A machine with 2 GB of memory is enough to run the gateway plus a small number of cron jobs. Browser automation needs extra memory.

### With Docker, Mount Only the Data Directory

The core of a Docker deployment is mounting the data directory out. The image contains only the program; the Dockerfile and compose file define the image and volume respectively:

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

All data lands in `/root/.hermes`, so rebuilding the container does not lose memory or skills. To pass in API keys, use environment variables or mount a config; do not bake them into the image layer.

### Choose Other Backends as Needed

Besides local, it can execute commands on other backends. SSH keeps the gateway on the local machine and puts commands on a remote machine; Singularity targets HPC clusters. Serverless platforms such as Modal and Daytona sleep when idle and wake on demand, while Vercel Sandbox is a cloud development environment.

## Cost Is in Models and Hosting

The software itself is free; the expense is models and hosting. Running locally or on your own host is $0, a basic VPS is about $5 a month, and serverless with idle sleep is close to $0. With pay-as-you-go API usage, models such as DeepSeek and GLM cost $1-20 per month, while relying mainly on high-end models can reach $20-100+.

Three ways to save money: tier model selection by task, put inference that can run locally on local models, and set cron frequency according to actual need. Don't poll at minute-level intervals.

## It Executes Real Commands

It executes real commands under your account, so assess risk on that basis. Dangerous operations (deletion, writes to sensitive paths, privilege escalation) require confirmation by default; an allowlist can reduce repeated confirmations.

Put automation you're unsure about in an isolated container, mount only the directories it needs, and use separate least-privilege credentials for API keys and SSH keys rather than reusing your main account. Review session history and cron execution records regularly to confirm there are no out-of-bounds actions.

## Check These Six Places First When You Hit an Error

Most startup and configuration problems map directly from symptom to cause. Work through the table first, then check the logs and `hermes status` — it saves time compared with reinstalling over and over.

| Symptom | Common cause |
|---|---|
| `hermes` not found after installation | Shell not reloaded, so PATH wasn't updated |
| Chat returns 401 / 404 | Incorrect API Key or base URL; `hermes status` can confirm |
| Gateway receives no messages | Wrong choice between long-polling and webhook mode, or platform token expired |
| cron doesn't run | Scheduler not started; check with `hermes cron status` |
| Context keeps growing | Long tasks aren't converging; switch to a subagent or split the work up with `execute_code` |
| Replies truncated on mobile | Platform's per-message length limit; send long output as a file instead |

## Related reading

- [Every Monday 9:40: Skill and cron inspection](/en/ai/hermesAgentGuide): how to write skills and schedule cron jobs once you're set up
- [OpenClaw: Messages, Memory & Permissions](/en/ai/openclaw): a different implementation of the same kind of self-hosted assistant
- [Agent Skills: The Gap in a SKILL.md](/en/ai/agentSkills): adding reusable skills to an agent

## References

- [Hermes Agent official documentation](https://hermes-agent.nousresearch.com/docs)
- [Hermes Agent website](https://hermes-agent.nousresearch.com)
- [GitHub repository](https://github.com/NousResearch/hermes-agent)
- [Nous Research](https://nousresearch.com)