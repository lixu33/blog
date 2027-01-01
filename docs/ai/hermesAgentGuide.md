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

上周日晚上把新文章推上线，周一早上就看到评论：第三张图裂了，文末一条链接 404。这两处发之前都该发现——每次检查就三件事，`pnpm build`、跑一遍坏链检查、看封面在不在——五分钟的事，三个月还是漏了两回。

你装了 Hermes Agent，每天在聊天框里和它聊几句，却从没让它管过这件事。想让它每周一早上 9:40 自己把这三项查完、把结果发过来，得先回答两个问题：它怎么知道要做哪几件事，又怎么知道什么时候动手。

## 常驻的只有 description

最直接的办法是每次在聊天里把步骤说一遍。它当下会照做，可下周再来一遍，还得再说一遍；步骤多起来，每次说法稍有出入，结果也跟着变。固定流程要落到文件里：`~/.hermes/skills/` 下的一个目录，里面一份 `SKILL.md`，文件头是 YAML 的 `name` 和 `description`，下面是正文。

可 Hermes 平时并不读这份正文。每个会话加载的系统提示里，带着全部技能的 name 和 description（整个目录大约 3k token）；正文要等它判断手头的事对得上，才用 `skill_view` 读进来。原因是全文常驻扛不住：装几十个技能，每轮都把全部正文发一遍，上下文先被撑爆，彼此还会干扰。模型手里那张「要不要用这个技能」的卡片，就只有 description 这一行。

所以 description 要写「什么时候用」，不写「这个技能干什么」：一个改稿的 skill 写「给中文稿顺句子、改错别字」，你说「帮我捋一捋这篇」，它才会想起；写成功能简介，就永远等不到出场。`weekly-check` 那行也照此写：要做每周巡检时才用，查 build、链接和封面。

正文是给模型照着执行的操作单，写步骤和判据就够。文件头之外只有三条可执行动作，每条带命令或输出格式：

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

再往下写就会撞墙：`skill_manage` 前面的 hook 在 200 行或 12 KB 处直接拒写，提示把细节拆到 `references/`。这个限制的道理是，正文一读就是整篇进上下文，而且在这次会话里一直留着，越长越会把关键步骤淹没。于是正文只留步骤和一张目录，细节挪进 `references/xxx.md`，用到再读。

改已有的 skill 时，先把当前文件读出来：编辑用的 `old_string` 是逐字匹配，凭记忆拼十次有八次对不上。

## 不经过模型的 cron

流程有了，还差「到点动手」。手动每周一喊它一次就没意义，得挂一条定时任务：`hermes cron create`。

cron 有两种跑法，看这活要不要模型到点判断。给提示词的那种，每次开一个新会话，让模型自己想办法、找工具，适合「读一下今天的公告，挑三条发我」这种每次内容都不一样的事：

```bash
hermes cron create '0 8 * * *' '读一下今天的公告，三条以内发我' --deliver origin
```

每周这三步是定死的：跑哪几条命令、怎么算失败、发什么格式。用 no-agent 挂脚本，不经过模型，stdout 直接当成消息，零 token：

```bash
hermes cron create '40 9 * * 1' \
  --name 每周巡检 \
  --script weekly-check.sh \
  --no-agent \
  --deliver origin \
  --timezone Asia/Shanghai
```

脚本放在 `~/.hermes/scripts/` 下，`.sh` 交给 bash，别的后缀按 Python 跑。空 stdout 就是静默的一跳，不发消息——巡检就该这样，有事才出声，平安无事不打扰人。

## 发出来的文字才算数

建完不用等下周，`hermes cron list` 看一眼 next run，再 `hermes cron run <id>` 手动跑一次。别只看状态：退出码只管进程有没有崩，0 也可能脚本把失败写进摘要里正常退出；你收到的就是那段文字，以它为准。一次性任务不用 cron 表达式，直接给 ISO 时间，比如 `hermes cron create '2026-12-31T20:00:00' ...`。

## 它能碰的都是真的

到点跑起来的是真 shell、真文件、真消息——Hermes 拿你的身份发。第一次试，放在单独的机器或容器里，别一上来就给生产权限。key 不写进提示词和 SKILL.md：它们会被读进上下文，也可能被转出去；走环境变量或 600 权限的凭据文件。对外发消息、删文件、花钱这类收不回来的操作，让它先问一句。

## 相关阅读

- [Hermes：所有部件都在一个进程里](/ai/hermesAgent)：整体结构、安装与部署
- [Agent Skills：一份 SKILL.md 的差距](/ai/agentSkills)：SKILL.md 的分层与示例
- [DeepSeek Harness 定制：插件、配置与沙箱](/ai/dsh)：另一种给 agent 加技能的做法

## 参考

- [Hermes Agent 官方文档](https://hermes-agent.nousresearch.com/docs)
- [GitHub 仓库](https://github.com/NousResearch/hermes-agent)
