---
isTimeLine: true
title: "Every Monday 9:40: Skill and cron inspection"
description: "Starting from a Monday 9:40 automated inspection task: when SKILL.md's description triggers, how to split references when the body exceeds 200 lines, plus cron's no-agent script mode, delivery time zone, and first verification."
date: 2026-12-26
updated: 2026-12-31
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
translatedFrom: 1f4fac2773b86ed1
---
# Every Monday 9:40: Skill and cron inspection

Every Monday at 9:40 a.m., a cron job runs `weekly-check.sh` to check whether the build passes, whether the live pages have broken links, and whether all cover images are present, then assembles the findings into a single message and sends it. When everything is normal, it replies with just one line.

Most people who install Hermes Agent ask a few questions in the chat box and then leave it at that. It can hold a conversation, but you're still doing the repetitive daily work yourself. What's missing is two things: a `SKILL.md` that gets triggered correctly, and a check task that runs on its own schedule.

<QuickTake>

- SKILL.md covers “how”: the description says when to use it, and the body gives the steps and criteria
- cron covers “when”: in no-agent mode you attach a script, and stdout becomes the message directly
- A ready-made example: a site check task every Monday at 9:40

</QuickTake>

## A single check task: how two files divide the work

The check script only does the checking. When it runs and who receives the result are handled by cron, while what to check and what counts as a failure are written in the skill. The two live in different places on disk and are created in completely different ways:

| Component | What it handles | Where |
| --- | --- | --- |
| SKILL.md | Steps and criteria | `~/.hermes/skills/` |
| cron | Schedule and delivery | `hermes cron create` |

## Put when to trigger in the description, not what it does

A skill is simply a directory under `~/.hermes/skills/` containing a `SKILL.md`: the file starts with YAML `name` and `description`, followed by the body. At startup, Hermes only loads each skill's name and description into context—a few dozen tokens per entry—and reads the body only when it decides the task at hand matches.

So the description should say “when to use it”: a copy-editing skill can say “smooth out sentences and fix typos in Chinese drafts”, and it will only come to mind when you say “help me tidy up this piece”; write “what this skill does” instead, and it won't trigger.

## Keep only steps in the body: split into references if over 200 lines

The body should contain steps and criteria—just enough to follow. The skeleton of `weekly-check` looks like this: beyond the front matter, there are only three executable actions, each with a command or output format:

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

An overlong SKILL.md hits a wall: `skill_manage` has a hook in front of it that rejects writes beyond 200 lines or 12 KB and tells you to move details into `references/`. So keep only steps and a table of contents in the body, put details in `references/xxx.md`, and read them when needed.

When editing an existing skill, read the current file first. If you reconstruct `old_string` from memory, it won't match eight times out of ten—I've fallen into that trap more than once. More detailed loading mechanics and examples are in [Agent Skills: The Gap in a SKILL.md](/en/ai/agentSkills).

## Two cron modes: stdout becomes the message directly

cron has two modes, differing in whether the model needs to make decisions on the spot. In one, you provide a prompt; each run starts a new session and lets the agent find and use tools on its own, with no need to write a script in advance:

```bash
hermes cron create '0 8 * * *' '读一下今天的公告，三条以内发我' --deliver origin
```

The other is called no-agent: you attach a script, the model is bypassed, and stdout is treated as the message directly. Whatever it outputs is what gets sent—this is what fixed routines like the weekly check use:

```bash
hermes cron create '40 9 * * 1' \
  --name 每周巡检 \
  --script weekly-check.sh \
  --no-agent \
  --deliver origin \
  --timezone Asia/Shanghai
```

Scripts live under `~/.hermes/scripts/`; `.sh` files run with bash and other extensions run as Python. No output means no message—all check tasks should work this way: if everything is fine, don't bother anyone.

## After creating it, run it manually first: exit code 0 is not enough

After creating it, run `hermes cron list` to check the next run, then `hermes cron run <id>` to run it manually once. Checking the status alone isn't enough: a script with exit code 0 may still report a failure in its text, so go by the message that was sent. One-off tasks don't need a cron expression; use an ISO time directly, for example `hermes cron create '2026-12-31T20:00:00' ...`.

## Who needs cron: the tasks you repeat every day

If you have fixed daily routines—backups, checks, daily reports, scheduled summaries—a SKILL.md plus one cron job is well worth it. If you only ask a few occasional questions and have no fixed workflow, the chat box is enough; don't overcomplicate it.

## It can execute shell: tighten the boundaries first

Hermes can execute shell commands, read and write files, and send messages on your behalf, so try it first on a separate machine or in a container rather than granting production access right away. Don't put keys in prompts or SKILL.md; use environment variables or a credentials file with permissions 600. For actions that can't be undone—sending external messages, deleting files, spending money—have it ask first.

## Related reading

- [Hermes: All Components in One Process](/en/ai/hermesAgent): overall architecture, installation, and deployment
- [Agent Skills: The Gap in a SKILL.md](/en/ai/agentSkills): layering and examples for SKILL.md
- [DeepSeek Harness Customization: Plugins, Configuration, and Sandbox](/en/ai/dsh): another way to add skills to an agent

## References

- [Hermes Agent official documentation](https://hermes-agent.nousresearch.com/docs)
- [GitHub repository](https://github.com/NousResearch/hermes-agent)