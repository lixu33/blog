---
isTimeLine: true
title: "Every Monday at 9:40: Skill and cron inspection"
description: "Starting from a weekly Monday 9:40 automated inspection task, it explains when a SKILL.md description triggers, how to split references when the body exceeds 200 lines, and cron's no-agent script mode, delivery timezone, and first-run verification."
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
translatedFrom: 8dc3c0cb3d5e7a4d
---
# Every Monday at 9:40: Skill and cron inspection

Last Sunday night I pushed a new article live, and by Monday morning there were comments: the third image was broken, and a link at the end of the article was 404. Both should have been caught before publishing—each check is just three things: run `pnpm build`, run a broken-link check, and see whether the cover image exists. A five-minute task, yet I still missed it twice in three months.

You've installed Hermes Agent and chat with it a few times a day, but you've never had it handle this. To get it to run all three checks on its own every Monday at 9:40 and send you the results, you first need to answer two questions: how does it know which things to do, and how does it know when to act?

## Only the description is always loaded

The most direct approach is to spell out the steps in chat each time. It will follow them right then, but next week you have to say it all again; as the steps grow, slight variations in how you describe them lead to different results. A fixed workflow needs to live in a file: a directory under `~/.hermes/skills/` containing a `SKILL.md`, with YAML `name` and `description` in the front matter and the body below.

But Hermes does not normally read the body. The system prompt loaded for each session includes the name and description of every skill (roughly 3k tokens for the whole directory); the body is only read in via `skill_view` once it decides the task at hand matches. The reason is that keeping full text resident doesn't scale: with dozens of skills installed, sending every body on every turn blows out the context first, and they interfere with one another. The only thing the model has when deciding "should I use this skill?" is the description line.

So the description should say "when to use it," not "what the skill does": an editing skill should say "smooth sentences and fix typos in Chinese drafts" so that when you say "help me tidy up this piece," it will remember it; if you write a feature summary, it will never get its cue. Write the `weekly-check` line the same way: use it when doing the weekly check, checking the build, links, and cover image.

The body is an operating sheet for the model to follow; steps and pass/fail criteria are enough. Outside the front matter there are only three executable actions, each with a command or output format:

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

Write any further and you hit a wall: the hook in front of `skill_manage` refuses writes at 200 lines or 12 KB, telling you to split details into `references/`. The rationale is that the body enters the context in full as soon as it is read and stays there for the rest of the session; the longer it is, the more it buries the key steps. So keep only the steps and an index in the body, move details into `references/xxx.md`, and read them when needed.

When editing an existing skill, read the current file first: the `old_string` used for editing is an exact match, and reconstructing it from memory fails eight times out of ten.

## Cron without the model

Now you have the workflow, but still need it to act on time. Having to tell it manually every Monday defeats the purpose; you need to hang a scheduled task on it: `hermes cron create`.

cron has two ways to run, depending on whether the job needs the model to make a judgment at the scheduled time. The prompt-based kind opens a new session each time and lets the model figure out the approach and find tools; it suits things like "read today's announcements and pick three to send me," where the content differs every time:

```bash
hermes cron create '0 8 * * *' '读一下今天的公告，三条以内发我' --deliver origin
```

The three steps each week are fixed: which commands to run, what counts as a failure, and what format to send. Use no-agent to run a script, bypassing the model, with stdout used directly as the message, at zero tokens:

```bash
hermes cron create '40 9 * * 1' \
  --name 每周巡检 \
  --script weekly-check.sh \
  --no-agent \
  --deliver origin \
  --timezone Asia/Shanghai
```

Put scripts under `~/.hermes/scripts/`; `.sh` is handed to bash, and any other extension runs as Python. Empty stdout means a silent run with no message—which is exactly how a check should behave: speak only when something is wrong, and don't disturb anyone when all is well.

## The text it sends is what counts

After creating it, don't wait until next week: check the next run with `hermes cron list`, then run it once manually with `hermes cron run <id>`. Don't look only at the status: the exit code only tells you whether the process crashed; a script can exit 0 while writing a failure into the summary. The text you receive is what matters—treat that as the source of truth. One-off tasks don't need a cron expression; just give an ISO time, e.g. `hermes cron create '2026-12-31T20:00:00' ...`.

## Everything it touches is real

When it runs on schedule, it's a real shell, real files, and real messages—Hermes sends as you. For the first try, use a separate machine or container; don't hand it production permissions right away. Don't put keys in prompts or SKILL.md: they get read into the context and may be passed along elsewhere; use environment variables or a credentials file with 600 permissions. For irreversible operations like sending external messages, deleting files, or spending money, make it ask first.

## Related reading

- [Hermes: All Components in One Process](/en/ai/hermesAgent): overall architecture, installation, and deployment
- [Agent Skills: The Gap in a SKILL.md](/en/ai/agentSkills): SKILL.md layering and examples
- [DeepSeek Harness Customization: Plugins, Configuration, and Sandbox](/en/ai/dsh): another approach to adding skills to an agent

## References

- [Hermes Agent official documentation](https://hermes-agent.nousresearch.com/docs)
- [GitHub repository](https://github.com/NousResearch/hermes-agent)