---
isTimeLine: true
title: OpenClaw Open-Source AI Assistant Deployment Guide
description: OpenClaw is a self-hosted way to connect an AI assistant to messaging apps like WhatsApp and Telegram, running the gateway, memory, and scripts on your own machine. Covers gateway architecture, Markdown memory file structure, multi-platform integration, VPS vs. Mac mini selection, systemd always-on configuration, and concrete practices for permission tightening and secret management.
date: 2026-01-26
updated: 2026-10-31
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
    content: OpenClaw,AI Assistant,AI Agent,Open-source AI,Personal assistant,Automation,Claude,ChatGPT,Messaging bot,Self-hosted,systemd,Permission Isolation
translatedFrom: d438b6774e3791d2
---
# OpenClaw Open-Source AI Assistant Deployment Guide

Say "tidy up my desktop" on your phone, and the machine on your server actually does it, with the result coming back to the chat window — that's the shape OpenClaw is aiming for. It's a self-hosted, message-first assistant: the gateway process runs on your machine, memory is stored as local Markdown files, and model calls go through an API key you configure yourself.

Below, in order: architecture, memory structure, platform integrations, installation and configuration, running it persistently and scheduling, hardware selection, and how to tighten permissions.

<QuickTake>

- The gateway process runs on your own machine, and memory is a set of Markdown files in `~/.openclaw/memory/`
- Multiple platforms can be connected at once: Telegram is the simplest to configure, WhatsApp needs a QR scan, and iMessage depends on an always-on Mac
- Use systemd for persistence; for scheduled tasks, the system crontab is more reliable
- If you only use APIs, a 2C2G VPS is enough; you need a Mac mini only for local models

</QuickTake>

## Three things to settle first

1. **No cloud control plane**: all logic lives in a local process, so it goes offline when the machine shuts down
2. **Hardware depends on whether you need local models**: if you only use APIs, a 2C2G VPS is enough; local inference is what requires hardware like a Mac mini
3. **It inherits your account's permissions**: isolate first, add features later, and don't put your very first deployment on a host that holds production data

## 1. What problem it solves

With a web-based chat product, you have to open it and ask proactively, and the context is gone once the conversation ends. Putting the assistant into a messaging app changes two things:

- **Entry point**: no app switching — just talk to it in Telegram/WhatsApp, and voice messages can be transcribed too
- **Proactivity**: the gateway checks conditions on a cron schedule and sends a message the moment one is met, without needing you there

The price is permissions. It executes shell commands, reads and writes files, and calls external APIs on the local machine — and those same capabilities mean the consequences of a mistake or a prompt injection land on you.

<Compare left="Web chat" right="OpenClaw">

<template #left>

- Entry point: open the website or app
- Memory: a single session
- Proactivity: passive, waiting for instructions
- Data location: vendor cloud

</template>

<template #right>

- Entry point: the messaging apps you already use
- Memory: stored long-term in local files
- Proactivity: cron-driven push
- Data location: your own machine

</template>

</Compare>

## 2. Architecture: the gateway is the orchestrator

<Figure src="https://img.lixu.dev/rest/2026/12/XcVdkPk.png" alt="OpenClaw architecture: messaging apps call AI models and tools through the Gateway, which sends replies back to the messaging app" caption="Messaging app ⇄ Gateway ⇄ AI model / tools: requests, calls and replies all pass through the gateway" />

The path of a single request:

<Steps :labels="['Authenticate', 'Assemble context', 'Call model', 'Reply to original conversation']">

<template #step0>

A message arrives from the platform, and the gateway authenticates it (is this user on the allowlist?).

</template>

<template #step1>

System prompt, relevant memory files, available tools.

</template>

<template #step2>

If the model returns a tool call, execute it and feed the result back, looping until it stops calling tools.

</template>

<template #step3>

The output goes back to the original conversation thread.

</template>

</Steps>

It's called a gateway because it handles four things at once: a multi-platform inbox, conversation state, scheduled tasks, and connections to external services. Proactive notifications work by "cron triggers → same reasoning chain → deliver to the specified conversation".

The data boundary of the local runtime:

<Figure src="https://img.lixu.dev/rest/2026/12/l4CekPk.png" alt="OpenClaw data boundary: the gateway, filesystem and local database are on your device; model calls go out over the network to cloud model services" caption="Data boundary: the gateway, filesystem and local database are on your machine; model calls leave the network via APIs" />

Model calls still leave the network unless you switch to a local model; messages, memory, and script configs stay on your machine.

## 3. Memory: files are the state

Memory is a set of Markdown files in a directory, not a database:

```
~/.openclaw/
├── memory/
│   ├── 2026-01-20-daily.md
│   └── 2026-01-26-daily.md
├── preferences.md
└── context.md
```

Daily notes record what happened that day, while `preferences.md` and `context.md` hold long-lived preferences and background.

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

The practical payoff of this design: you can open it directly in Obsidian, search it with grep, version it with git, and take it with you by just packing the directory. The risk is just as direct — the files keep accumulating, so in long-context scenarios you need to periodically prune stale entries.

## 4. Platform integrations

| Platform | Notes |
|---|---|
| Telegram | Simplest to configure; the best choice for beginners |
| WhatsApp | Great mobile experience; requires QR-code binding |
| Discord / Slack | Team scenarios |
| iMessage | Depends on BlueBubbles; needs an always-on Mac |
| Signal | Privacy-first |
| Matrix / Teams | Self-hosted or enterprise environments |

Multiple platforms can be connected at once, sharing the same memory. For group chats, be sure to set trigger rules first, or every message will enter the reasoning loop.

## 5. Installation and configuration

```bash
# macOS / Linux
curl -fsSL https://openclaw.ai/install.sh | bash
```

The install script creates the `~/.openclaw` directory and starts the configuration wizard, where you choose a model provider, enter your API key, and pick a messaging platform, in that order.

Steps to connect Telegram:

```bash
# 1. 在 Telegram 里找 @BotFather，发送 /newbot，拿到 token
# 2. 把 token 填进向导
# 3. 给自己的 bot 发一条消息，然后取 chat_id
curl "https://api.telegram.org/bot<TOKEN>/getUpdates"
```

The config file is at `~/.openclaw/openclaw.json`, logs are in `~/.openclaw/logs/`, and memory is in `~/.openclaw/memory/`. After installing, first send "What can you do" to verify the pipeline, then add integrations on top.

## 6. Persistence and scheduling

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

There are two approaches to scheduled tasks: call scripts from the system crontab, or use the gateway's built-in scheduler. The system crontab is more reliable and easier to debug, and suits fixed scripts:

```bash
# 每天 8 点简报，每周五 17 点周报
0 8 * * *  ~/.openclaw/skills/daily-briefing.sh
0 17 * * 5 ~/.openclaw/skills/weekly-summary.sh
```

In your scripts, it's advisable to `cd` to the working directory explicitly and load environment variables explicitly — cron's environment differs from your login shell's, and this is the most common cause of "works manually, doesn't work on a schedule".

## 7. Hardware and cost

Photos of "a pile of Mac minis running OpenClaw" make it easy to assume you must buy a Mac. The decision order is: do you need a local model → do you need macOS-exclusive capabilities → if neither, use a VPS.

| Scenario | Recommended configuration |
|---|---|
| Messaging + API calls | VPS 2GB |
| Plus automation scripts | VPS 4GB |
| Plus browser automation | VPS 8GB or a local machine |
| Local LLM | Mac mini M4 or a workstation |

The real reasons to pick a Mac mini: low power draw (always-on costs about $2 a month in electricity), fanless and silent, able to run MLX-optimized local models, and direct access to iMessage and Apple Notes.

Cost breakdown:

| Item | Monthly cost |
|---|---|
| Software | $0 (open source) |
| Running on your own machine | $0 |
| Basic VPS | $5-10 |
| API (light use) | $10-20 |
| API (heavy use) | $50-100+ |

The way to save money is tiered calling: hand classification, summarization and formatting to cheaper models, and use a strong model only for tasks that need planning or multi-step reasoning.

## 8. Security

It can delete files, execute commands, and send messages, so assume by default that it will make mistakes.

**Runtime environment**

- Use a separate VPS or virtual machine; do not install it on a host with production data
- Run it as a dedicated low-privilege user, not as root
- When running in Docker, mount the minimum set of directories, preferring read-only

```dockerfile
FROM node:22-alpine
RUN addgroup -S openclaw && adduser -S openclaw -G openclaw
WORKDIR /app
COPY --chown=openclaw:openclaw . .
RUN npm install
USER openclaw
```

**Permission scoping**

- Command allowlist: only allow commands you actually need, such as `git`, `npm`, and `curl`
- Directory allowlist: no writes outside the working directory; explicitly deny `/etc` and `/root`
- Route dangerous operations through manual confirmation; do not provide a global “auto-approve” switch

**Keys**

```bash
# 环境变量 + 600 权限，别写进仓库
echo "ANTHROPIC_API_KEY=..." > ~/.openclaw/.env
chmod 600 ~/.openclaw/.env
```

**Network exposure**

Do not expose the gateway port directly to the public internet. Use an SSH tunnel or a reverse proxy with authentication for remote access; restrict outbound traffic as needed, allowing only model API and messaging platform domains.

```bash
sudo ufw default deny incoming
sudo ufw allow from <你的IP> to any port 18789
```

**Privacy**

Prompts sent to cloud models include your memory content. Switch to a local model for sensitive tasks, periodically clean expired entries in `memory/`, and set log retention as short as needed.

## 9. Suitable and Unsuitable

| Scenario | Verdict |
|---|---|
| Comfortable with the command line and wants to automate daily tasks | Suitable; start with a single platform and a single model |
| Privacy-sensitive and able to self-host | Suitable; configure a local model |
| Completely non-technical users | Not suitable; the configuration barrier is the terminal |
| Needs SLA and compliance certifications | Not suitable; the project iterates quickly and has no formal support |
| Zero budget | Not suitable; model APIs are an ongoing cost |

Keep the first deployment to no more than three things: one platform, one model, and one scheduled task. Once it has run for a week, decide what to add.

## Related Reading

- [Hermes Agent: A Self-Hostable Open-Source AI Agent](/en/ai/hermesAgent): Another architecture for gateway-based assistants
- [Getting Started with AI Agent Skills: From Concepts to Runnable Skill Packages](/en/ai/agentSkills): How to write and load skill packages

## References

- [OpenClaw Official Website](https://openclaw.ai/)
- [OpenClaw GitHub Repository](https://github.com/openclaw/openclaw)
- [Installation Video Tutorial](https://www.youtube.com/watch?v=Qkqe-uRhQJE)
- [Community Discord](https://discord.gg/openclaw)