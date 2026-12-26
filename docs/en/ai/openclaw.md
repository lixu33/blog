---
isTimeLine: true
title: OpenClaw Open-Source AI Assistant Deployment Guide
description: OpenClaw is a self-hosted way to connect AI assistants to messaging apps like WhatsApp and Telegram, with the gateway, memory, and scripts all running on your own machine. Covers gateway architecture, the structure of Markdown memory files, multi-platform integration, the rationale behind choosing a VPS or a Mac mini, systemd persistent configuration, and concrete approaches to permission hardening and secret management.
date: 2026-01-26
updated: 2026-12-26
tags:
- AI Agent
- Open-source tools
- Automation
- Personal assistant
categories:
- Artificial Intelligence
- AI
- AI Applications
head:
- - meta
  - name: keywords
    content: OpenClaw,AI Assistant,AI Agent,Open-source AI,Personal Assistant,Automation,Claude,ChatGPT,Messaging bot,Self-hosted,systemd,Permission isolation
translatedFrom: 58fd9555a775f87b
---
# OpenClaw Open-Source AI Assistant Deployment Guide

Send a message on your phone saying "tidy up the desktop," and the machine on your server actually does it, with the result coming back to the chat window.

This is the intended form of OpenClaw.

It is a self-hosted, message-first assistant: the gateway process runs on your machine, memory is stored as local Markdown files, and model calls use the API key you configure yourself.

Below, I cover the architecture, memory structure, platform integrations, installation and configuration, running as a service and scheduling, hardware selection, and how to tighten permissions.

<QuickTake>

- The gateway process runs on your own machine; memory is a set of Markdown files in `~/.openclaw/memory/`
- Multiple platforms can be connected at once: Telegram is the simplest to configure, WhatsApp requires scanning a QR code, and iMessage depends on an always-on Mac
- Use systemd to keep it running persistently; system crontab is more reliable for scheduled tasks
- If you only use APIs, a 2C2G VPS is enough; only go for a Mac mini if you need a local model

</QuickTake>

## Three Things to Think Through Before You Start

It has no cloud control plane.

All logic runs in a local process; when the machine is off, it is offline.

Hardware depends on whether you need a local model.

If you only use APIs, a 2C2G VPS is enough; local inference is what requires hardware like a Mac mini.

It runs with the permissions of your account.

Isolate first, then add features; for a first deployment, do not put it on a host with production data.

## What Problem Does It Solve

Web-based chat products require you to open them and ask questions proactively, and the context is gone once the conversation ends.

Putting the assistant into a messaging app changes two things.

- Entry point: no need to switch apps; just talk to it in Telegram or WhatsApp, and voice messages can also be transcribed to text
- Proactivity: the gateway checks conditions on a cron schedule and proactively sends a message when they match, without you being present

The trade-off is permissions.

It needs to execute shell commands, read and write files, and call external APIs on the local machine.

These capabilities also mean that you bear the consequences of mistakes and prompt injection.

<Compare left="Web Chat" right="OpenClaw">

<template #left>

- Entry point: open a website or app
- Memory: single session
- Proactivity: passively wait for instructions
- Data location: vendor cloud

</template>

<template #right>

- Entry point: your everyday messaging app
- Memory: local files persisted long-term
- Proactivity: cron pushes proactively
- Data location: your own machine

</template>

</Compare>

## The Gateway Is the Orchestrator

<Figure src="https://img.lixu.dev/rest/2026/12/XcVdkPk.png" alt="OpenClaw architecture: messaging apps call AI models and tools through the Gateway, then send replies back to the messaging app" caption="Messaging apps ⇄ Gateway ⇄ AI models / tools: requests, invocations, and replies all pass through the gateway" />

The path of a request:

<Steps :labels="['Authenticate', 'Assemble context', 'Call model', 'Reply to original conversation']">

<template #step0>

A message comes in from the platform, and the gateway authenticates it (whether the user is in the allowlist).

</template>

<template #step1>

The system prompt, relevant memory files, and available tools.

</template>

<template #step2>

When the model returns a tool call, it executes it and feeds the result back, looping until the model stops calling tools.

</template>

<template #step3>

The output goes back to the original conversation thread.

</template>

</Steps>

It is called a gateway because it manages four things at once: a multi-platform inbox, conversation state, scheduled tasks, and connections to external services.

Proactive notifications are simply "cron trigger → same reasoning chain → deliver to the specified conversation."

Data boundaries when running locally:

<Figure src="https://img.lixu.dev/rest/2026/12/l4CekPk.png" alt="OpenClaw data boundaries: the gateway, filesystem, and local stores are on your device; model calls go out to cloud model services" caption="Data boundaries: the gateway, filesystem, and local stores are on the local machine; model calls go out through APIs" />

Model calls still go out to the network unless you switch to a local model.

Messages, memory, and script configuration stay on the local machine.

## Memory Is Just Files

Memory is a set of Markdown files in a directory, not a database:

```
~/.openclaw/
├── memory/
│   ├── 2026-01-20-daily.md
│   └── 2026-01-26-daily.md
├── preferences.md
└── context.md
```

Daily notes record what happened that day, while `preferences.md` and `context.md` record long-lived preferences and background.

```markdown
# 2026-01-26 Daily Memory

## Conversations
- 讨论了 OpenClaw 安装
- 配好了 Telegram 接入

## Key Information
- 简报时间偏好：早上 8 点
- 常用工具：Notion、Todoist、Gmail

## Tasks Completed
- [x] 配置每日简报
- [x] 接入日历
```

The benefits of this design are very practical: you can open the files directly in Obsidian, search them with grep, version them with git, and zip them up and go.

The risk is just as direct—files will pile up.

In long-context scenarios, clean up outdated entries regularly.

## Connecting Platforms

| Platform | Notes |
|---|---|
| Telegram | Simplest to configure; best choice for beginners |
| WhatsApp | Good mobile experience; requires QR code binding |
| Discord / Slack | Team scenarios |
| iMessage | Requires BlueBubbles and an always-on Mac |
| Signal | Privacy-first |
| Matrix / Teams | Self-hosted or enterprise environments |

Multiple platforms can be connected at once and share the same memory.

For group chats, be sure to set trigger rules first; otherwise every message will enter inference.

## Installation and Configuration

```bash
# macOS / Linux
curl -fsSL https://openclaw.ai/install.sh | bash
```

The install script creates the `~/.openclaw` directory and starts the configuration wizard.

Select a model provider, enter the API key, and choose a messaging platform in order.

Steps to connect Telegram:

```bash
# 1. 在 Telegram 里找 @BotFather，发送 /newbot，拿到 token
# 2. 把 token 填进向导
# 3. 给自己的 bot 发一条消息，然后取 chat_id
curl "https://api.telegram.org/bot<TOKEN>/getUpdates"
```

The configuration file is at `~/.openclaw/openclaw.json`, logs are in `~/.openclaw/logs/`, and memory is in `~/.openclaw/memory/`.

After installation, first send "What can you do?" to verify the pipeline.

Once the pipeline is working, add integrations on top.

## Running as a Service and Scheduling

On a VPS, hand it to systemd so the process is automatically restarted if it crashes:

```ini
# /etc/systemd/system/openclaw-gateway.service
[Unit]
Description=OpenClaw Gateway
After=network-online.target
Wants=network-online.target

[Service]
ExecStart=/usr/local/bin/openclaw gateway --port 18789
Restart=always
RestartSec=5
KillMode=control-group

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now openclaw-gateway.service
sudo systemctl status openclaw-gateway
```

There are two approaches to scheduled tasks.

Use the system crontab to call a script, or use the gateway's built-in scheduler.

System crontab is more stable and easier to inspect, making it suitable for fixed scripts:

```bash
# 每天 8 点简报，每周五 17 点周报
0 8 * * *  ~/.openclaw/skills/daily-briefing.sh
0 17 * * 5 ~/.openclaw/skills/weekly-summary.sh
```

In the script, it is recommended to `cd` to a fixed working directory and explicitly load environment variables.

The cron environment differs from your login shell environment; this is the most common cause of "works manually, fails on schedule."

## Hardware and Cost

Photos of "a bunch of Mac minis running OpenClaw" make it easy to think you must buy a Mac.

My decision order is: do you need a local model → do you need macOS-exclusive capabilities → if neither, go with a VPS.

For messaging and API calls only, a VPS with 2GB of memory is enough.

With automation scripts added: 4GB.

With browser automation added: 8GB or just use a local machine.

If you really need a local LLM, go with a Mac mini M4 or a workstation.

Practical reasons to choose a Mac mini: low power consumption, about $2 per month in electricity when left on year-round; fanless and silent; can run MLX-optimized local models; iMessage and Apple Notes are directly available.

On cost: the software is open source at $0, and running it on your own machine is also $0.

A basic VPS costs $5-10 per month.

Light API usage costs $10-20; heavy usage, $50-100+.

A cost-saving approach is tiered calls: leave classification, summarization, and formatting to cheaper models, and use strong models only for tasks requiring planning or multi-step reasoning.

## Security

It can delete files, execute commands, and send messages, so assume by default that it will make mistakes.

### Runtime Environment

- A separate VPS or virtual machine; do not install it on a host with production data
- Run it as a dedicated low-privilege user, not root
- When running in Docker, mount the minimum set of directories, preferring read-only

```dockerfile
FROM node:22-alpine
RUN addgroup -S openclaw && adduser -S openclaw -G openclaw
WORKDIR /app
COPY --chown=openclaw:openclaw . .
RUN npm install
USER openclaw
```

### Tightening Permissions

- Command allowlist: only permit things you actually need, such as `git`, `npm`, and `curl`
- Directory allowlist: no writes outside the working directory; explicitly deny `/etc` and `/root`
- Require manual confirmation for dangerous operations; do not enable a global "auto-approve" switch

### Secrets

```bash
# 环境变量 + 600 权限，别写进仓库
echo "ANTHROPIC_API_KEY=..." > ~/.openclaw/.env
chmod 600 ~/.openclaw/.env
```

### Network Surface

Do not expose the gateway port directly to the public internet.

For remote access, use an SSH tunnel or a reverse proxy with authentication.

Restrict outbound traffic as needed, allowing only model API and messaging platform domains.

```bash
sudo ufw default deny incoming
sudo ufw allow from <你的IP> to any port 18789
```

### Privacy

Prompts sent to cloud models include your memory content.

Switch sensitive tasks to a local model, regularly clean up expired entries in `memory/`, and set log retention as short as needed.

## Who It's For and Who It's Not

Comfortable with the command line and want to automate your daily routine? Suitable — start with a single platform and a single model.

Privacy-sensitive and able to self-host? Suitable — pair it with a local model.

Completely non-technical users? Not suitable — configuration happens in the terminal.

Need an SLA and compliance certifications? Not suitable — the project iterates fast and has no formal support.

Zero budget? Not suitable — model APIs are an ongoing cost.

Keep your first deployment to three things or fewer: one platform, one model, one scheduled task.

Run it for a week before deciding what to add.

## Related Reading

- [Hermes Agent: a self-hostable open-source AI agent](/en/ai/hermesAgent): an alternative architecture for gateway-style assistants
- [AI Agent Skills primer: from concept to a runnable skill package](/en/ai/agentSkills): how to write and load skill packages

## References

- [OpenClaw official site](https://openclaw.ai/)
- [OpenClaw GitHub repository](https://github.com/openclaw/openclaw)
- [Installation video tutorial](https://www.youtube.com/watch?v=Qkqe-uRhQJE)
- [Community Discord](https://discord.gg/openclaw)