---
isTimeLine: true
title: "Getting Started with Hermes Agent: Skill and Scheduled Tasks"
description: "Two first moves after installing Hermes Agent: write down repeatable workflows in SKILL.md, and use cron to run them on a schedule. Covers how to write the description, splitting into references, no-agent script mode, delivery and timezone settings, plus a weekly blog inspection script."
date: 2026-12-26
updated: 2026-12-26
tags:
- AI Agent
- Open-source tools
- Personal assistant
categories:
- Artificial Intelligence
- AI
- AI Applications
head:
- - meta
  - name: keywords
    content: Hermes Agent,Hermes Agent Tutorial,Skill,SKILL.md,cron,Scheduled Tasks,no-agent,Automation,Self-hosted
translatedFrom: dc633c6fc98c8236
---
# Getting Started with Hermes Agent: Skills and Scheduled Tasks

Once installed, don't rush to start asking it questions.

The real convenience of Hermes Agent is writing down a sequence of actions you repeat into a SKILL.md, then handing it to cron to run on schedule.

That's how this blog's weekly inspection works. This post explains how to configure both.

For the overall structure, installation, and model configuration, see the [previous post](/en/ai/hermesAgent).

## SKILL.md: When Will It Think to Use Your Workflow

A skill is a directory under `~/.hermes/skills/` containing a `SKILL.md` file.

The file header has two YAML fields, `name` and `description`, followed by the body.

At startup, Hermes loads only the name and description of every skill, a few dozen tokens each.

It reads the body only when it decides the task at hand calls for it.

So the description should state the trigger conditions, not a feature description.

The description of the blog's writing skill is “write or edit articles for the personal blog (ideation, drafting, translation, publishing)”.

It only thinks of it when the user says “write one”.

Keep the body as short as possible; just make the steps and decision criteria clear. For example, the blog's weekly inspection:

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

One limitation to mention here: a hook is attached before `skill_manage`, and a SKILL.md over 200 lines or 12 KB will be rejected.

When it gets that long, move the details into `references/xxx.md` and leave the steps and index in the body.

My habit is to read the file before patching a skill. If I write `old_string` from memory, it fails to match eight times out of ten.

For more detailed loading mechanics and examples, see [Getting Started with AI Agent Skills](/en/ai/agentSkills).

## cron: Let It Run on a Schedule

There are two kinds of cron jobs: prompt-based ones, which start a new session each time and let the agent find tools to do the work;

and the no-agent kind, which runs a script without calling the model and uses stdout directly as the message.

The blog's weekly inspection uses script mode:

```bash
hermes cron create '40 9 * * 1' \
  --name 博客周检 \
  --script blog-weekly-check.sh \
  --no-agent \
  --deliver origin \
  --timezone Asia/Shanghai
```

Scripts go in `~/.hermes/scripts/`; `.sh` files run with bash, and other extensions are treated as Python.

Every Monday morning it runs the build, writing audit, privacy scan, link and cover checks, then combines the results into a message and sends it.

If nothing is wrong, it stays silent—that's the rule for inspection scripts.

After creating it, first use `hermes cron list` to check the next run, then run it manually once with `hermes cron run <id>`.

Don't just look at the status; a script may exit with code 0 while its output says it failed. Go by that text.

For a one-time task, just provide an ISO timestamp, for example `hermes cron create '2026-12-31T20:00:00' ...`.

## Boundaries

Hermes can run shell commands, read and write files, and even send messages on your behalf. Try it out on a dedicated machine or in a container; don't hand it production permissions right away.

Keep keys out of prompts and out of SKILL.md; use environment variables or credential files with 600 permissions instead.

For irreversible actions—sending external messages, deleting files, spending money—have it ask for confirmation first.

## Related Reading

- [Hermes Agent: a self-hostable open-source AI agent](/en/ai/hermesAgent): overall architecture, installation and deployment
- [Getting Started with AI Agent Skills: from concepts to runnable skill packages](/en/ai/agentSkills): the layering and examples of SKILL.md
- [dsh: making the agent's main loop a plugin too](/en/ai/dsh): another approach to adding skills to an agent

## References

- [Hermes Agent official documentation](https://hermes-agent.nousresearch.com/docs)
- [GitHub repository](https://github.com/NousResearch/hermes-agent)