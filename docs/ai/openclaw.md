---
isTimeLine: true
title: OpenClaw：消息、记忆与权限
description: 从手机发一句指令、服务器执行再把结果发回聊天窗口讲起，拆开网关的鉴权、上下文组装与工具循环，Markdown 记忆的收益与膨胀代价，Telegram 等平台接入、systemd 与 crontab 常驻、2C2G VPS 与 Mac mini 的选型，以及运行环境和权限边界的划法。
date: 2026-01-26
updated: 2026-12-31
tags:
- AI Agent
- 开源工具
- 自动化
- 个人助理
categories:
- 人工智能
- AI
- 人工智能应用
head:
- - meta
  - name: keywords
    content: OpenClaw,AI助理,AI Agent,开源AI,个人助理,自动化,Claude,ChatGPT,消息机器人,自托管,systemd,权限隔离
---

# OpenClaw：消息、记忆与权限

在手机上发一句「把桌面收拾一下」，服务器上的机器真的去执行，结果又回到同一个聊天窗口。OpenClaw 是一套自托管的消息优先助理：没有云端控制面，所有逻辑都在本机进程里，网关跑在自己的机器上，记忆是 `~/.openclaw/memory/` 里的一批 Markdown 文件，模型调用走自己配的 API Key，机器关机它就下线。

网页版对话产品要人主动打开、主动提问，对话结束上下文就没了；把助理放进 Telegram、WhatsApp 这类常用窗口后，入口省掉了切应用的步骤，语音消息也能转成文字，网关还会按 cron 检查条件，命中就主动发消息，不用人在场。

这些能力同时意味着权限：它拿的是当前账号的权限，要在本机执行 shell、读写文件、调外部 API，误操作和提示注入的后果都由部署者承担。第一次部署因此不要放在有生产数据的主机上，先隔离再上功能。

<QuickTake>

- 网关进程跑在自己机器上，记忆是 `~/.openclaw/memory/` 里的一批 Markdown 文件
- 多平台可同时接：Telegram 配置最简单，WhatsApp 需扫码，iMessage 依赖一台常开的 Mac
- 常驻交给 systemd，定时任务用系统 crontab 更稳
- 只走 API 的话 2C2G 的 VPS 够用，要本地模型才上 Mac mini

</QuickTake>

<Compare left="网页版对话" right="OpenClaw">

<template #left>

- 入口：打开网站或 App
- 记忆：单次会话
- 主动性：被动等指令
- 数据位置：厂商云端

</template>

<template #right>

- 入口：常用消息应用
- 记忆：本地文件长期保存
- 主动性：cron 主动推送
- 数据位置：自己的机器

</template>

</Compare>

## 消息进来先鉴权：网关的四步

网关之所以叫网关，是因为它同时管四件事：多平台收件箱、会话状态、定时任务和外部服务连接。一次请求的路径可以拆成下面四步：

<Diagram name="openclaw-arch" caption="消息应用 ⇄ Gateway ⇄ AI 模型 / 工具：请求、调用和回复都经过网关" />

<Steps :labels="['鉴权', '组装上下文', '调模型', '回原会话']">

<template #step0>

消息从平台进来，网关做鉴权（是不是 allowlist 里的用户）。

</template>

<template #step1>

系统提示、相关记忆文件、可用工具。

</template>

<template #step2>

模型返回工具调用就执行，把结果回灌，循环到不再调工具。

</template>

<template #step3>

输出回到原会话线程。

</template>

</Steps>

工具调用会循环到模型不再调工具为止，结果都在同一轮里回灌。主动通知走的是同一条推理链，只是起点换成 cron 触发，再投递到指定会话。

本地运行时的数据边界很明确：消息、记忆和脚本配置留在这台机器上，只有模型调用仍然出网，除非换成本地模型。发到云端模型的提示词因此会带上记忆内容，敏感任务要切本地模型。

<Diagram name="openclaw-boundary" caption="数据边界：网关、文件系统、本地库在本机，模型调用走 API 出网" />

## 记忆就是文件：好改，也会越积越多

记忆是目录下的一批 Markdown，不是数据库。每日笔记记当天发生了什么，`preferences.md` 和 `context.md` 记长期有效的偏好与背景，目录结构只有这么几层：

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

这种设计的好处很实在：可以用 Obsidian 直接打开、用 grep 搜、用 git 版本化，打包就走。代价也直接：文件会越积越多，长上下文场景要定期清理过时条目。

## 平台接得越多，群聊越要设规则

多平台可以同时接，共享同一份记忆；群聊务必先设触发规则，否则每条消息都会进推理。各平台的接入方式和前置条件差别不小，选之前先看这张表：

| 平台 | 备注 |
|---|---|
| Telegram | 配置最简单，新手首选 |
| WhatsApp | 移动端体验好，需扫码绑定 |
| Discord / Slack | 团队场景 |
| iMessage | 依赖 BlueBubbles，需要一台常开的 Mac |
| Signal | 隐私优先 |
| Matrix / Teams | 自建或企业环境 |

## 装完先发一句：从脚本到向导

macOS 和 Linux 上，安装只需要一条命令。脚本会建 `~/.openclaw` 目录并进入配置向导，依次选模型供应商、填 API Key、选消息平台：

```bash
# macOS / Linux
curl -fsSL https://openclaw.ai/install.sh | bash
```

Telegram 的接入分三步：在 @BotFather 里发 `/newbot` 拿到 token，填进向导；然后给自己的 bot 发一条消息，用 `getUpdates` 取 chat_id。

```bash
# 1. 在 Telegram 里找 @BotFather，发送 /newbot，拿到 token
# 2. 把 token 填进向导
# 3. 给自己的 bot 发一条消息，然后取 chat_id
curl "https://api.telegram.org/bot<TOKEN>/getUpdates"
```

配置文件在 `~/.openclaw/openclaw.json`，日志在 `~/.openclaw/logs/`，记忆在 `~/.openclaw/memory/`。装完先发一句「你能做什么」验证链路，链路通了再往上加集成。

## 进程崩了谁拉起：systemd 与 crontab

VPS 上交给 systemd，进程崩了自动拉起，开机也会跟着起。网关监听 18789，服务单元把 `ExecStart`、重启策略和停止方式写在一起：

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

单元文件写好后，用 `systemctl daemon-reload` 重载，再 `enable --now` 设成开机自启；`status` 一行能看出进程有没有起来。

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now openclaw-gateway.service
sudo systemctl status openclaw-gateway
```

定时任务有两种做法：系统 crontab 调脚本，或者用网关自带的调度。系统 crontab 更稳、更容易查，适合固定脚本：

```bash
# 每天 8 点简报，每周五 17 点周报
0 8 * * *  ~/.openclaw/skills/daily-briefing.sh
0 17 * * 5 ~/.openclaw/skills/weekly-summary.sh
```

脚本里建议固定 `cd` 到工作目录并显式加载环境变量。cron 的环境和登录 shell 不一样，这是最常见的「手动能跑、定时不跑」。

## 2C2G 够不够：本地模型才上 Mac mini

「一堆 Mac mini 跑 OpenClaw」的照片容易让人以为必须买 Mac；实际的选择顺序是，要不要本地模型，要不要 macOS 独占能力，都不需要就上 VPS。

只接消息和 API 调用，2GB 内存的 VPS 就够；加自动化脚本上 4GB，加浏览器自动化上 8GB 或直接本地机；真要本地 LLM，上 Mac mini M4 或工作站。

选 Mac mini 的实际理由：功耗低，常年开机每月电费约 2 美元；无风扇静音；能跑 MLX 优化的本地模型；iMessage 与 Apple Notes 可直接用。

成本方面，软件开源是 $0，自己机器跑也是 $0；基础 VPS 每月 $5-10，API 轻度用 $10-20，重度 $50-100+。省钱的做法是分级调用：分类、摘要、格式整理交给便宜模型，需要规划或多步推理的任务才用强模型。

## 它能删文件：权限边界怎么划

它能删文件、执行命令、发消息，所以默认假设它会做错。运行环境、权限白名单、密钥、网络面和记忆隐私要各自收一层，五层缺一层都不算收完。

运行环境上，用独立的 VPS 或虚拟机，不要装在有生产数据的主机；用专用低权限用户运行，不要用 root；在 Docker 里跑时只挂载最小目录，只读优先。

```dockerfile
FROM node:22-alpine
RUN addgroup -S openclaw && adduser -S openclaw -G openclaw
WORKDIR /app
COPY --chown=openclaw:openclaw . .
RUN npm install
USER openclaw
```

权限收敛靠三件事。命令白名单只放行 `git`、`npm`、`curl` 这类确实要用的；目录白名单规定工作目录之外不可写，`/etc`、`/root` 单独拒绝；危险操作走人工确认，不要给全局的「自动批准」开关。

密钥用环境变量加 600 权限，别写进仓库；本机放在 `~/.openclaw/.env` 里，只让运行网关的用户能读，命令只有两行：

```bash
# 环境变量 + 600 权限，别写进仓库
echo "ANTHROPIC_API_KEY=..." > ~/.openclaw/.env
chmod 600 ~/.openclaw/.env
```

网关端口不要直接暴露公网，远程访问走 SSH 隧道，或者反代加认证。出站按需限制，只放行模型 API 和消息平台域名，入站规则可以先用 ufw 收紧到单个来源 IP：

```bash
sudo ufw default deny incoming
sudo ufw allow from <你的IP> to any port 18789
```

发到云端模型的提示词包含记忆内容，敏感任务切本地模型；`memory/` 里的过期条目定期清理，日志的保留时间也按需设短，别让旧上下文长期留在磁盘上。

## 谁该用：第一次只放三样东西

会命令行、想自动化日常的人适合，先从单平台单模型起步；隐私敏感又能自建的人适合，配本地模型。完全非技术用户不适合，配置门槛在终端；需要 SLA 与合规认证不适合，项目迭代快、无正式支持；零预算也不适合，模型 API 是持续开销。

第一次部署控制在三件事以内：一个平台、一个模型、一个定时任务。先跑通一周，再决定加什么功能，别一上来就把所有平台和自动化都接上。

## 相关阅读

- [Hermes：所有部件都在一个进程里](/ai/hermesAgent)：网关型助理的另一种架构
- [Agent Skills：一份 SKILL.md 的差距](/ai/agentSkills)：技能包怎么写、怎么加载

## 参考

- [OpenClaw 官网](https://openclaw.ai/)
- [OpenClaw GitHub 仓库](https://github.com/openclaw/openclaw)
- [安装视频教程](https://www.youtube.com/watch?v=Qkqe-uRhQJE)
- [社区 Discord](https://discord.gg/openclaw)
