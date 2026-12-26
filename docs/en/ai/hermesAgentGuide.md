---
isTimeLine: true
title: "Getting Started with Hermes Agent: Skills and Scheduled Tasks"
description: "Getting Hermes Agent to do the work for you after installation: spell out workflows in SKILL.md and schedule them with cron. Covers how to write the description, splitting references, the no-agent script mode, delivery and time zones, plus a weekly blog checkup example."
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
translatedFrom: 5522755a0b5d46bc
---
# Getting Started with Hermes Agent: Skills and Scheduled Tasks

Most people who install Hermes Agent ask it a few questions in the chat box and then set it aside. It can hold a conversation, but all the repetitive day-to-day work still falls on them.

This post is for people who have already installed it but haven't yet made use of Skills or cron.

By the end, you'll have two things: a SKILL.md that gets triggered correctly, and an inspection task that runs on its own on schedule.

<QuickTake>

- SKILL.md handles “how”: the description says when to use it, and the body gives the steps and criteria
- cron handles “when”: no-agent mode attaches a script, and stdout becomes the message directly
- A ready-made example: this blog's inspection task every Monday at 9:40

</QuickTake>

## The Big Picture: How This Blog's Weekly Check Runs

Every Monday at 9:40, a cron task runs `blog-weekly-check.sh`.

It checks five things: whether the build passes, whether the writing audit has regressed, the privacy scan, live links, and whether all cover images are present. It then combines the results into one paragraph and sends it. If everything is fine, it's just one line.

This setup is made of two parts: a `SKILL.md` that specifies “what to check and how to check it,” and a cron task that handles “when to check.”

| Component | What it handles | Where it lives |
| --- | --- | --- |
| SKILL.md | Steps and criteria | `~/.hermes/skills/` |
| cron | Timing and delivery | `hermes cron create` |

## SKILL.md: Write a manual that comes to mind at the right moment

A skill is a directory under `~/.hermes/skills/` containing a `SKILL.md`.

The front matter is YAML `name` and `description`, followed by the body.

At startup, Hermes loads only each skill's name and description into the context, a few dozen tokens per entry.

Only when it decides the task at hand matches does it read the body.

So description should state "when to use it". The blog-writing skill says "write or edit articles for a personal blog (topic selection, drafting, translation, publishing)", so it only comes to mind when it hears "write a post".

The body contains steps and criteria; it just needs to be actionable. The skeleton of `blog-weekly-check` looks like this:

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

If SKILL.md gets too long, it hits a wall.

`skill_manage` has a hook attached; writes over 200 lines or 12 KB are rejected outright, with a prompt to split details into `references/`.

So keep only the steps and an index in the body, put details in `references/xxx.md`, and read them when needed.

When modifying an existing skill, read the current file first. Piecing together `old_string` from memory misses eight times out of ten—I've hit this pit more than once.

For more detailed loading mechanics and examples, see [Getting Started with AI Agent Skills](/en/ai/agentSkills).

## cron: Run on schedule by itself

cron has two modes.

One is to give it a prompt; each time it starts a new session and lets the agent find tools and do the work:

```bash
hermes cron create '0 8 * * *' '读一下今天的公告，三条以内发我' --deliver origin
```

The other is no-agent: attach a script; it bypasses the model and stdout becomes the message directly. The weekly blog check uses this:

```bash
hermes cron create '40 9 * * 1' \
  --name 博客周检 \
  --script blog-weekly-check.sh \
  --no-agent \
  --deliver origin \
  --timezone Asia/Shanghai
```

Scripts go under `~/.hermes/scripts/`; `.sh` runs with bash, and other extensions are treated as Python.

If there is no output, no message is sent. Inspection tasks should all work this way—if all is well, don't disturb.

After creating it, first run `hermes cron list` to check the next run, then `hermes cron run <id>` to run it manually once.

Checking only the status is not enough: a script with exit code 0 may still say it failed in its output; trust the text that gets sent.

For one-off tasks, just use an ISO time, e.g. `hermes cron create '2026-12-31T20:00:00' ...`.

## Pitfalls

- Writing description as "what this skill does" → it won't trigger; write "when to use it"
- SKILL.md too long → rejected by the hook; split into references
- Piecing together old_string from memory when modifying a skill → read the file first
- Only checking cron status → the output is what counts

## Who It's For and Who It's Not

If you have fixed, repetitive workflows every day — backups, inspections, daily reports, scheduled summaries — setting up a SKILL.md plus a cron job is well worth it.

If you only ask a few occasional questions and don't have much of a fixed workflow, a chat box is enough; don't overengineer it.

## Boundaries

Hermes can execute shell commands, read and write files, and even send messages on your behalf. Try it first on a separate machine or in a container; don't grant it production environment permissions right away.

Don't put keys in prompts or SKILL.md; use environment variables, or a credentials file with 600 permissions.

For irreversible operations like sending external messages, deleting files, or spending money, have it ask before proceeding.

## Related Reading

- [Hermes Agent: A Self-Hostable Open-Source AI Agent](/en/ai/hermesAgent): Overall architecture, installation, and deployment
- [AI Agent Skills Primer: From Concept to a Runnable Skill Package](/en/ai/agentSkills): The layering and examples of SKILL.md
- [dsh: Turning the Agent's Main Loop into a Plugin](/en/ai/dsh): Another approach to adding skills to an agent

## References

- [Hermes Agent Official Documentation](https://hermes-agent.nousresearch.com/docs)
- [GitHub Repository](https://github.com/NousResearch/hermes-agent)