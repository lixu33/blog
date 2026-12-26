---
isTimeLine: true
title: "Getting Started with AI Agent Skills: From Concept to a Runnable Skill Package"
description: Explains how Agent Skills divide responsibilities with tool calling and MCP, covers the SKILL.md directory structure, frontmatter fields, and three-level progressive loading mechanism, and provides two runnable skill examples—committing code and querying weather—plus debugging methods and a checklist for troubleshooting common pitfalls.
date: 2026-01-24
updated: 2026-12-26
tags:
- AI
- LLM
- Skills
- MCP
categories:
- AI
head:
- - meta
  - name: keywords
    content: AI Agent,Agent Skills,SKILL.md,LLM,MCP,Model Context Protocol,Claude Code,Tool calls,Prompt Engineering,Progressive loading
translatedFrom: b2fa3430ff061b14
---
# Getting Started with AI Agent Skills: From Concept to a Runnable Skill Package

Ask the same model "how do I commit code" on the web, and it will only give you three git commands.

Say "commit this for me" in Claude Code, and it first runs `git status`, reads the diff, and goes through the project's commit history to learn the style.

After writing the message, it also asks you to confirm.

The difference isn't in the model weights, but in the `SKILL.md` in the working directory.

Below I'll cover how Skills divide responsibilities with tools and MCP, the structure and loading mechanism of SKILL.md, two examples you can run directly, and debugging and pitfall lessons.

## The short version

- Skills are instruction manuals for the model, written in Markdown. No code changes or training are needed; put them in a directory and they take effect.
- Loading is tiered: normally only the name and description take up a few dozen tokens; the body is read only when a task matches, and bundled scripts only when needed.
- One Skill per directory. `SKILL.md` must have `name` and `description`; other files are referenced as needed.
- Bad results usually come from a bad description: `description` determines whether it gets triggered, while the body determines whether it does the right thing after being triggered.

## How the three layers divide responsibilities

The model itself can reason and generate text. To make it "know how to do" something, three things need to work together.

| Layer | Responsibility |
|---|---|
| Tool calling | Provides atomic actions, such as reading files and running commands |
| MCP | Connects external systems through a unified protocol |
| Skills | Teaches the model how to combine actions to complete a task |

Tools are hands, MCP is the interface, and Skills are the operating manual. Without a manual, the model can only improvise when faced with the `bash` tool, taking a different path every time for the same task.

With a manual, the process is fixed and results are reproducible.

Specifically for the "commit code" task:

```
没有 Skill：
  模型 → 建议三条命令 → 用户手动执行

有 Skill：
  git status → git diff → 读 git log 学风格
  → 生成 message → 用户确认 → git add + git commit
```

The difference is that the knowledge lives in a file rather than being assembled on the fly from the prompt each time.

## Why not stuff it into the system prompt

The system prompt is sent on every turn.

Instructions for a complex workflow easily run to thousands of tokens, making the always-on cost high.

Ten workflows stacked together will also interfere with one another.

Skills solve this with "load on demand".

At startup, only the names and descriptions of all skills are loaded, each around a few dozen tokens.

When a task matches, the body of that skill's `SKILL.md` is read, several thousand tokens.

Only when execution actually requires it are bundled scripts, templates, or reference documents read.

This way, even with twenty skills installed, the context won't be blown up.

Only the one actually used is expanded.

The cost is one extra file-read round trip, plus the model has to be able to judge from the description whether it should be used.

## Loading flow

<Figure src="https://img.lixu.dev/rest/2026/12/wneekPk.png" alt="Skills loading flow: a user request first checks the skill list; only if the description matches is the SKILL.md body read; other files are read on demand when referenced; finally, steps are executed" caption="Skills load on demand: if the description doesn't match, it's a normal conversation; only a match reads the body" />

Writing the description clearly as "when to use" determines whether the body is read.

Writing the body clearly as "how to do it" determines the quality of execution.

Neither requires special syntax—just natural language plus necessary command examples.

## Write your first Skill

Directory structure:

```
~/.claude/skills/
└── commit-helper/
    ├── SKILL.md          # 必需
    ├── scripts/          # 可选：脚本
    └── references/       # 可选：长文档
```

`SKILL.md` consists of frontmatter and body:

```markdown
---
name: commit-helper
description: 按项目规范生成 commit message 并提交。当用户要求提交代码、
  整理改动、写提交信息时使用。
---

# 提交代码

## 流程

1. `git status` 确认改动范围，有未跟踪文件先问是否加入
2. `git diff` 读具体改动，按文件归纳意图
3. `git log --oneline -10` 看历史风格，跟随现有前缀习惯
4. 生成 message 给用户确认，确认后才执行 `git add` 和 `git commit`

## 约束

- 不执行 `git push`，除非用户明确要求
- 不提交 `.env`、密钥文件、大体积二进制
- 一次提交只做一件事，改动混杂时先拆分

## 示例

输入：修改了登录校验和两个测试文件
输出：`fix(auth): 修正 token 过期判断`
```

Key points:

- Use lowercase and hyphens for `name`, matching the directory name
- Write trigger conditions in `description`, including phrasing users might actually say, and keep it within a few hundred characters
- Write steps in the body using imperative sentences; one input/output example is more effective than adjectives
- When tools need to be restricted, declare them with `allowed-tools`, e.g., allow only `Bash(git:*)` and `Read`

Project-level skills go under the repository's `.claude/skills/`, committed with the code for team sharing; personal skills go in `~/.claude/skills/` and work across projects.

## Weather lookup skill

A skill with a script better illustrates the value of "load on demand":

```
weather-helper/
├── SKILL.md
└── scripts/
    └── weather.py
```

```python
# scripts/weather.py
import json, os, sys, urllib.parse, urllib.request

city = sys.argv[1]
key = os.environ["OPENWEATHER_API_KEY"]
q = urllib.parse.quote(city)
url = (f"https://api.openweathermap.org/data/2.5/weather"
       f"?q={q}&appid={key}&units=metric&lang=zh_cn")
with urllib.request.urlopen(url, timeout=10) as r:
    d = json.load(r)
print(json.dumps({
    "city": d["name"],
    "temp": d["main"]["temp"],
    "feels": d["main"]["feels_like"],
    "desc": d["weather"][0]["description"],
    "humidity": d["main"]["humidity"],
}, ensure_ascii=False))
```

```markdown
---
name: weather-helper
description: 查询指定城市的实时天气与体感温度。用户问天气、气温、
  要不要带伞、穿什么衣服时使用。
allowed-tools: Bash(python3:*), Read
---

# 天气查询

## 步骤

1. 从用户消息中取城市名；没有则问，不要猜
2. 运行 `python3 scripts/weather.py "<城市>"`
3. 脚本返回 JSON：temp 温度、feels 体感、desc 描述、humidity 湿度
4. 用一句话给结论，再补穿衣或带伞建议

## 异常处理

- 退出码非 0：读 stderr，区分「城市不存在」与「Key 无效」
- 超时：重试一次，仍失败则告知用户接口不可用，不要编造天气
```

The reason `description` includes "bring an umbrella" and "what should I wear" is that users really ask that way.

Writing only "query weather" would miss those phrasings.

## Debugging

```bash
# 1. 结构检查：目录里必须有 SKILL.md
ls -R ~/.claude/skills/weather-helper

# 2. 脚本单独跑通，再交给模型
OPENWEATHER_API_KEY=xxx python3 scripts/weather.py 杭州
```

Troubleshooting order:

1. Not triggered → add the user's actual wording to `description`, restart the session so the skill list is rescanned
2. Triggered but steps go off track → the body steps aren't specific enough; add commands and decision conditions
3. Error → run the script manually first to determine whether it's a script issue or a calling issue
4. Verbose output → specify the output format and length in the body

After changing a skill file, you must restart the session for it to reload—this is the easiest thing to forget.

## Design principles

Single responsibility: one skill does one thing; split mixed workflows.

Specific description: write what users will say, not abstract goals.

Executable steps: each step maps to a command or a clear decision.

Examples first: one input/output example beats three paragraphs of explanation.

## Common pitfalls

- Stuffing the entire project documentation into SKILL.md: an overly long body crowds the context; put long documents in `references/` and keep only an index and key conclusions in the body
- Writing the description as a feature introduction: `description` is used by the model for routing decisions, so trigger words matter more than adjectives
- Scripts without error handling: network failures and missing keys need explicit messages, or the model will make up results
- Permissions too broad: give `allowed-tools` only what this workflow needs; if `Read` suffices, don't give `Bash`
- Skills with the same name scattered across multiple directories: behavior is uncertain when project-level and personal-level names collide; confirm load priority before renaming
- Forgetting version control: `~/.claude/skills/` should also go into git so you don't have to rewrite it on a new machine

## Getting and sharing

For ready-made skills, check the official repository and community collections first. Installation usually means copying the directory to `~/.claude/skills/`:

```bash
git clone https://github.com/user/awesome-skills.git
cp -r awesome-skills/<skill-name> ~/.claude/skills/
```

Publish your own skills in the structure below; others can copy the directory and use them:

```markdown
# SKILL.md frontmatter 至少包含
name: my-skill
description: 做什么 + 什么时候用
```

Add three things to the README: dependencies, configuration items (environment variables), and a minimal example.

Add a license as needed; MIT is the most common.

## Related reading

- [Hermes Agent: A self-hostable open-source AI agent](/en/ai/hermesAgent): the host environment for running these skills
- [OpenClaw Open-Source AI Assistant Deployment Guide](/en/ai/openclaw): a complete example of connecting to a messaging platform

## References

- [Claude Code documentation](https://docs.anthropic.com)
- [Anthropic: Introduction to Agent Skills](https://www.anthropic.com/news/agent-skills)
- [Model Context Protocol](https://modelcontextprotocol.io)
- [Official MCP server list](https://github.com/modelcontextprotocol/servers)