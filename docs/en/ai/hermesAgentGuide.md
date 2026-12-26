---
isTimeLine: true
title: "Getting Started with Hermes Agent: Skills and Scheduled Tasks"
description: "After installing Hermes Agent, how to make it do work for you: define workflows in SKILL.md and schedule jobs with cron. Covers writing the description, splitting references, no-agent script mode, delivery and time zones, and a weekly inspection example."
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
translatedFrom: bc258ce6a2012613
---
# Getting Started with Hermes Agent: Skills and Scheduled Tasks

Most people who install Hermes Agent ask a few questions in the chat box, then set it aside. It can hold a conversation, but the repetitive daily work still gets done by them.

This post is for people who already have it installed but haven't started using Skills and cron yet.

By the end, you'll have two things: a SKILL.md that gets triggered correctly, and an inspection task that runs on schedule by itself.

<QuickTake>

- SKILL.md handles "how": the description says when to use it, and the body lays out the steps and criteria
- cron handles "when": no-agent mode runs a script, and stdout becomes the message directly
- A ready-made example: a site inspection task every Monday at 9:40

</QuickTake>

## The Big Picture: How a Weekly Inspection Task Runs

Every Monday morning at 9:40, a cron task runs `weekly-check.sh`.

It checks a few things: whether the build passes, whether the live pages have broken links, and whether all covers are present. Then it stitches the findings into a paragraph and sends it. If everything is fine, it's one line.

This setup is made of two parts: a `SKILL.md` that spells out "what to check and how," and a cron job that handles "when to check."

| Component | What it handles | Where |
| --- | --- | --- |
| SKILL.md | Steps and criteria | `~/.hermes/skills/` |
| cron | Timing and delivery | `hermes cron create` |

## SKILL.md: Write a manual that reminds you of its existence at the right moment

A skill is a directory under `~/.hermes/skills/` containing a `SKILL.md` file.

The file header is YAML with `name` and `description`, and the body follows.

At startup, Hermes only loads each skill's name and description into context — a few dozen tokens each.

It only reads the body once it judges that the task at hand matches.

So the description should state "when to use it." For example, a copy-editing skill says "smooth out sentences and fix typos in Chinese drafts" — only when you say "help me tidy up this piece" will it remember that skill exists.

The body should contain the steps and criteria; it just needs to be something you can follow. The skeleton of `weekly-check` looks like this:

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

If SKILL.md gets too long, you'll hit a wall.

There's a hook on `skill_manage`: anything over 200 lines or 12 KB gets rejected outright, with a prompt to split the details into `references/`.

So keep only the steps and a table of contents in the body, and put the details in `references/xxx.md`, to be read when needed.

When editing an existing skill, read the current file first. If you assemble `old_string` from memory, eight times out of ten it won't match — I've stepped on this rake more than once.

For a more detailed explanation of the loading mechanism and examples, see [AI Agent Skills 入门](/en/ai/agentSkills).

## cron: Run itself on schedule

There are two ways to use cron.

One is to give it a prompt: each time it opens a new session and lets the agent find tools and do the work itself:

```bash
hermes cron create '0 8 * * *' '读一下今天的公告，三条以内发我' --deliver origin
```

The other is called no-agent: you attach a script that doesn't go through the model, and stdout is used directly as the message. The weekly inspection uses this one:

```bash
hermes cron create '40 9 * * 1' \
  --name 每周巡检 \
  --script weekly-check.sh \
  --no-agent \
  --deliver origin \
  --timezone Asia/Shanghai
```

Scripts go under `~/.hermes/scripts/`; `.sh` files run with bash, and any other extension runs as Python.

If there's no output, no message is sent — all inspection-type tasks should work this way: if everything is fine, don't bother anyone.

After creating it, first run `hermes cron list` to check the next run, then run `hermes cron run <id>` to trigger it manually once.

Checking the status alone isn't enough: a script can exit with code 0 while the message body still says it failed — what counts is the text that gets sent.

For one-off tasks, just specify an ISO time, e.g. `hermes cron create '2026-12-31T20:00:00' ...`.

## Pitfalls I've hit

- Writing the description as "what this skill does" → it won't trigger; write "when to use it"
- SKILL.md too long → rejected by the hook; split it into references
- Assembling old_string from memory when editing a skill → read the file first
- Only checking cron status → the message body is what counts

## Who It's For, and Who It Isn't

If you have a fixed, repetitive routine every day — backups, health checks, daily reports, scheduled summaries — it's well worth writing a SKILL.md plus a single cron entry.

If you only ask a few casual questions now and then and don't have much of a fixed workflow, the chat box is enough — no need to go to the trouble.

## Boundaries

Hermes can run shell commands, read and write files, and even send messages on your behalf. Try it first on a separate machine or in a container; don't start by granting it production environment permissions.

Don't put keys into prompts or SKILL.md; use environment variables, or a credentials file with 600 permissions.

For irreversible operations like sending external messages, deleting files, or spending money, have it ask first.

## Related Reading

- [Hermes Agent: A Self-Hostable Open-Source AI Agent](/en/ai/hermesAgent): overall architecture, installation, and deployment
- [AI Agent Skills Primer: From Concept to a Runnable Skill Package](/en/ai/agentSkills): the layering of SKILL.md and examples
- [dsh: Making the Agent Main Loop a Plugin Too](/en/ai/dsh): another approach to adding skills to an agent

## References

- [Hermes Agent Official Documentation](https://hermes-agent.nousresearch.com/docs)
- [GitHub Repository](https://github.com/NousResearch/hermes-agent)