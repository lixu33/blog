---
isTimeLine: true
title: Hermes Agent：可自托管的开源 AI 智能体
description: Hermes Agent 是 Nous Research 开源的 MIT 许可智能体，把任务过程沉淀为可复用的技能文件，在消息网关里长期在线。内容覆盖记忆与检索、cron 调度、子智能体等机制，以及安装、模型配置、平台接入、Docker 与 VPS 部署步骤和成本估算。
date: 2026-08-01
updated: 2026-12-26
tags:
- AI Agent
- 开源工具
- 自我进化
- 个人助理
categories:
- 人工智能
- AI
- 人工智能应用
head:
  - - meta
    - name: keywords
      content: Hermes Agent,Hermes Agent 教程,Hermes Agent 安装,AI智能体,AI Agent,开源AI,自我进化,持久记忆,Skills,自动化,Nous Research,消息机器人,自托管,消息网关,cron
---

# Hermes Agent：可自托管的开源 AI 智能体

想在服务器上挂一个能主动发消息、能跑命令、还记得上个月聊过什么的助理，常见做法是自己拼一个 Bot 框架。

再配上定时任务、日志和记忆库，越拼越散。

Hermes Agent（Nous Research 出品，MIT 许可）把这几个部件收进了一个进程。

消息网关接平台，模型层可换供应商，工具层执行实际操作，技能和记忆落盘。

下面按组成部件、安装、模型与平台配置、调度、部署和成本过一遍。

<QuickTake>

- 一个网关进程加一份数据目录（`~/.hermes`）就是全部状态，备份和迁移只需搬这个目录
- 模型与平台都只是配置项：`hermes model` 换模型，`hermes gateway setup` 接平台
- 它能执行 shell、读写文件，权限边界得自己划；先在独立机器或容器里跑

</QuickTake>

## 它是什么

Hermes Agent 是一个自托管的智能体运行时。

本地、VPS、Docker、SSH 目标机、Serverless 沙箱，都能跑。

跟网页版对话产品比，我觉得差别集中在三处。

- 会话之外有状态：对话记录、提炼出的偏好、任务结果都写进本地存储，换会话还能召回
- 有工具：终端命令、文件读写、浏览器操作、网页抓取、代码执行，都在同一个推理循环里
- 可沉淀流程：完成一次复杂任务后，把步骤整理成 `SKILL.md`，下次直接按技能执行

<Diagram name="hermes-parts" caption="六个部件的关系：Gateway 接消息平台，其余五个部件都在同一个进程里" />

<LayerStack :labels="['Gateway', '模型层', '工具层', '记忆', '技能库', '调度']" hint="点一个部件，看它负责什么">

<template #layer0>

接消息平台，维持会话与投递。

</template>

<template #layer1>

调用所选供应商，支持切换与回退。

</template>

<template #layer2>

终端、文件、浏览器、搜索等实际动作。

</template>

<template #layer3>

会话存储、全文检索、用户画像。

</template>

<template #layer4>

按需加载的 `SKILL.md` 目录。

</template>

<template #layer5>

cron 任务，结果投递到指定平台。

</template>

</LayerStack>

## 安装

Linux、macOS、WSL2、Termux 用同一行命令：

```bash
curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash
source ~/.bashrc   # 或 ~/.zshrc
```

Windows 用 PowerShell：

```powershell
iex (irm https://hermes-agent.nousresearch.com/install.ps1)
```

macOS 和 Windows 还有桌面安装包，装完同时带 CLI 和图形界面。

装完先只做一件事：跑通一次干净对话。

```bash
hermes setup    # 交互式向导：选供应商、填 API Key
hermes          # 进入对话
```

起不来或对话报错，先查 `hermes doctor`。

不要急着叠加 gateway、cron、插件，排障面越小越好定位。

## 换模型

模型是配置项，不是绑定关系。

`hermes model` 交互式选择供应商和模型。

单次调用也可以用 `-m` / `--provider` 指定：

```bash
hermes -m <model> --provider <provider>
hermes status           # 看当前模型、provider、各部件状态
hermes fallback         # 主模型失败时的备用供应商
```

可接的供应商包括 Nous Portal、OpenRouter、OpenAI、Anthropic、DeepSeek、z.ai/GLM、Kimi、MiniMax。

任意 OpenAI 兼容端点也能接。

本地推理走 Ollama、vLLM、SGLang，把 base URL 指过去即可。

选型按任务分档比较省钱。

高频轻任务用便宜模型，长链推理用强模型，隐私敏感的任务留在本地模型。

## 接入消息平台

```bash
hermes gateway setup
```

按提示选择平台。

Telegram、Discord、Slack、WhatsApp、Signal、飞书、钉钉、企业微信都行。

向导会引导建 Bot、填 token、取 chat ID。

配好后同一个网关进程可以同时接多个平台，共享同一份记忆和人格设定。

几个实际会踩的点：

- 长轮询与 webhook 二选一：本地或 NAT 后面用长轮询，有公网域名再用 webhook
- 群聊要限制触发范围：否则它对每条消息都响应，烧 token 也扰民
- allowlist 先配好：能私聊它的人应当只有你

## 定时任务与并行

内置 cron 调度器，用自然语言描述任务和投递目标：

```bash
# 每天早上 8 点把日程摘要发到 Telegram
hermes cron add "每天早上8点发送当日日程摘要" --deliver telegram

# 每周五备份并汇报
hermes cron add "每周五17点执行服务器备份并汇报结果" --deliver slack

hermes cron list
hermes cron runs <job>     # 看历史执行记录
```

任务失败时看 `hermes cron doctor` 和 `hermes cron incidents`。

再对比 `hermes cron status`，确认调度器在跑。

需要拆并行工作时，可以派生隔离子智能体分别处理。

多步骤的流水线可以用 `execute_code` 把若干工具调用合并成一次程序化执行。

这样不必每一步都回灌上下文。

cron 适合日报、巡检、备份和定时抓取。

subagent 适合互不依赖的多路调查。

execute_code 适合要循环多次工具调用的确定性流程。

## 部署形态

### VPS

```bash
# 装完直接以前台方式验证，再交给 systemd 或 tmux 常驻
hermes gateway start
```

2 GB 内存的机器足够跑网关加少量 cron。

浏览器自动化要额外留内存。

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

数据全部落在 `/root/.hermes`，容器重建不丢记忆和技能。

要把 API Key 传进去，用环境变量或挂载 config，不要写进镜像层。

### 其他后端

除了本地，它还能把命令放到别的后端执行。

SSH 是网关在本机、命令在远程机执行。

Singularity 面向 HPC 集群。

Modal、Daytona 这类 Serverless 平台空闲休眠、按需唤醒。

Vercel Sandbox 是云端开发环境。

## 成本

软件本身免费，开销在模型和托管。

本地运行或自备主机，$0。

基础 VPS 大约 $5 一个月。

Serverless 闲置休眠，接近 $0。

按量用 API，DeepSeek、GLM 这类每月 $1-20；主要用高端模型会到 $20-100+。

省钱有三招：按任务分级选模型，能本地跑的推理放本地，cron 频率按真实需要设。

别用分钟级轮询。

## 安全边界

它执行的是你账号下的真实命令，风险按这个前提评估。

命令审批：危险操作（删除、写入敏感路径、提权）默认要确认，可以用 allowlist 减少重复确认。

容器隔离：不确定的自动化放进容器，挂载只给需要的目录。

最小凭证：API Key、SSH key 用最小权限的独立凭证，别复用主账号。

审计：定期看会话历史和 cron 执行记录，确认没有越界动作。

## 常见问题对照

| 现象 | 常见原因 |
|---|---|
| 安装后 `hermes` 找不到 | 没重载 shell，PATH 未更新 |
| 对话报 401 / 404 | API Key 或 base URL 配错，`hermes status` 可确认 |
| 网关收不到消息 | 长轮询与 webhook 模式选错，或平台 token 过期 |
| cron 不执行 | 调度器未启动，`hermes cron status` 查看 |
| 上下文越用越大 | 长任务未收敛，改用 subagent 或 `execute_code` 分段 |
| 手机端回复被截断 | 平台单条消息长度限制，长输出改发文件 |

## 相关阅读

- [Hermes Agent 上手：Skill 与定时任务](/ai/hermesAgentGuide)：装好之后怎么写技能、排定时任务
- [OpenClaw 开源 AI 助理部署指南](/ai/openclaw)：同类自托管助理的另一套实现
- [AI Agent Skills 入门：从概念到可运行的技能包](/ai/agentSkills)：给智能体加可复用技能

## 参考

- [Hermes Agent 官方文档](https://hermes-agent.nousresearch.com/docs)
- [Hermes Agent 官网](https://hermes-agent.nousresearch.com)
- [GitHub 仓库](https://github.com/NousResearch/hermes-agent)
- [Nous Research](https://nousresearch.com)
