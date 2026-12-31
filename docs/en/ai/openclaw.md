---
isTimeLine: true
title: "OpenClaw: Messages, Memory & Permissions"
description: Starting from sending a command from your phone, having the server execute it, and returning the result to the chat window, this unpacks gateway authentication, context assembly, and the tool loop; the benefits and bloat costs of Markdown memory; integrations with platforms such as Telegram; systemd and crontab persistence; choosing between a 2C2G VPS and a Mac mini; and how to define runtime environment and permission boundaries.
date: 2026-01-26
updated: 2026-12-31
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
    content: OpenClaw,AI Assistant,AI Agent,Open Source AI,Personal Assistant,Automation,Claude,ChatGPT,Messaging bot,Self-hosted,systemd,Privilege Isolation
translatedFrom: 83fe704c3c5bb98b
---
# OpenClaw: Messages, Memory & Permissions

Send "tidy up the desktop" on your phone, and a machine on the server actually executes it, then returns the result to the same chat window. OpenClaw is a self-hosted, message-first assistant: there is no cloud control plane, all logic runs in local processes, the gateway runs on your own machine, memory is a set of Markdown files in `~/.openclaw/memory/`, model calls use your own API Key, and when the machine is off, it is offline.

Web-based chat products require people to open them and ask questions proactively, and the context is gone once the conversation ends. Once the assistant is placed in familiar windows such as Telegram or WhatsApp, the entry point eliminates the step of switching apps, voice messages can be converted to text, and the gateway can also check conditions on a cron schedule and proactively send messages when they match, without anyone being present.

These capabilities also imply permissions: it runs with the permissions of the current account and needs to execute shell commands, read and write files, and call external APIs on the local machine. The deployer bears the consequences of mistakes and prompt injection. Therefore, for the first deployment, do not put it on a host with production data; isolate it first, then add features.

<QuickTake>

- The gateway process runs on your own machine, and memory is a set of Markdown files in `~/.openclaw/memory/`
- Multiple platforms can be connected at the same time: Telegram has the simplest configuration, WhatsApp requires QR code scanning, and iMessage depends on an always-on Mac
- Use systemd for daemonization; system crontab is more reliable for scheduled tasks
- If you only use APIs, a 2C2G VPS is enough; only use a Mac mini if you need local models

</QuickTake>

<Compare left="Web chat" right="OpenClaw">

<template #left>

- Entry point: open a website or app
- Memory: a single session
- Proactivity: passively waits for commands
- Data location: vendor cloud

</template>

<template #right>

- Entry point: everyday messaging apps
- Memory: stored long-term in local files
- Proactivity: proactive push via cron
- Data location: your own machine

</template>

</Compare>

## Authenticate Messages First: the Gateway's Four Steps

The gateway is called a gateway because it manages four things at once: multi-platform inbox, session state, scheduled tasks, and external service connections. The path of a request can be broken down into the following four steps:

<Diagram name="openclaw-arch" caption="Messaging apps ⇄ Gateway ⇄ AI model / tools: requests, calls, and replies all pass through the gateway" />

<Steps :labels="['Authentication', 'Assemble context', 'Call model', 'Reply to original session']">

<template #step0>

A message comes in from the platform, and the gateway authenticates it (whether the user is in the allowlist).

</template>

<template #step1>

System prompt, relevant memory files, available tools.

</template>

<template #step2>

If the model returns a tool call, execute it and feed the result back, looping until it stops calling tools.

</template>

<template #step3>

The output returns to the original session thread.

</template>

</Steps>

Tool calls loop until the model no longer calls tools, and the results are fed back within the same turn. Proactive notifications follow the same inference chain; only the starting point changes to a cron trigger, and then they are delivered to the specified session.

The data boundary of the local runtime is clear: messages, memory, and script configurations stay on this machine, and only model calls still go out to the network unless you switch to a local model. Prompts sent to cloud models therefore carry memory content, so sensitive tasks should switch to a local model.

<Diagram name="openclaw-boundary" caption="Data boundary: gateway, filesystem, and local stores are on the machine; model calls go out over the API" />

## Memory Is Files: Easy to Edit, but It Accumulates

Memory is a set of Markdown files in a directory, not a database. Daily notes record what happened that day; `preferences.md` and `context.md` record long-lived preferences and background. The directory structure has only these few levels:

```
~/.openclaw/
├── memory/
│   ├── 2026-01-20-daily.md
│   └── 2026-01-26-daily.md
├── preferences.md
└── context.md
```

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

The benefits of this design are very practical: you can open it directly in Obsidian, search it with grep, version it with git, and take it away as a package. The cost is also direct: files accumulate over time, and long-context scenarios need periodic cleanup of stale entries.

## The More Platforms You Connect, the More Group Chats Need Rules

Multiple platforms can be connected at the same time and share the same memory; group chats must have trigger rules set first, otherwise every message enters inference. The integration methods and prerequisites vary considerably across platforms; check this table before choosing:

| Platform | Notes |
|---|---|
| Telegram | Simplest configuration, first choice for beginners |
| WhatsApp | Good mobile experience, requires QR code binding |
| Discord / Slack | Team scenarios |
| iMessage | Depends on BlueBubbles and requires an always-on Mac |
| Signal | Privacy-first |
| Matrix / Teams | Self-hosted or enterprise environments |

## Send a Message First After Installation: From Script to Wizard

On macOS and Linux, installation requires only one command. The script creates the `~/.openclaw` directory and enters the setup wizard, where you select a model provider, enter an API Key, and choose a messaging platform in sequence:

```bash
# macOS / Linux
curl -fsSL https://openclaw.ai/install.sh | bash
```

Telegram integration takes three steps: send `/newbot` in @BotFather to get a token and enter it in the wizard; then send a message to your own bot and use `getUpdates` to get the chat_id.

```bash
# 1. 在 Telegram 里找 @BotFather，发送 /newbot，拿到 token
# 2. 把 token 填进向导
# 3. 给自己的 bot 发一条消息，然后取 chat_id
curl "https://api.telegram.org/bot<TOKEN>/getUpdates"
```

The configuration file is at `~/.openclaw/openclaw.json`, logs are in `~/.openclaw/logs/`, and memory is in `~/.openclaw/memory/`. After installation, first send "What can you do" to verify the pipeline; once it works, add integrations.

## Who Restarts a Crashed Process: systemd and crontab

On a VPS, hand it to systemd; if the process crashes, it restarts automatically, and it also starts on boot. The gateway listens on 18789, and the service unit writes `ExecStart`, the restart policy, and the stop method together:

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

After writing the unit file, reload with `systemctl daemon-reload`, then use `enable --now` to enable it at boot; one line of `status` shows whether the process is up.

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now openclaw-gateway.service
sudo systemctl status openclaw-gateway
```

There are two ways to run scheduled tasks: system crontab calls a script, or use the gateway's built-in scheduler. System crontab is more reliable and easier to inspect, making it suitable for fixed scripts:

```bash
# 每天 8 点简报，每周五 17 点周报
0 8 * * *  ~/.openclaw/skills/daily-briefing.sh
0 17 * * 5 ~/.openclaw/skills/weekly-summary.sh
```

In the script, it is recommended to `cd` to a fixed working directory and explicitly load environment variables. The cron environment differs from a login shell; this is the most common "works manually, fails on schedule" issue.

## Is 2C2G Enough: Only Go Mac mini for Local Models

Photos of "a bunch of Mac minis running OpenClaw" can make people think a Mac is required; the actual decision order is whether you need local models, whether you need macOS-exclusive capabilities, and if neither, go with a VPS.

If you only connect messaging and API calls, a VPS with 2GB of memory is enough; add automation scripts and go to 4GB; add browser automation and go to 8GB or a local machine directly; if you really need a local LLM, go with a Mac mini M4 or a workstation.

The practical reasons to choose a Mac mini: low power consumption, with an always-on monthly electricity cost of about $2; fanless and silent; capable of running MLX-optimized local models; iMessage and Apple Notes are directly available.

In terms of cost, the software is open source at $0, and running it on your own machine is also $0; a basic VPS is $5-10 per month, light API use is $10-20, and heavy use is $50-100+. The way to save money is tiered calls: classification, summarization, and formatting go to cheaper models, while only tasks that require planning or multi-step reasoning use strong models.

## It Can Delete Files: How to Draw the Permission Boundaries

It can delete files, execute commands, and send messages, so assume by default that it will make mistakes. Isolate the runtime environment, permission allowlists, secrets, network surface, and memory privacy with their own layers—if any one of the five layers is missing, containment is incomplete.

For the runtime environment, use a dedicated VPS or VM, not a host with production data; run as a dedicated low-privilege user, not root; when running in Docker, mount only the minimum directories, preferring read-only.

```dockerfile
FROM node:22-alpine
RUN addgroup -S openclaw && adduser -S openclaw -G openclaw
WORKDIR /app
COPY --chown=openclaw:openclaw . .
RUN npm install
USER openclaw
```

Permission lockdown relies on three things. The command allowlist should only permit commands you actually need, such as `git`, `npm`, and `curl`; the directory allowlist should make everything outside the working directory non-writable, with `/etc` and `/root` explicitly denied; dangerous operations should require manual confirmation—do not enable a global "auto-approve" switch.

Store secrets in environment variables with 600 permissions, never in the repository; locally, keep them in `~/.openclaw/.env`, readable only by the user running the gateway, with just two commands:

```bash
# 环境变量 + 600 权限，别写进仓库
echo "ANTHROPIC_API_KEY=..." > ~/.openclaw/.env
chmod 600 ~/.openclaw/.env
```

Do not expose the gateway port directly to the public internet; use an SSH tunnel for remote access, or a reverse proxy with authentication. Restrict outbound traffic as needed, allowing only model APIs and messaging platform domains; for inbound rules, you can start by using ufw to restrict access to a single source IP:

```bash
sudo ufw default deny incoming
sudo ufw allow from <你的IP> to any port 18789
```

Prompts sent to cloud models include memory content, so switch to a local model for sensitive tasks; periodically clean up expired entries in `memory/`, and set log retention periods shorter as needed—don't let old context linger on disk.

## Who Should Use It: Start with Only Three Things

It suits people comfortable with the command line who want to automate daily tasks—start with a single platform and a single model; it suits privacy-sensitive users who can self-host—pair it with a local model. It is not suitable for completely non-technical users, since configuration happens in the terminal; not for those requiring SLAs or compliance certifications, as the project iterates quickly and offers no formal support; and not for zero-budget users, since model APIs are an ongoing cost.

Keep the first deployment to three things or fewer: one platform, one model, one scheduled task. Run it for a week first, then decide what to add—don't connect all platforms and automations right away.

## Related Reading

- [Hermes: All Components in One Process](/en/ai/hermesAgent): Another architecture for a gateway-style assistant
- [Agent Skills: The Gap in a SKILL.md](/en/ai/agentSkills): How to write and load skill packages

## References

- [OpenClaw Official Website](https://openclaw.ai/)
- [OpenClaw GitHub Repository](https://github.com/openclaw/openclaw)
- [Installation Video Tutorial](https://www.youtube.com/watch?v=Qkqe-uRhQJE)
- [Community Discord](https://discord.gg/openclaw)