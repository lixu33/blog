---
isTimeLine: true
title: Hermes Agent 上手：Skill 与定时任务
description: 装好 Hermes Agent 之后怎么让它替你干活：用 SKILL.md 写清流程，用 cron 排定时任务。含 description 的写法、references 拆分、no-agent 脚本模式、投递与时区，以及一个每周博客巡检的实例。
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

装好 Hermes Agent 的人，多半会在聊天框里问几句，然后就搁下了。它能对话，可每天那些重复的活，还是自己在做。

这篇写给已经装好、还没用上 Skill 和 cron 的人。

读完后你手上会有两样东西：一份能被正确触发的 SKILL.md，和一条到点自己跑的巡检任务。

<QuickTake>

- SKILL.md 管「怎么做」：description 写什么时候用，正文写步骤和判据
- cron 管「什么时候做」：no-agent 模式挂脚本，stdout 直接变成消息
- 一个现成例子：这个博客每周一 9:40 的巡检任务

</QuickTake>

## 全景：这个博客的周检是怎么跑起来的

每周一早上 9:40，一条 cron 任务会执行 `blog-weekly-check.sh`。

它查五样：build 能不能过、写作审计有没有退步、隐私扫描、线上链接、封面全不全，然后把结论拼成一段话发出来。一切正常就一行字。

这套东西由两部分拼成：一份 `SKILL.md` 写清「查什么、怎么查」，一条 cron 管「什么时候查」。

| 部件 | 管什么 | 在哪 |
| --- | --- | --- |
| SKILL.md | 步骤和判据 | `~/.hermes/skills/` |
| cron | 时间和投递 | `hermes cron create` |

## SKILL.md：写一份到点能想起你的说明书

一个 skill 就是 `~/.hermes/skills/` 下的一个目录，里面一份 `SKILL.md`。

文件头是 YAML 的 `name` 和 `description`，下面是正文。

Hermes 启动时只把每个技能的 name 和 description 装进上下文，一条几十个 token。

等到它判断手头的事情对得上，才会去读正文。

所以 description 要写「什么时候用」。博客写作那个 skill 写的是「给个人博客写或改文章（选题、成稿、翻译、上线）」，听见「写一篇」才会想起它。

正文写步骤和判据，能照着做就行。`blog-weekly-check` 的骨架是这样：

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

SKILL.md 写长了会撞墙。

`skill_manage` 前面挂了 hook，超过 200 行或 12 KB 直接拒写，提示把细节拆到 `references/`。

所以正文只留步骤和一张目录，细节放 `references/xxx.md`，用到再读。

改已有的 skill 时先读一遍当前文件。凭记忆拼 `old_string`，十次有八次对不上——这坑我踩过不止一次。

更细的加载机制和示例，在[AI Agent Skills 入门](/ai/agentSkills)里。

## cron：到点自己跑

cron 有两种方式。

一种是给一段提示词，每次开一个新会话，让 agent 自己找工具干：

```bash
hermes cron create '0 8 * * *' '读一下今天的公告，三条以内发我' --deliver origin
```

另一种叫 no-agent：挂个脚本，不经过模型，stdout 直接当成消息。博客周检用的是这个：

```bash
hermes cron create '40 9 * * 1' \
  --name 博客周检 \
  --script blog-weekly-check.sh \
  --no-agent \
  --deliver origin \
  --timezone Asia/Shanghai
```

脚本放在 `~/.hermes/scripts/` 下，`.sh` 用 bash 跑，其他后缀按 Python。

没输出就不发消息，巡检类任务都该这样——平平安安就别来打扰。

建完先 `hermes cron list` 看一眼 next run，再 `hermes cron run <id>` 手动跑一次。

只看状态不够：退出码 0 的脚本，正文里也可能写着失败，以发出来的那段文字为准。

一次性任务直接写 ISO 时间，比如 `hermes cron create '2026-12-31T20:00:00' ...`。

## 踩过的坑

- description 写成「这个技能是干什么的」→ 触发不了，要写「什么时候用」
- SKILL.md 太长 → 被 hook 拒，拆 references
- 改 skill 凭记忆拼 old_string → 先读文件
- 只看 cron 状态 → 正文才算数

## 谁适合，谁不适合

每天有固定重复流程的人——备份、巡检、日报、定时汇总——配一份 SKILL.md 加一条 cron，很值。

只是偶尔问几句、没什么固定流程的，聊天框就够了，不用折腾。

## 边界

Hermes 能执行 shell、读写文件，还能替你发消息。先在独立机器或容器里试，别一上来就开生产环境的权限。

key 不写进提示词和 SKILL.md；用环境变量，或者权限 600 的凭据文件。

对外发消息、删文件、花钱这类收不回来的操作，让它先问一句。

## 相关阅读

- [Hermes Agent：可自托管的开源 AI 智能体](/ai/hermesAgent)：整体结构、安装与部署
- [AI Agent Skills 入门：从概念到可运行的技能包](/ai/agentSkills)：SKILL.md 的分层与示例
- [dsh：把 agent 主循环也做成插件](/ai/dsh)：另一种给 agent 加技能的做法

## 参考

- [Hermes Agent 官方文档](https://hermes-agent.nousresearch.com/docs)
- [GitHub 仓库](https://github.com/NousResearch/hermes-agent)
