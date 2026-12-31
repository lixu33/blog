---
isTimeLine: true
title: "Agent Skills: The Gap in a SKILL.md"
description: The same model behaves differently on the web and in Claude Code, and the difference lies in the working directory's SKILL.md. The article covers how tools, MCP, and Skills divide responsibilities, the token cost of three-level progressive loading, two skill packages (commit-helper and weather lookup), and the troubleshooting order when skills don't trigger.
date: 2026-01-24
updated: 2026-12-31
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
    content: AI Agent,Agent Skills,SKILL.md,LLM,MCP,Model Context Protocol,Claude Code,Tool Calls,Prompt Engineering,Progressive Loading
translatedFrom: 77731daf6a5da3d8
---
# Agent Skills: The Gap in a SKILL.md

Ask the same model "how do I commit code" on the web and it hands you three git commands; say "commit this for me" in Claude Code and it runs `git status` first, reads the diff, digs through the project's commit history to learn the style, and after writing the message asks you to confirm. The difference isn't in the model weights — it's in the `SKILL.md` in the working directory.

## The Same Commit Task, Two Paths

What the model can do on its own is reason and generate text. To make it follow a fixed process, you need to separate atomic actions, external interfaces, and operational steps. Actions like reading files and running commands are provided by tool calls; external systems are connected via MCP with a unified protocol; and what to do first and how to combine those actions is specified by Skills. Without this operations manual, the model facing the `bash` tool can only improvise, taking a different path every time for the same task; write the process into the manual and pin it down, and the results become reproducible. For the specific task of "committing code":

```
没有 Skill：
  模型 → 建议三条命令 → 用户手动执行

有 Skill：
  git status → git diff → 读 git log 学风格
  → 生成 message → 用户确认 → git add + git commit
```

The difference is that the knowledge lives in a file; you don't have to assemble it from prompts on the fly every time.

## Description Always Loaded, Body Read on Demand

The system prompt is sent every turn, and instructions for a complex process easily run to thousands of tokens — expensive to keep resident, and ten processes stacked together also interfere with one another. Skills switch to "read on demand": at startup only the names and descriptions of all skills are loaded, a few dozen tokens each; when a task matches, only that skill's `SKILL.md` body is read, several thousand tokens; and only when execution truly requires it are the bundled scripts, templates, or reference documents read. That way, installing twenty skills won't blow up the context — only the one actually used gets expanded — at the cost of one extra file-read round trip, and the model having to judge from the description whether it "should be used."

The description states clearly "when to use it," which determines whether the body gets read; the body states clearly "how to do it," which determines the quality of execution. Neither needs any special syntax — just natural language plus the necessary command examples.

## The First Skill: commit-helper

A skill is a directory, with `SKILL.md` required; scripts and long documents go in `scripts/` and `references/` as needed:

```
~/.claude/skills/
└── commit-helper/
    ├── SKILL.md          # 必需
    ├── scripts/          # 可选：脚本
    └── references/       # 可选：长文档
```

`SKILL.md` consists of frontmatter and a body; the former lets the model recognize when to use it, the latter specifies the concrete process:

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

A few fields and writing choices directly determine whether it gets triggered; field names, steps, and tool restrictions all follow conventions:

- `name` uses lowercase plus hyphens, matching the directory name
- `description` states the trigger conditions, includes the exact words users might say, and stays within a few hundred characters
- Write the body's steps in the imperative, with an input/output example — more effective than adjectives
- When tools need to be restricted, declare it with `allowed-tools`, e.g., only `Bash(git:*)` and `Read`
- One skill does one thing; split mixed processes apart
- Each step maps to one command or one explicit judgment

Project-level skills go under `.claude/skills/` in the repository, committed alongside the code and shared by the team; personal skills go in `~/.claude/skills/`, usable across projects.

## A Weather Skill with a Script

A skill with a script better illustrates the value of "read on demand"; `description` is only responsible for matching — `scripts/weather.py` is read only at actual execution time:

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

The reason `description` mentions "bring an umbrella" and "what to wear" is that users really do ask that way; writing only "query the weather" would miss those phrasings.

## Skill Not Triggered: Check in Three Layers

```bash
# 1. 结构检查：目录里必须有 SKILL.md
ls -R ~/.claude/skills/weather-helper

# 2. 脚本单独跑通，再交给模型
OPENWEATHER_API_KEY=xxx python3 scripts/weather.py 杭州
```

Troubleshooting order:

- Not triggered → add the user's exact words to `description`, restart the session so the skill list is rescanned
- Triggered but steps go off track → the body's steps aren't specific enough; add commands and decision conditions
- Error → run the script manually first to confirm whether it's a script problem or an invocation problem
- Verbose output → specify output format and length in the body

Skill file changes require restarting the session to reload; this is the easiest thing to forget.

## Distribution: Copy the Directory and a README

For ready-made skills, check the official repository and community collections first; installation usually means copying the directory to `~/.claude/skills/`:

```bash
git clone https://github.com/user/awesome-skills.git
cp -r awesome-skills/<skill-name> ~/.claude/skills/
```

Publish skills you write in the structure below; others just copy the directory and it works:

```markdown
# SKILL.md frontmatter 至少包含
name: my-skill
description: 做什么 + 什么时候用
```

Add three sections to the README: dependencies, configuration items (environment variables), and one minimal example; add a license as needed — MIT is the most common.

## Six Pitfalls: Descriptions, Scripts, and Permissions

- Cramming the whole project's docs into SKILL.md: overly long bodies eat up context; put long docs in `references/` and keep only an index and key conclusions in the body
- Writing the description as a feature list: `description` is for the model's routing judgment — trigger words matter more than adjectives
- Scripts without error handling: network failures and missing keys both need explicit messages, otherwise the model will make up results
- Granting overly broad permissions: give `allowed-tools` only what this process needs — if `Read` suffices, don't give `Bash`
- Same-named skills scattered across multiple directories: when project-level and personal-level names collide, behavior is undefined; check load priority before renaming
- Forgetting version control: `~/.claude/skills/` should go into git too, so you don't rewrite everything on a new machine

## Related Reading

- [Hermes: All Components in One Process](/en/ai/hermesAgent): the host environment for running these skills
- [OpenClaw: Messages, Memory & Permissions](/en/ai/openclaw): a complete example of message platform integration

## References

- [Claude Code documentation](https://docs.anthropic.com)
- [Anthropic: Introducing Agent Skills](https://www.anthropic.com/research/equipping-agents-for-the-real-world-with-agent-skills)
- [Model Context Protocol](https://modelcontextprotocol.io)
- [MCP official server list](https://github.com/modelcontextprotocol/servers)