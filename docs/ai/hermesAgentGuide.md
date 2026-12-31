---
isTimeLine: true
title: 每周一 9:40：Skill 与 cron 巡检
description: 从每周一 9:40 自动执行的巡检任务出发，讲清 SKILL.md 的 description 何时触发、正文超 200 行如何拆 references，以及 cron 的 no-agent 脚本模式、投递时区和首次验证。
date: 2026-12-26
updated: 2026-12-31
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
# 每周一 9:40：Skill 与 cron 巡检

每周一早上 9:40，一条 cron 任务会执行 `weekly-check.sh`，检查 build 能不能过、线上页面有没有坏链、封面是否齐全，再把结论拼成一段话发出来。一切正常时它只回一行字。

装好 Hermes Agent 的人，多半会在聊天框里问几句，然后就搁下了；它能对话，可每天那些重复的活，还是自己在做。要补上的就是两样东西：一份能被正确触发的 `SKILL.md`，和一条到点自己跑的巡检任务。

<QuickTake>

- SKILL.md 管「怎么做」：description 写什么时候用，正文写步骤和判据
- cron 管「什么时候做」：no-agent 模式挂脚本，stdout 直接变成消息
- 一个现成例子：每周一 9:40 的站点巡检任务

</QuickTake>

## 一条巡检任务：两份文件的分工

巡检脚本自己只管查，什么时候跑、结果发给谁由 cron 决定，查什么、查到什么程度算失败则写在 skill 里。两者在磁盘上的位置和创建方式完全不同：

| 部件 | 管什么 | 在哪 |
| --- | --- | --- |
| SKILL.md | 步骤和判据 | `~/.hermes/skills/` |
| cron | 时间和投递 | `hermes cron create` |

## description 写何时触发，不写功能

一个 skill 就是 `~/.hermes/skills/` 下的一个目录，里面一份 `SKILL.md`，文件头是 YAML 的 `name` 和 `description`，下面是正文。Hermes 启动时只把每个技能的 name 和 description 装进上下文，一条几十个 token，等到它判断手头的事情对得上，才会去读正文。

因此 description 要写「什么时候用」：一个改稿的 skill 写「给中文稿顺句子、改错别字」，你说「帮我捋一捋这篇」时它才会想起它；写成「这个技能是干什么的」则触发不了。

## 正文只留步骤：超 200 行拆 references

正文写步骤和判据，能照着做就行，`weekly-check` 的骨架是这样，文件头之外只留三条可执行动作，每条都带命令或输出格式：

```markdown
---
name: weekly-check
description: Use when 要做每周巡检：build、链接和封面检查。
---

# 每周巡检

1. 跑 `pnpm build`，失败就把最后 20 行日志贴出来
2. 跑 `node scripts/check-links.mjs`，列出 404 的链接
3. 输出三行以内的摘要
```

SKILL.md 写长了会撞墙：`skill_manage` 前面挂了 hook，超过 200 行或 12 KB 直接拒写，提示把细节拆到 `references/`。所以正文只留步骤和一张目录，细节放 `references/xxx.md`，用到再读。

改已有的 skill 时先读一遍当前文件，凭记忆拼 `old_string`，十次有八次对不上——这坑我踩过不止一次。更细的加载机制和示例在[AI Agent Skills 入门](/ai/agentSkills)里。

## cron 两种模式：stdout 直接变消息

cron 有两种方式，差别在是否需要模型现场判断。一种是给一段提示词，每次开一个新会话，让 agent 自己找工具干，不用预写脚本：

```bash
hermes cron create '0 8 * * *' '读一下今天的公告，三条以内发我' --deliver origin
```

另一种叫 no-agent：挂个脚本，不经过模型，stdout 直接当成消息；输出什么就发什么，每周巡检这种固定流程用的就是它：

```bash
hermes cron create '40 9 * * 1' \
  --name 每周巡检 \
  --script weekly-check.sh \
  --no-agent \
  --deliver origin \
  --timezone Asia/Shanghai
```

脚本放在 `~/.hermes/scripts/` 下，`.sh` 用 bash 跑，其他后缀按 Python。没输出就不发消息，巡检类任务都该这样——平平安安就别来打扰。

## 建完先手动跑：退出码 0 不算数

建完先 `hermes cron list` 看一眼 next run，再 `hermes cron run <id>` 手动跑一次。只看状态不够：退出码 0 的脚本，正文里也可能写着失败，以发出来的那段文字为准；一次性任务则不用 cron 表达式，直接写 ISO 时间，比如 `hermes cron create '2026-12-31T20:00:00' ...`。

## 谁该配 cron：每天重复的那几件事

每天有固定重复流程的人——备份、巡检、日报、定时汇总——配一份 SKILL.md 加一条 cron 很值。只是偶尔问几句、没什么固定流程的，聊天框就够了，不用折腾。

## 能执行 shell：边界先收紧

Hermes 能执行 shell、读写文件，还能替你发消息，所以先在独立机器或容器里试，别一上来就开生产环境的权限。key 不写进提示词和 SKILL.md，用环境变量，或者权限 600 的凭据文件；对外发消息、删文件、花钱这类收不回来的操作，让它先问一句。

## 相关阅读

- [Hermes：所有部件都在一个进程里](/ai/hermesAgent)：整体结构、安装与部署
- [Agent Skills：一份 SKILL.md 的差距](/ai/agentSkills)：SKILL.md 的分层与示例
- [DeepSeek Harness 定制：插件、配置与沙箱](/ai/dsh)：另一种给 agent 加技能的做法

## 参考

- [Hermes Agent 官方文档](https://hermes-agent.nousresearch.com/docs)
- [GitHub 仓库](https://github.com/NousResearch/hermes-agent)
