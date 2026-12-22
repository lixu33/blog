---
isTimeLine: true
title: OpenClaw Open-Source AI Assistant Deployment Guide
description: OpenClaw is a self-hosted solution for connecting AI assistants to messaging apps such as WhatsApp and Telegram, with the gateway, memory, and scripts all running on your own machine. It covers gateway architecture, Markdown memory file structure, multi-platform integration, the rationale for choosing between VPS and Mac mini, systemd persistence configuration, and practical approaches to permission narrowing and secret management.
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
    content: OpenClaw,AI Assistant,AI Agent,Open-source AI,Personal Assistant,Automation,Claude,ChatGPT,Messaging bot,Self-hosted,systemd,Permission Isolation
translatedFrom: 003f0b840a0d4ef9
---
# OpenClaw Open-Source AI Assistant Deployment Guide

Send a message on your phone saying “clean up the desktop,” and a machine on the server actually carries it out, then returns the result to the chat window—that is OpenClaw’s target form. It is a self-hosted, message-first assistant: the gateway process runs on your machine, memory is stored as local Markdown files, and model calls use the API key you configure yourself.

Below we cover architecture, memory structure, platform integrations, installation and configuration, persistence and scheduling, hardware selection, and how to tighten permissions.

<QuickTake>

- The gateway process runs on your own machine, and memory is a set of Markdown files under `~/.openclaw/memory/`
- Multiple platforms can be connected at the same time: Telegram is the simplest to configure, WhatsApp requires scanning a QR code, and iMessage relies on an always-on Mac
- Use systemd for persistence; system crontab is more reliable for scheduled tasks
- If you only use APIs, a 2C2G VPS is enough; local models require a Mac mini

</QuickTake>

## Three determinations to make first

1. **No cloud control plane**: all logic lives in the local process; when the machine is off, it is offline
2. **Hardware depends on whether you need local models**: if you only use APIs, a 2C2G VPS is enough; local inference is what requires hardware like a Mac mini
3. **It gets your account’s permissions**: isolate first, then add features; do not deploy it on a host with production data the first time

## 1. What problem it solves

Web-based chat products require you to open them and ask questions proactively; once the conversation ends, the context is gone. Putting the assistant into a messaging app changes two things:

- **Entry point**: no need to switch apps; just talk in Telegram/WhatsApp, and voice messages can also be transcribed
- **Proactivity**: the gateway checks conditions on a cron schedule and sends a message when they match, without requiring you to be present

The cost is permissions. It needs to execute shell commands, read and write files, and call external APIs on the local machine. These capabilities also mean that the consequences of mistakes and prompt injection are yours to bear.

<Compare left="Web chat" right="OpenClaw">

<template #left>

- Entry: open a website or app
- Memory: single session
- Proactivity: passively waits for instructions
- Data location: vendor cloud

</template>

<template #right>

- Entry: everyday messaging apps
- Memory: long-term local file storage
- Proactivity: cron-driven push
- Data location: your own machine

</template>

</Compare>

## 2. Architecture: The gateway is the orchestrator

<Figure src="https://img.lixu.dev/rest/2026/12/XcVdkPk.png" alt="OpenClaw architecture: messaging apps call AI models and tools through the Gateway, then send replies back to the messaging apps" caption="Messaging apps ⇄ Gateway ⇄ AI models / tools: requests, calls, and replies all pass through the gateway" />

Path of a request:

<StepTabs :labels="['Authentication', 'Assemble context', 'Call model', 'Reply to original conversation']">

<template #step0>

Messages come in from the platform; the gateway authenticates them (checks whether the user is in the allowlist).

</template>

<template #step1>

Assemble context: system prompt, relevant memory files, and available tools.

</template>

<template #step2>

Call the model; if it returns tool calls, execute them, feed the results back, and loop until it no longer calls tools.

</template>

<template #step3>

The output returns to the original conversation thread.

</template>

</StepTabs>

The gateway is called a gateway because it manages four things at once: a multi-platform inbox, conversation state, scheduled tasks, and connections to external services. Proactive notifications are simply “cron trigger → go through the same reasoning chain → deliver to the specified conversation.”

Data boundaries when running locally:

<Figure src="https://img.lixu.dev/rest/2026/12/l4CekPk.png" alt="OpenClaw data boundary: the gateway, filesystem, and local database are on your device; model calls go out over the network to cloud model services" caption="Data boundary: gateway, filesystem, and local database are on the local machine; model calls go out over the network via APIs" />

Model calls still go out over the network unless you switch to a local model; messages, memory, and script configuration stay on the local machine.

## 3. Memory: Files are state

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

The practical benefits of this design: you can open it directly in Obsidian, search it with grep, version it with git, and pack it up and go. The risk is just as direct—files accumulate over time, and long-context scenarios require periodically cleaning out stale entries.

## 4. Platform integrations

| Platform | Notes |
|---|---|
| Telegram | Simplest to configure; best first choice for beginners |
| WhatsApp | Good mobile experience; requires QR code binding |
| Discord / Slack | Team scenarios |
| iMessage | Relies on BlueBubbles; requires an always-on Mac |
| Signal | Privacy-first |
| Matrix / Teams | Self-hosted or enterprise environments |

Multiple platforms can be connected at the same time and share the same memory. For group chats, be sure to set trigger rules first; otherwise every message will enter inference.

## 5. Installation and configuration

```bash
# macOS / Linux
curl -fsSL https://openclaw.ai/install.sh | bash
```

The install script creates the `~/.openclaw` directory and enters the configuration wizard, where you select a model provider, enter an API key, and choose a messaging platform in order.

Steps for Telegram integration:

```bash
# 1. 在 Telegram 里找 @BotFather，发送 /newbot，拿到 token
# 2. 把 token 填进向导
# 3. 给自己的 bot 发一条消息，然后取 chat_id
curl "https://api.telegram.org/bot<TOKEN>/getUpdates"
```

The configuration file is at `~/.openclaw/openclaw.json`, logs are at `~/.openclaw/logs/`, and memory is at `~/.openclaw/memory/`. After installation, first send “What can you do?” to verify the chain, then add integrations.

## 6. Persistence and scheduling

On a VPS, hand it over to systemd so the process is automatically restarted if it crashes:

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

There are two approaches to scheduled tasks: use the system crontab to call a script, or use the gateway’s built-in scheduler. System crontab is more reliable and easier to inspect, and works well for fixed scripts:

```bash
# 每天 8 点简报，每周五 17 点周报
0 8 * * *  ~/.openclaw/skills/daily-briefing.sh
0 17 * * 5 ~/.openclaw/skills/weekly-summary.sh
```

In the script, it is recommended to `cd` explicitly to the working directory and load environment variables explicitly—cron’s environment differs from your login shell’s environment, and this is the most common cause of “works manually, fails on schedule.”

## 7. Hardware and cost

Photos of “a pile of Mac minis running OpenClaw” can easily make people think a Mac is required. The decision order is: do you need local models → do you need macOS-only capabilities → if neither is needed, use a VPS.

| Scenario | Recommended configuration |
|---|---|
| Messaging + API calls | VPS 2GB |
| Add automation scripts | VPS 4GB |
| Add browser automation | VPS 8GB or local machine |
| Local LLM | Mac mini M4 or workstation |

The practical reasons to choose a Mac mini: low power consumption (about $2 per month in electricity when left on year-round), fanless and silent, able to run MLX-optimized local models, and direct access to iMessage and Apple Notes.

Cost breakdown:

| Item | Monthly cost |
|---|---|
| Software | $0 (open source) |
| Local machine operation | $0 |
| Basic VPS | $5-10 |
| API (light) | $10-20 |
| API (heavy) | $50-100+ |

The way to save money is tiered calls: give classification, summarization, and formatting to a cheap model, and use a strong model only for tasks that require planning or multi-step reasoning.

## 8. Security

It can delete files, execute commands, and send messages, so assume by default that it will make mistakes.

**Runtime environment**

- Use a dedicated VPS or VM; don't install it on a host with production data
- Run it as a dedicated low-privilege user, not as root
- When running in Docker, mount the minimal set of directories, preferring read-only

```dockerfile
FROM node:22-alpine
RUN addgroup -S openclaw && adduser -S openclaw -G openclaw
WORKDIR /app
COPY --chown=openclaw:openclaw . .
RUN npm install
USER openclaw
```

**Permission hardening**

- Command allowlist: allow only the commands you actually need, such as `git`, `npm`, and `curl`
- Directory allowlist: no writes outside the working directory; explicitly deny `/etc` and `/root`
- Require manual confirmation for dangerous operations; don't provide a global "auto-approve" switch

**Secrets**

```bash
# 环境变量 + 600 权限，别写进仓库
echo "ANTHROPIC_API_KEY=..." > ~/.openclaw/.env
chmod 600 ~/.openclaw/.env
```

**Network exposure**

Don't expose the gateway port directly to the public internet. For remote access, use an SSH tunnel or a reverse proxy with authentication; restrict outbound traffic as needed, allowing only model API and messaging platform domains.

```bash
sudo ufw default deny incoming
sudo ufw allow from <你的IP> to any port 18789
```

**Privacy**

Prompts sent to cloud models contain your memory content. Use a local model for sensitive tasks, periodically clean up expired entries in `memory/`, and set log retention periods shorter as needed.

## 9. Who It's For and Who It Isn't

| Situation | Verdict |
|---|---|
| Comfortable with the command line and want to automate daily tasks | Suitable; start with one platform and one model |
| Privacy-sensitive and able to self-host | Suitable; use a local model |
| Completely non-technical users | Not suitable; the setup threshold is the terminal |
| Need SLAs and compliance certifications | Not suitable; the project iterates quickly and has no formal support |
| Zero budget | Not suitable; model APIs are an ongoing expense |

Keep your first deployment to three things or fewer: one platform, one model, and one scheduled task. Get it running successfully for a week before deciding what to add.

## Related Reading

- [Hermes Agent: A self-hostable open-source AI agent](/en/ai/hermesAgent): an alternative architecture for a gateway-style assistant
- [Getting Started with AI Agent Skills: From Concepts to Runnable Skill Packages](/en/ai/agentSkills): how to write and load skill packages

## References

- [OpenClaw website](https://openclaw.ai/)
- [OpenClaw GitHub repository](https://github.com/openclaw/openclaw)
- [Installation video tutorial](https://www.youtube.com/watch?v=Qkqe-uRhQJE)
- [Community Discord](https://discord.gg/openclaw)