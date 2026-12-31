---
isTimeLine: true
title: "Every Monday at 9:40: Skill and cron inspection"
description: "Starting from a weekly Monday 9:40 automated inspection task, explains when SKILL.md's description triggers, how to split out references when the body exceeds 200 lines, and cron's no-agent script mode, delivery timezone and first-run verification."
date: 2026-12-26
updated: 2026-12-31
tags:
- AI Agent
- Open-source tools
- Personal assistant
categories:
- Artificial Intelligence
- AI
- AI applications
head:
- - meta
  - name: keywords
    content: Hermes Agent,Hermes Agent Tutorial,Skill,SKILL.md,cron,Scheduled Tasks,no-agent,Automation,Self-hosted
translatedFrom: 135379b4dfea4d96
---
# Every Monday at 9:40: Skill and cron inspection

At 9:40 on Monday morning, the chat window receives the output of `weekly-check.sh`: whether the build passes, whether the live pages have broken links, and whether the covers are all in place, all combined into one paragraph. If everything is fine, it's just one line of text.

Many people install Hermes Agent, try a few prompts in the chat box, and then stop there—it can chat, but the tasks that repeat every day still have to be done by hand. What's missing is two things: a `SKILL.md` that can be recalled at the right time, and a cron job that runs on schedule by itself.

The division of labor is explicit: `SKILL.md` lives under `~/.hermes/skills/` and defines what to check and what counts as failure; when to run and who receives the results are left to the scheduled task created with `hermes cron create`. Fixed daily workflows such as backups, inspections, daily reports, and scheduled summaries are worth setting up this way; occasional questions are fine in the chat box.

## Only description stays loaded

Each skill is a directory under `~/.hermes/skills/` containing a `SKILL.md`: YAML front matter with `name` and `description`, followed by the body. When Hermes starts, it loads only each skill's name and description into context, a few dozen tokens each; the body is read only after it determines that the task at hand matches.

So the description isn't a feature summary; it's a trigger condition. A copy-editing skill that says “smooth out sentences and fix typos in Chinese drafts” will come to mind only when you say “help me polish this piece”; if it says “what this skill does,” it will never get its cue.

The body is a runbook for the model to follow; steps and criteria are enough. The skeleton of `weekly-check` looks like this: apart from the front matter, only three executable actions remain, each with a command or output format:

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

Once `SKILL.md` reaches 200 lines or 12 KB, the hook in front of `skill_manage` rejects the write outright and reminds you to split details into `references/`. So the body keeps only the steps and an index, with details moved into `references/xxx.md` and read only when needed.

Before editing an existing skill, read the current file first. Reconstructing `old_string` from memory fails eight times out of ten—I've fallen into that trap more than once. More detailed loading mechanics and examples are in [AI Agent Skills Primer](/en/ai/agentSkills).

## Cron without the model

There are two ways to create tasks with cron, differing in whether the model needs to make a judgment on the spot when the time comes. The prompt-based kind starts a new session each time and lets the agent find tools to do the job, with no need to write a script beforehand:

```bash
hermes cron create '0 8 * * *' '读一下今天的公告，三条以内发我' --deliver origin
```

The weekly inspection uses the other kind, called no-agent: attach a script, bypass the model, and send stdout directly as the message. Whatever it outputs is what gets sent, and if there's no output, no message is sent—quiet and unobtrusive, as inspection tasks should be:

```bash
hermes cron create '40 9 * * 1' \
  --name 每周巡检 \
  --script weekly-check.sh \
  --no-agent \
  --deliver origin \
  --timezone Asia/Shanghai
```

Scripts go under `~/.hermes/scripts/`; `.sh` files are handed to bash, and any other extension is run as Python.

## Only the sent text counts

After creating the task, first check the next run with `hermes cron list`, then run it manually with `hermes cron run <id>`. A good-looking status doesn't mean success: a script can exit with code 0 while its body still says failure, so judge by the text that actually gets sent. One-off tasks don't use cron expressions; specify an ISO time directly, for example `hermes cron create '2026-12-31T20:00:00' ...`.

## Everything it touches is real

Hermes can execute shell commands, read and write files, and even send messages as you. On your first try, use an isolated machine or container; don't start with production permissions. Keep keys out of prompts and SKILL.md; use environment variables or credential files with 600 permissions. For irreversible operations such as sending external messages, deleting files, or spending money, have it ask first.

## Related reading

- [Hermes: All Components in One Process](/en/ai/hermesAgent): overall architecture, installation, and deployment
- [Agent Skills: The Gap in a SKILL.md](/en/ai/agentSkills): layering and examples for SKILL.md
- [DeepSeek Harness Customization: Plugins, Configuration, and Sandbox](/en/ai/dsh): another approach to adding skills to an agent

## References

- [Hermes Agent official documentation](https://hermes-agent.nousresearch.com/docs)
- [GitHub repository](https://github.com/NousResearch/hermes-agent)