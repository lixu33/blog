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

装好之后先别急着问它问题。

Hermes Agent 真正省事的地方，是把你反复做的一串动作用一个 SKILL.md 写下来，再交给 cron 按时跑。

这个博客的每周巡检就是这么来的。这篇讲这两样怎么配。

整体结构、安装和模型配置见[上一篇](/ai/hermesAgent)。

## SKILL.md：它什么时候才会想起你的流程

一个 skill 就是 `~/.hermes/skills/` 下的一个目录，里面放一份 `SKILL.md`。

文件头是 YAML 的 `name` 和 `description` 两个字段，下面是正文。

Hermes 启动时只加载所有 skill 的 name 和 description，每条几十个 token。

等到它判断手头这件事用得着，才去读正文。

因此 description 写的是触发条件，不是功能说明。

博客那个写作 skill 的 description 是「给个人博客写或改文章（选题、成稿、翻译、上线）」。

用户说「写一篇」的时候它才会想起来。

正文尽量短，把步骤和判定写清楚就行。比如博客周检：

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

写到这得提一句限制：`skill_manage` 前面挂了 hook，SKILL.md 超过 200 行或 12 KB 会被拒。

写到那么长的时候，就把细节挪进 `references/xxx.md`，正文留步骤和索引。

我的习惯是给 skill 打补丁前先读一遍文件。凭记忆写 `old_string`，十次有八次对不上。

更细的加载机制和示例在[AI Agent Skills 入门](/ai/agentSkills)。

## cron：让它在固定时间自己跑

cron 有两种：给提示词的，每次拉起一个新会话，让 agent 自己找工具做事。

no-agent 的那种是挂脚本，不调模型，stdout 直接当成消息。

博客周检用的是脚本模式：

```bash
hermes cron create '40 9 * * 1' \
  --name 博客周检 \
  --script blog-weekly-check.sh \
  --no-agent \
  --deliver origin \
  --timezone Asia/Shanghai
```

脚本放 `~/.hermes/scripts/`，`.sh` 用 bash，其他后缀当 Python。

每周一早上它把 build、写作审计、隐私扫描、链接和封面检查跑完，合成一段话发出来。

没事就不出声，这是巡检脚本的规矩。

建完先用 `hermes cron list` 看 next run，再 `hermes cron run <id>` 手动跑一次。

别光看状态，脚本退出码 0 也可能在正文里写着失败，以那段文字为准。

一次性任务给 ISO 时间就行，比如 `hermes cron create '2026-12-31T20:00:00' ...`。

## 边界

Hermes 能执行 shell、读写文件，还替你发消息。拿独立机器或容器试，别一上来就开生产环境的权限。

key 不放进提示词和 SKILL.md，用环境变量或 600 权限的凭据文件。

对外发消息、删文件、花钱这类收不回来的动作，让它先问一句。

## 相关阅读

- [Hermes Agent：可自托管的开源 AI 智能体](/ai/hermesAgent)：整体结构、安装与部署
- [AI Agent Skills 入门：从概念到可运行的技能包](/ai/agentSkills)：SKILL.md 的分层与示例
- [dsh：把 agent 主循环也做成插件](/ai/dsh)：另一种给 agent 加技能的做法

## 参考

- [Hermes Agent 官方文档](https://hermes-agent.nousresearch.com/docs)
- [GitHub 仓库](https://github.com/NousResearch/hermes-agent)
