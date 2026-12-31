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

周一早上 9:40，聊天窗口会收到一条 `weekly-check.sh` 的输出：build 能不能过、线上页面有没有坏链、封面齐不齐，拼成一段话。一切顺利的话，只有一行字。

装好 Hermes Agent 之后在聊天框里试几句就搁下的人不少——它能聊，可每天重复的那些活，还是得自己动手。缺的是两样东西：一份能在对的时候被想起来的 `SKILL.md`，和一条到点自己跑的 cron 任务。

分工写在明面上：`SKILL.md` 放在 `~/.hermes/skills/` 下，定的是查什么、查到什么程度算失败；什么时候跑、结果发给谁，交给 `hermes cron create` 建的定时任务。每天固定要重复的流程（备份、巡检、日报、定时汇总），值得配这一套；偶尔问几句的，聊天框就够了。

## 常驻的只有 description

每个 skill 就是 `~/.hermes/skills/` 下面的一个目录，里面一份 `SKILL.md`：文件头是 YAML 的 `name` 和 `description`，下面是正文。Hermes 启动时只把每个 skill 的 name 和 description 装进上下文，一条几十个 token；正文要等它判断手头的事对得上，才会去读。

所以 description 写的不是功能，是触发条件。一个改稿的 skill 写「给中文稿顺句子、改错别字」，你开口说「帮我捋一捋这篇」，它才会想起它；写成「这个技能是干什么的」，就永远等不到出场。

正文是给模型照着执行的操作单，写步骤和判据就够。`weekly-check` 的骨架是这样，文件头之外只剩三条可执行动作，每条都带着命令或输出格式：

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

SKILL.md 写到 200 行或 12 KB 以上，`skill_manage` 前面的 hook 会直接拒写，顺带提示把细节拆到 `references/`。于是正文只留步骤和一份目录，细节挪进 `references/xxx.md`，用到了再读。

改已有的 skill 之前，先把当前文件读出来。凭记忆拼 `old_string`，十次有八次对不上——这坑我踩过不止一次。更细的加载机制和示例在 [AI Agent Skills 入门](/ai/agentSkills) 里。

## 不经过模型的 cron

cron 建任务有两种方式，区别在于要不要模型到点现场判断。给一段提示词的那种，每次开一个新会话，让 agent 自己找工具干，不必事先写脚本：

```bash
hermes cron create '0 8 * * *' '读一下今天的公告，三条以内发我' --deliver origin
```

每周巡检用的是另一种，叫 no-agent：挂一个脚本，不经过模型，stdout 直接当成消息发出去。输出什么就是什么，没有输出就不发消息——平平安安，不打扰人，巡检类任务都该这样：

```bash
hermes cron create '40 9 * * 1' \
  --name 每周巡检 \
  --script weekly-check.sh \
  --no-agent \
  --deliver origin \
  --timezone Asia/Shanghai
```

脚本放在 `~/.hermes/scripts/` 下，`.sh` 交给 bash，别的后缀按 Python 跑。

## 发出来的文字才算数

建好之后，先用 `hermes cron list` 看一眼 next run，再 `hermes cron run <id>` 手动跑一遍。状态好看不代表成了：退出码 0 的脚本，正文里照样可能写着失败，判断要以真正发出来的那段文字为准。一次性任务不用 cron 表达式，直接写 ISO 时间，比如 `hermes cron create '2026-12-31T20:00:00' ...`。

## 它能碰的都是真的

Hermes 能执行 shell、读写文件，还能拿你的身份发消息。第一次试，先在独立的机器或容器里，别一上来就开生产环境的权限。key 不进提示词和 SKILL.md，走环境变量或者 600 权限的凭据文件；对外发消息、删文件、花钱这些收不回来的操作，让它先问一句。

## 相关阅读

- [Hermes：所有部件都在一个进程里](/ai/hermesAgent)：整体结构、安装与部署
- [Agent Skills：一份 SKILL.md 的差距](/ai/agentSkills)：SKILL.md 的分层与示例
- [DeepSeek Harness 定制：插件、配置与沙箱](/ai/dsh)：另一种给 agent 加技能的做法

## 参考

- [Hermes Agent 官方文档](https://hermes-agent.nousresearch.com/docs)
- [GitHub 仓库](https://github.com/NousResearch/hermes-agent)
