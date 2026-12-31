---
isTimeLine: true
title: Hermes：所有部件都在一个进程里
description: 从自己拼 Bot、定时任务和记忆库越拼越散说起，讲 Hermes Agent 如何用一个网关进程托管状态、工具、技能与调度，以及安装、换模型、接平台、cron 与子代理、Docker 和 VPS 部署、成本与权限边界的实际取舍。
date: 2026-08-01
updated: 2026-12-31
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

# Hermes：所有部件都在一个进程里

想在服务器上挂一个能主动发消息、能跑命令、还记得上个月聊过什么的助理，通常得自己拼一个 Bot 框架，再补上定时任务、日志和记忆库，组件越加越散。Hermes Agent（Nous Research 出品，MIT 许可）把这些部件收进一个网关进程，全部状态落在 `~/.hermes` 一个目录，备份和迁移只搬这个目录。

<QuickTake>

- 一个网关进程加一份数据目录（`~/.hermes`）就是全部状态，备份和迁移只需搬这个目录
- 模型与平台都只是配置项：`hermes model` 换模型，`hermes gateway setup` 接平台
- 它能执行 shell、读写文件，权限边界得自己划；先在独立机器或容器里跑

</QuickTake>

## 六个部件挤在一个进程

Hermes Agent 是一个自托管的智能体运行时，本地、VPS、Docker、SSH 目标机和 Serverless 沙箱都能跑。进程里同时装着消息网关、模型层、工具层、记忆、技能库和调度六个部件，网关负责接平台并维持会话，其余五个部件共享同一份状态。

跟网页版对话产品相比，差别集中在三处。会话之外有状态，对话记录、提炼出的偏好和任务结果都写进本地存储，换会话还能召回。终端、文件读写、浏览器操作、网页抓取和代码执行在同一个推理循环里，复杂任务完成后还可以把步骤整理成 `SKILL.md`，下次按技能执行。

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

会话存储、全文检索、用户画像。三项都在同一进程里。

</template>

<template #layer4>

按需加载的 `SKILL.md` 目录。

</template>

<template #layer5>

cron 任务，结果投递到指定平台。

</template>

</LayerStack>

## 装完先跑通一次对话

安装脚本覆盖 Linux、macOS、WSL2 和 Termux，命令只有一行。跑完先重新加载 shell 配置：

```bash
curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash
source ~/.bashrc   # 或 ~/.zshrc
```

Windows 改用 PowerShell。安装命令同样只有一行：

```powershell
iex (irm https://hermes-agent.nousresearch.com/install.ps1)
```

macOS 和 Windows 另有桌面安装包，装完同时带 CLI 和图形界面。装完先只做一件事：跑通一次干净对话。

`hermes setup` 是交互式向导，用来选供应商、填 API Key。`hermes` 直接进入对话：

```bash
hermes setup    # 交互式向导：选供应商、填 API Key
hermes          # 进入对话
```

起不来或对话报错，先查 `hermes doctor`。不要急着叠加 gateway、cron 和插件，组件越少，排障面越小。

## 模型只是配置项

模型和供应商都是配置项，`hermes model` 可以交互式切换，单次调用也能用 `-m` / `--provider` 指定。装好之后用 `hermes status` 看当前模型、provider 和各部件状态，主模型失败时由 `hermes fallback` 顶上：

```bash
hermes -m <model> --provider <provider>
hermes status           # 看当前模型、provider、各部件状态
hermes fallback         # 主模型失败时的备用供应商
```

可接的供应商包括 Nous Portal、OpenRouter、OpenAI、Anthropic、DeepSeek、z.ai/GLM、Kimi、MiniMax，任意 OpenAI 兼容端点也能接。本地推理走 Ollama、vLLM、SGLang，把 base URL 指过去即可。选型按任务分档更省钱，高频轻任务用便宜模型，长链推理用强模型，隐私敏感的任务留在本地模型。

## 接平台先管住入口

接入平台从 `hermes gateway setup` 开始，向导会按平台建 Bot、填 token、取 chat ID。Telegram、Discord、Slack、WhatsApp、Signal、飞书、钉钉、企业微信都在支持范围里：

```bash
hermes gateway setup
```

配好后同一个网关进程可以同时接多个平台，共享同一份记忆和人格设定。配置时有几处容易踩：

- 长轮询与 webhook 二选一：本地或 NAT 后面用长轮询，有公网域名再用 webhook
- 群聊要限制触发范围：否则它对每条消息都响应，烧 token 也扰民
- allowlist 先配好：能私聊它的人应当只有你

## cron 与子代理怎么分

内置 cron 调度器用自然语言描述任务和投递目标。任务历史和失败记录都能回查：

```bash
# 每天早上 8 点把日程摘要发到 Telegram
hermes cron add "每天早上8点发送当日日程摘要" --deliver telegram

# 每周五备份并汇报
hermes cron add "每周五17点执行服务器备份并汇报结果" --deliver slack

hermes cron list
hermes cron runs <job>     # 看历史执行记录
```

任务失败时看 `hermes cron doctor` 和 `hermes cron incidents`，再对比 `hermes cron status`，确认调度器在跑。需要拆并行工作时可以派生隔离子智能体，多步骤流水线则用 `execute_code` 把若干工具调用合并成一次程序化执行，不必每一步都回灌上下文。

cron 适合日报、巡检、备份和定时抓取，subagent 适合互不依赖的多路调查，execute_code 适合要循环多次工具调用的确定性流程。按任务形态在这三者里选，长任务才不至于把上下文越滚越大。

## 2 GB 机器能跑网关

### VPS 先前台验证

VPS 上装完先以前台方式验证。`hermes gateway start` 跑通后，再交给 systemd 或 tmux 常驻：

```bash
# 装完直接以前台方式验证，再交给 systemd 或 tmux 常驻
hermes gateway start
```

2 GB 内存的机器足够跑网关加少量 cron。浏览器自动化要额外留内存。

### Docker 只挂数据目录

Docker 部署的核心是把数据目录挂出来。镜像只装程序，Dockerfile 和 compose 文件分别定义镜像与卷：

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

数据全部落在 `/root/.hermes`，容器重建不丢记忆和技能。要把 API Key 传进去，用环境变量或挂载 config，不要写进镜像层。

### 其他后端按需选

除了本地，它还能把命令放到别的后端执行。SSH 把网关留在本机、命令放到远程机，Singularity 面向 HPC 集群。Modal、Daytona 这类 Serverless 平台空闲休眠、按需唤醒，Vercel Sandbox 则是云端开发环境。

## 成本在模型和托管

软件本身免费，开销在模型和托管。本地运行或自备主机是 $0，基础 VPS 大约 $5 一个月，Serverless 闲置休眠接近 $0。按量用 API 时，DeepSeek、GLM 这类每月 $1-20，主要用高端模型会到 $20-100+。

省钱有三招：按任务分级选模型，能本地跑的推理放本地，cron 频率按真实需要设。别用分钟级轮询。

## 它执行的是真实命令

它执行的是你账号下的真实命令，风险要按这个前提评估。危险操作（删除、写入敏感路径、提权）默认要确认，可以用 allowlist 减少重复确认。

不确定的自动化放进容器隔离，挂载只给需要的目录，API Key 和 SSH key 用最小权限的独立凭证，别复用主账号。会话历史和 cron 执行记录要定期看，确认没有越界动作。

## 报错先查这六处

大部分启动和配置问题都能从现象直接对到原因。先按表格排查，再去看日志和 `hermes status`，比反复重装省时间。

| 现象 | 常见原因 |
|---|---|
| 安装后 `hermes` 找不到 | 没重载 shell，PATH 未更新 |
| 对话报 401 / 404 | API Key 或 base URL 配错，`hermes status` 可确认 |
| 网关收不到消息 | 长轮询与 webhook 模式选错，或平台 token 过期 |
| cron 不执行 | 调度器未启动，`hermes cron status` 查看 |
| 上下文越用越大 | 长任务未收敛，改用 subagent 或 `execute_code` 分段 |
| 手机端回复被截断 | 平台单条消息长度限制，长输出改发文件 |

## 相关阅读

- [每周一 9:40：Skill 与 cron 巡检](/ai/hermesAgentGuide)：装好之后怎么写技能、排定时任务
- [OpenClaw：消息、记忆与权限](/ai/openclaw)：同类自托管助理的另一套实现
- [Agent Skills：一份 SKILL.md 的差距](/ai/agentSkills)：给智能体加可复用技能

## 参考

- [Hermes Agent 官方文档](https://hermes-agent.nousresearch.com/docs)
- [Hermes Agent 官网](https://hermes-agent.nousresearch.com)
- [GitHub 仓库](https://github.com/NousResearch/hermes-agent)
- [Nous Research](https://nousresearch.com)
