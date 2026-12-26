---
isTimeLine: true
title: Hermes Agent 上手：Skill 与定时任务
description: 装好 Hermes Agent 之后的两个上手动作：用 SKILL.md 把重复流程写下来，用 cron 让它在固定时间自己跑。包含 description 的写法、references 拆分、no-agent 脚本模式、投递与时区设置，还带一个每周博客巡检脚本。
date: 2026-12-26
updated: 2026-12-26
tags:
- AI Agent
- 开源工具
- 个人助理
categories:
- 人工智能
- AI
- 人工智能应用
head:
- - meta
  - name: keywords
    content: Hermes Agent, Hermes Agent 教程, Skill, SKILL.md, cron, 定时任务, no-agent, 自动化, 自托管
---

# Hermes Agent 上手：Skill 与定时任务

装完 Hermes Agent，聊两句，能回答问题了。

接下来大部分人卡在同一个地方：每天重复做的事，还是自己一件件点。

这篇只讲两件事：怎么把你的流程写成 Skill，让它照着做；怎么用 cron 让它在固定时间跑一轮。

整体结构、安装和模型配置，见[上一篇](/ai/hermesAgent)。

## Skill：把流程写下来

Skill 是一个目录，核心是一份 `SKILL.md`，开头是 YAML 的 `name` 和 `description`。

放在 `~/.hermes/skills/` 下面，Hermes 启动时会把所有技能的这两个字段列出来。

平时它只看见名称和描述，几十个 token；判断这件事用得上，才去读正文。

所以 description 是触发器，不是简介：写清楚「什么时候用」。

例如博客写作那个 skill，description 写的是「给个人博客写或改文章（选题、成稿、翻译、上线）」。

正文写步骤和判据，写成能照着做的动作，不写形容词。

```markdown
---
name: blog-weekly-check
description: Use when 要做每周博客巡检：build、写作审计、链接检查。
---

# 博客周检

1. 跑 `node scripts/writing-audit.mjs`，看汇总行是否全绿
2. 跑 `pnpm build`，失败就把最后 20 行日志贴出来
3. 输出三行以内的摘要
```

一个真实踩过的坑：写太长会被拦下来。

我给 `skill_manage` 挂了一个前置 hook：SKILL.md 超过 200 行或 12 KB 就拒绝写入，提示把明细拆到 `references/` 下。

正文只留步骤和一张路由表，长内容放 `references/xxx.md`，命中再读。

改已有 skill 也一样，先去读当前文本再改，别凭记忆拼 `old_string`。

Skill 的加载机制、三级结构和更多示例，见[AI Agent Skills 入门](/ai/agentSkills)。

## cron：在固定时间自己跑

cron 任务有两种：给一段提示词，或者挂一个脚本。

给提示词的，每次开一个新会话，自己调工具把事做了，比如 `hermes cron create '0 8 * * *' '读一下今天的公告，三条以内发我' --deliver origin`。

no-agent 的，不经过模型，直接跑脚本，stdout 就是发给你的消息。

博客周检用的是后一种：

```bash
hermes cron create '40 9 * * 1' \
  --name 博客周检 \
  --script blog-weekly-check.sh \
  --no-agent \
  --deliver origin \
  --timezone Asia/Shanghai
```

脚本放在 `~/.hermes/scripts/` 下，`.sh` 用 bash 跑，其余用 Python。

它在本地做 build、写作审计、隐私扫描、线上链接检查和封面检查，把结论合成一段文字。

有输出才发消息，空输出就是静默。

这条规矩对看门狗类任务很重要：一切正常就什么都不说，有异常才吵你。

建完先 `hermes cron list` 看 next run 对不对，再 `hermes cron run <id>` 手动跑一次。

验收时看交付出来的正文，别看状态：脚本正常退出，正文里也可能写着失败。

一次性任务直接写 ISO 时间，比如 `hermes cron create '2026-12-31T20:00:00' --timezone Asia/Shanghai ...`。

## 边界

Hermes 能执行 shell、读写文件，还能替你发消息。先在单独的机器或容器里跑，别一上来就给生产环境权限。

密钥不写进提示词，也不要写进 SKILL.md；用环境变量或权限 600 的凭据文件。

对外发消息、删文件、花钱这类收不回来的事，让它先问一句再做。

## 相关阅读

- [Hermes Agent：可自托管的开源 AI 智能体](/ai/hermesAgent)：整体结构、安装与部署
- [AI Agent Skills 入门：从概念到可运行的技能包](/ai/agentSkills)：SKILL.md 的分层与示例
- [dsh：把 agent 主循环也做成插件](/ai/dsh)：另一种给 agent 加技能的做法

## 参考

- [Hermes Agent 官方文档](https://hermes-agent.nousresearch.com/docs)
- [GitHub 仓库](https://github.com/NousResearch/hermes-agent)
