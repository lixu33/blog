---
isTimeLine: true
title: "Getting Started with Hermes Agent: Skills and Scheduled Tasks"
description: "Two getting-started moves after installing Hermes Agent: capture repeatable workflows in SKILL.md, and let cron run them on a fixed schedule. Covers how to write description, splitting out references, no-agent script mode, delivery and timezone settings, plus a weekly blog check script."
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
translatedFrom: 7b840a7750102e88
---
# Getting Started with Hermes Agent: Skills and Scheduled Tasks

Once Hermes Agent is installed, you can chat with it for a bit and it can answer questions.

Next, most people get stuck at the same point: the things they do every day still have to be done manually, one by one.

This post covers just two things: how to write your workflow as a Skill so it follows it, and how to use cron to run it on a fixed schedule.

For the overall architecture, installation, and model configuration, see the [previous post](/en/ai/hermesAgent).

## Skill: Writing Down the Workflow

A Skill is a directory whose core is a `SKILL.md` file, starting with YAML `name` and `description` fields.

Place it under `~/.hermes/skills/`; on startup, Hermes lists these two fields for all skills.

Normally it only sees the name and description—a few dozen tokens—and reads the body only after deciding the skill is relevant.

So the description is a trigger, not a summary: make it clear "when to use it."

For example, the blog-writing skill's description says, "Write or edit articles for a personal blog (topic selection, drafting, translation, publishing)."

The body should contain steps and criteria, written as actionable instructions you can follow, with no adjectives.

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

A real pitfall I hit: if it gets too long, it gets blocked.

I attached a pre-hook to `skill_manage`: if SKILL.md exceeds 200 lines or 12 KB, writes are rejected, with a message suggesting that details be split out into `references/`.

Keep only steps and a routing table in the body; put long content in `references/xxx.md` and read it only when it matches.

The same applies when editing an existing skill: read the current text first, then edit; don't reconstruct `old_string` from memory.

For Skill loading mechanics, the three-level structure, and more examples, see [Getting Started with AI Agent Skills](/en/ai/agentSkills).

## cron: running itself at fixed times

There are two kinds of cron jobs: give it a prompt, or attach a script.

With a prompt, each run starts a fresh session and the agent calls tools on its own to get the job done, for example `hermes cron create '0 8 * * *' 'Read today's announcements and send me up to three' --deliver origin`.

A no-agent job skips the model and runs the script directly; stdout is the message sent to you.

The weekly blog check uses the latter:

```bash
hermes cron create '40 9 * * 1' \
  --name 博客周检 \
  --script blog-weekly-check.sh \
  --no-agent \
  --deliver origin \
  --timezone Asia/Shanghai
```

Scripts live in `~/.hermes/scripts/`; `.sh` files run with bash, everything else with Python.

It does a local build, writing audit, privacy scan, live link check and cover check, then combines the results into a paragraph of text.

A message is sent only when there is output; empty output means silence.

This rule matters a lot for watchdog-style jobs: say nothing when everything is fine, and only make noise when something is wrong.

After creating the job, run `hermes cron list` to check that next run is right, then `hermes cron run <id>` to run it manually once.

When verifying, look at the delivered body text, not the status: a script can exit cleanly while the body text reports a failure.

One-off jobs take an ISO timestamp directly, e.g. `hermes cron create '2026-12-31T20:00:00' --timezone Asia/Shanghai ...`.

## Boundaries

Hermes can execute shell commands, read and write files, and send messages on your behalf. Run it on a separate machine or in a container first; don't hand it production permissions right away.

Don't put secrets in prompts or in SKILL.md; use environment variables or a credentials file with mode 600.

For things that can't be undone — sending external messages, deleting files, spending money — have it ask before acting.

## Related reading

- [Hermes Agent: a self-hostable open source AI agent](/en/ai/hermesAgent): overall structure, installation and deployment
- [AI Agent Skills primer: from concepts to a runnable skill pack](/en/ai/agentSkills): the layering of SKILL.md with examples
- [dsh: making the agent's main loop a plugin too](/en/ai/dsh): another approach to adding skills to an agent

## References

- [Hermes Agent official docs](https://hermes-agent.nousresearch.com/docs)
- [GitHub repository](https://github.com/NousResearch/hermes-agent)