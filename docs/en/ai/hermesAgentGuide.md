---
isTimeLine: true
title: "Every Monday at 9:40: Skill and cron inspection"
description: "Starting from an inspection task that runs automatically every Monday at 9:40, explain when the SKILL.md description triggers, how to split references when the body exceeds 200 lines, and cron's no-agent script mode, delivery timezone, and initial verification."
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
    content: Hermes Agent,Hermes Agent Tutorial,Skill,SKILL.md,cron,Scheduled tasks,no-agent,Automation,Self-hosted
translatedFrom: efc7dbdd5318d2fe
---
# Every Monday at 9:40: Skill and cron inspection

Every Monday at 9:40 a.m., a cron job runs `weekly-check.sh`, checking whether the build passes, whether any links on the live pages are broken, and whether all covers are present, then assembling the results into a single message and sending it. When everything is normal, it replies with just one line.

Most people who install Hermes Agent ask a few questions in the chat box and then leave it at that; it can hold a conversation, but the repetitive daily work still falls to them. What you need to add are two things: a `SKILL.md` that triggers correctly, and a scheduled check job that runs on its own when the time comes.

These two handle different sides of the problem: `SKILL.md` lives under `~/.hermes/skills/` and defines what to check and what counts as a failure; cron is created with `hermes cron create` and controls when it runs and who receives the results. Anyone with a fixed daily repetitive workflow—backups, checks, daily reports, scheduled summaries—should set this up; if you only ask a few occasional questions, the chat box is enough.

## Write SKILL.md first

A skill is simply a directory under `~/.hermes/skills/` containing a `SKILL.md` file. The file starts with YAML `name` and `description`, followed by the body. At startup, Hermes only loads each skill's name and description into context—a few dozen tokens per entry—and reads the body only when it determines the task at hand matches.

So the description needs to say “when to use it”: a copy-editing skill should say “smooth out sentences and fix typos in Chinese drafts,” so that it comes to mind when you say “help me tidy up this piece”; if you write “what this skill does,” it won't trigger.

The body should contain steps and criteria that can be followed as-is. The skeleton for `weekly-check` looks like this: apart from the header, it has only three executable actions, each with a command or output format:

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

Writing an overly long SKILL.md hits a wall: there's a hook in front of `skill_manage` that rejects writes over 200 lines or 12 KB and tells you to split details into `references/`. So keep only the steps and an index in the body, put details in `references/xxx.md`, and read them when needed.

When editing an existing skill, read the current file first. If you reconstruct `old_string` from memory, it won't match eight times out of ten—I've fallen into this trap more than once. For more detail on the loading mechanism and examples, see [Getting Started with AI Agent Skills](/en/ai/agentSkills).

## Hook it up to cron

There are two cron modes, differing in whether the model needs to make judgments on the spot. One takes a prompt, starts a fresh session each time, and lets the agent find tools to do the work, with no prewritten script:

```bash
hermes cron create '0 8 * * *' '读一下今天的公告，三条以内发我' --deliver origin
```

The other is called no-agent: attach a script that bypasses the model, with stdout used directly as the message. Whatever it outputs is what gets sent; this is what fixed workflows like the weekly check use:

```bash
hermes cron create '40 9 * * 1' \
  --name 每周巡检 \
  --script weekly-check.sh \
  --no-agent \
  --deliver origin \
  --timezone Asia/Shanghai
```

Scripts go under `~/.hermes/scripts/`; `.sh` files run with bash, and other extensions run as Python. No output means no message is sent. All check-type jobs should work this way—if everything is fine, stay quiet.

## Run it manually once after setup

After creating it, first check the next run with `hermes cron list`, then run `hermes cron run <id>` to run it manually once. Checking only the status isn't enough: a script with exit code 0 may still have written a failure in its output, so go by the text that was sent. One-off jobs don't need a cron expression; write an ISO time directly, e.g. `hermes cron create '2026-12-31T20:00:00' ...`.

## Don't give it production permissions yet

Hermes can execute shell commands, read and write files, and even send messages on your behalf, so try it first on a separate machine or in a container; don't grant production environment permissions right away. Don't put keys in prompts or SKILL.md—use environment variables or a credentials file with 600 permissions. For irreversible operations such as sending messages externally, deleting files, or spending money, have it ask first.

## Related reading

- [Hermes: All Components in One Process](/en/ai/hermesAgent): overall structure, installation, and deployment
- [Agent Skills: The Gap in a SKILL.md](/en/ai/agentSkills): SKILL.md layering and examples
- [DeepSeek Harness Customization: Plugins, Configuration, and Sandbox](/en/ai/dsh): another way to add skills to an agent

## References

- [Hermes Agent official documentation](https://hermes-agent.nousresearch.com/docs)
- [GitHub repository](https://github.com/NousResearch/hermes-agent)