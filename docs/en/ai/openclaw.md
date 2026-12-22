---
isTimeLine: true
title: OpenClaw Open-Source AI Assistant Deployment Guide
description: OpenClaw is a self-hosted way to connect AI assistants to messaging apps like WhatsApp and Telegram, with the gateway, memory, and scripts all running on your own machine. Coverage includes gateway architecture, Markdown memory file structure, multi-platform integration, the rationale for choosing a VPS vs. a Mac mini, systemd persistence setup, and concrete approaches to permission hardening and key management.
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
    content: OpenClaw,AI Assistant,AI Agent,Open-source AI,Personal Assistant,Automation,Claude,ChatGPT,Messaging Bot,Self-hosted,systemd,Permission Isolation
translatedFrom: ceee7d4717b5fd42
---
# OpenClaw Open-Source AI Assistant Deployment Guide

Send a message on your phone saying “clean up the desktop,” and the machine on the server actually executes it, then returns the result to the chat window—that is the target form of OpenClaw. It is a self-hosted, message-first assistant: the gateway process runs on your machine, memory is stored as local Markdown files, and model calls use the API key you configure yourself.

Below, we cover the architecture, memory structure, platform integrations, installation and configuration, long-running operation and scheduling, hardware selection, and how to tighten permissions, in that order.

<QuickTake>

- The gateway process runs on your own machine, and memory is a set of Markdown files under `~/.openclaw/memory/`
- Multiple platforms can be connected at once: Telegram is the simplest to configure, WhatsApp requires scanning a QR code, and iMessage depends on an always-on Mac
- Use systemd to keep it running; system crontab is more reliable for scheduled tasks
- If you only use APIs, a 2C2G VPS is enough; only go for a Mac mini if you need local models

</QuickTake>

## Three things to decide first

1. **No cloud control plane**: all logic runs in a local process; if the machine shuts down, it goes offline
2. **Hardware depends on whether you need local models**: if you only use APIs, a 2C2G VPS is enough; local inference is what requires hardware like a Mac mini
3. **It has your account's permissions**: isolate first, then add features; for the first deployment, do not put it on a host with production data

## 1. What problem it solves

Web-based chat products require you to open them and ask questions proactively, and the context is gone when the conversation ends. Putting the assistant into a messaging app changes two things:

- **Entry point**: no need to switch apps; just speak directly in Telegram/WhatsApp, and voice messages can also be transcribed to text
- **Proactivity**: the gateway checks conditions on a cron schedule and proactively sends a message when they are met, without requiring you to be present

The trade-off is permissions. It needs to execute shell commands, read and write files, and call external APIs on the local machine; these capabilities also mean that the consequences of mistakes and prompt injection are yours to bear.

<Compare left="Web chat" right="OpenClaw">

<template #left>

- Entry point: open the website or app
- Memory: single session
- Proactivity: passively waits for instructions
- Data location: vendor cloud

</template>

<template #right>

- Entry point: everyday messaging apps
- Memory: stored long-term in local files
- Proactivity: proactive push via cron
- Data location: your own machine

</template>

</Compare>

## 2. Architecture: the gateway is the orchestrator

<Figure src="https://img.lixu.dev/rest/2026/12/XcVdkPk.png" alt="OpenClaw architecture: messaging apps call AI models and tools via Gateway, then send replies back to messaging apps" caption="Messaging apps ⇄ Gateway ⇄ AI models / tools: requests, calls, and replies all pass through the gateway" />

The path of a request:

<StepTabs :labels="['Authenticate', 'Assemble context', 'Call model', 'Reply in original conversation']">

<template #step0>

A message arrives from the platform, and the gateway performs authentication (whether the user is in the allowlist).

</template>

<template #step1>

Assemble context: system prompt, relevant memory files, available tools.

</template>

<template #step2>

Call the model; if it returns tool calls, execute them, feed the results back, and repeat until it no longer calls tools.

</template>

<template #step3>

The output returns to the original conversation thread.

</template>

</StepTabs>

The gateway is called a gateway because it manages four things at once: a multi-platform inbox, conversation state, scheduled tasks, and connections to external services. Proactive notifications are simply “cron triggers → go through the same reasoning chain → deliver to the specified conversation.”

Data boundaries when running locally:

```mermaid
graph TD
    A[你的设备/VPS] -->|运行| B[OpenClaw Gateway]
    B -->|本地处理| C[文件系统 / Shell / 本地库]
    B -->|API 调用| D[云端模型服务]
```

Model calls still go out to the network unless you switch to a local model; messages, memory, scripts, and configuration stay on the local machine.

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

The practical benefits of this design: you can open it directly in Obsidian, search it with grep, version it with git, and move it by packing it up. The risk is just as direct—files accumulate over time, so in long-context scenarios you need to periodically clean up outdated entries.

## 4. Platform integrations

| Platform | Notes |
|---|---|
| Telegram | Simplest to configure, best for beginners |
| WhatsApp | Good mobile experience; requires QR code binding |
| Discord / Slack | Team scenarios |
| iMessage | Depends on BlueBubbles; requires an always-on Mac |
| Signal | Privacy-first |
| Matrix / Teams | Self-hosted or enterprise environments |

Multiple platforms can be connected at the same time and share the same memory. For group chats, be sure to configure trigger rules first; otherwise every message will go into inference.

## 5. Installation and configuration

```bash
# macOS / Linux
curl -fsSL https://openclaw.ai/install.sh | bash
```

The installation script creates the `~/.openclaw` directory and launches the configuration wizard, where you select a model provider, enter the API key, and choose messaging platforms in sequence.

Steps to connect Telegram:

```bash
# 1. 在 Telegram 里找 @BotFather，发送 /newbot，拿到 token
# 2. 把 token 填进向导
# 3. 给自己的 bot 发一条消息，然后取 chat_id
curl "https://api.telegram.org/bot<TOKEN>/getUpdates"
```

The configuration file is at `~/.openclaw/openclaw.json`, logs are in `~/.openclaw/logs/`, and memory is in `~/.openclaw/memory/`. After installation, first send “What can you do?” to verify the end-to-end path before adding integrations.

## 6. Running persistently and scheduling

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

There are two approaches to scheduled tasks: use the system crontab to invoke scripts, or use the gateway's built-in scheduler. The system crontab is more stable and easier to inspect, and is suitable for fixed scripts:

```bash
# 每天 8 点简报，每周五 17 点周报
0 8 * * *  ~/.openclaw/skills/daily-briefing.sh
0 17 * * 5 ~/.openclaw/skills/weekly-summary.sh
```

In the script, it is recommended to always `cd` to the working directory and explicitly load environment variables—the cron environment differs from your login shell environment, which is the most common cause of “works manually, fails on schedule.”

## 7. Hardware and cost

Photos of “a bunch of Mac minis running OpenClaw” can easily make people think a Mac is mandatory. The decision sequence is: do you need local models → do you need macOS-exclusive capabilities → if neither, use a VPS.

```mermaid
graph TD
    A{需要本地模型?} -->|是| B[Mac mini / 工作站]
    A -->|否| C{需要 iMessage 等 macOS 能力?}
    C -->|是| B
    C -->|否| D[VPS 2-4GB]
```

| Scenario | Recommended configuration |
|---|---|
| Messaging + API calls | VPS 2GB |
| Add automation scripts | VPS 4GB |
| Add browser automation | VPS 8GB or local machine |
| Local LLM | Mac mini M4 or workstation |

The practical reasons to choose a Mac mini: low power consumption (about $2 per month in electricity when always on), fanless and silent, able to run MLX-optimized local models, and direct access to iMessage and Apple Notes.

Cost breakdown:

| Item | Monthly cost |
|---|---|
| Software | $0 (open source) |
| Local machine operation | $0 |
| Basic VPS | $5-10 |
| API (light) | $10-20 |
| API (heavy) | $50-100+ |

To save money, use tiered model calls: route classification, summarization, and formatting to cheaper models, and use strong models only for tasks that require planning or multi-step reasoning.

## 8. Security

It can delete files, execute commands, and send messages, so assume by default that it will make mistakes.

**Runtime environment**

- An isolated VPS or virtual machine; do not install it on a host with production data
- Run it as a dedicated low-privilege user, not as root
- When running in Docker, mount the minimum set of directories, preferably read-only

```dockerfile
FROM node:22-alpine
RUN addgroup -S openclaw && adduser -S openclaw -G openclaw
WORKDIR /app
COPY --chown=openclaw:openclaw . .
RUN npm install
USER openclaw
```

**Tightening permissions**

- Command allowlist: allow only what you actually use, such as `git`, `npm`, and `curl`
- Directory allowlist: no writes outside the working directory; explicitly deny `/etc` and `/root`
- Require manual confirmation for dangerous operations; do not enable a global “auto-approve” switch

**Secrets**

```bash
# 环境变量 + 600 权限，别写进仓库
echo "ANTHROPIC_API_KEY=..." > ~/.openclaw/.env
chmod 600 ~/.openclaw/.env
```

**Network exposure**

Do not expose the gateway port directly to the public internet. For remote access, use an SSH tunnel or a reverse proxy with authentication; restrict outbound traffic as needed, allowing only model API and messaging platform domains.

```bash
sudo ufw default deny incoming
sudo ufw allow from <你的IP> to any port 18789
```

**Privacy**

Prompts sent to cloud models contain your memory content. Switch to a local model for sensitive tasks, periodically clean up outdated entries in `memory/`, and set log retention as short as needed.

## 9. Who It Suits and Who It Doesn't

| Case | Conclusion |
|---|---|
| Comfortable with the command line, want to automate daily tasks | Suitable; start with one platform and one model |
| Privacy-sensitive and able to self-host | Suitable; pair it with a local model |
| Completely non-technical users | Not suitable; setup requires the terminal |
| Need an SLA and compliance certification | Not suitable; this project iterates quickly and has no formal support |
| Zero budget | Not suitable; model APIs are an ongoing cost |

Keep your first deployment to three things or fewer: one platform, one model, one scheduled task. Run it for a week, then decide what to add.

## Related Reading

- [Hermes Agent: a self-hostable open-source AI agent](/en/ai/hermesAgent): another architecture for a gateway-style assistant
- [Getting Started with AI Agent Skills: from concept to a runnable skill pack](/en/ai/agentSkills): how to write and load skill packs

## References

- [OpenClaw website](https://openclaw.ai/)
- [OpenClaw GitHub repository](https://github.com/openclaw/openclaw)
- [Installation video tutorial](https://www.youtube.com/watch?v=Qkqe-uRhQJE)
- [Community Discord](https://discord.gg/openclaw)