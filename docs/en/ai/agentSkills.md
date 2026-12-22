---
isTimeLine: true
title: "AI Agent Skills 101: From Concept to Runnable Skill Package"
description: Explains how Agent Skills divide responsibilities with tool calling and MCP, covers the SKILL.md directory structure, frontmatter fields and three-level progressive loading, and provides two runnable skill examples (committing code and querying weather), plus debugging methods and a troubleshooting checklist for common pitfalls.
date: 2026-01-24
updated: 2026-10-31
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
    content: AI Agent,Agent Skills,SKILL.md,LLM,MCP,Model Context Protocol,Claude Code,Tool Calling,Prompt Engineering,Progressive Loading
translatedFrom: 5930d8428dc836d2
---
# Getting Started with AI Agent Skills: From Concept to a Runnable Skill Package

Ask the same model "how do I commit code" on a web page and you get three git commands. Say "help me commit" in Claude Code and it first runs `git status`, reads the diff, digs through the project's commit history to learn the style, then writes the message and asks you to confirm. The difference isn't in the model weights — it's the `SKILL.md` sitting in the working directory.

Below we cover how Skills fit alongside tools and MCP, the structure and loading mechanism of SKILL.md, two examples you can run right away, and lessons learned from debugging and tripping over pitfalls.

## TL;DR

- **Skills are manuals for the model**, written in Markdown — no code changes, no training, drop them in a directory and they work
- **Loading is tiered**: at rest they cost only a few dozen tokens for name and description; the body is read only when a task matches; bundled scripts are read only when needed
- **One Skill, one directory**: `SKILL.md` must have `name` and `description`, and any other files are referenced on demand
- **Bad skills are usually bad descriptions**: `description` decides whether it gets triggered, the body decides whether it does the right thing once triggered

## 1. Concept: The Division of Labor Across Three Layers

What the model can do on its own is reason and generate text. For it to "know how to do" something, three things need to work together:

| Layer | Responsibility |
|---|---|
| Tool calling | Provide atomic actions, such as reading files or running commands |
| MCP | Connect external systems through a unified protocol |
| Skills | Teach the model how to combine actions to complete a task |

Tools are the hands, MCP is the interface, and Skills are the operating manual. Without a manual, a model facing the `bash` tool can only improvise, and the same task takes a different path every time; with a manual, the flow is fixed and the result is reproducible.

Concretely, for the "commit code" task:

```
没有 Skill：
  模型 → 建议三条命令 → 用户手动执行

有 Skill：
  git status → git diff → 读 git log 学风格
  → 生成 message → 用户确认 → git add + git commit
```

The difference is that the knowledge lives in a file, rather than being stitched together from the prompt on every run.

## 2. Why Files Instead of Stuffing It Into the System Prompt

The system prompt is sent on every turn, and the description of one complex flow can easily run to thousands of tokens. The resident cost is high, and ten flows stacked together will interfere with each other.

Skills solve this with "read on demand":

| Stage | Content loaded | Rough cost |
|---|---|---|
| Startup | Names + descriptions of all skills | Tens of tokens each |
| Task match | The skill's `SKILL.md` body | Thousands of tokens |
| When execution needs it | Bundled scripts, templates, reference docs | Read per file |

That way you can install twenty skills without blowing up the context — only the one you actually use gets expanded. The cost is one extra round trip for a file read, plus the requirement that the model be able to decide from the description whether the skill applies.

## 3. Loading Flow

<Figure src="https://img.lixu.dev/rest/2026/12/wneekPk.png" alt="Skills loading flow: a user request first checks the skill list, the description must match before the SKILL.md body is read, other files are read on demand when referenced, and finally the steps are executed" caption="Skills load on demand: if the description doesn't match, it's a normal conversation; only a match leads to reading the body" />

Writing the description clearly — "when to use this" — determines whether the body gets read; writing the body clearly — "how to do it" — determines execution quality. Neither needs special syntax; it's just natural language plus the necessary command examples.

## 4. Writing Your First Skill

Directory structure:

```
~/.claude/skills/
└── commit-helper/
    ├── SKILL.md          # 必需
    ├── scripts/          # 可选：脚本
    └── references/       # 可选：长文档
```

`SKILL.md` consists of frontmatter and a body:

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

- `name` uses lowercase with hyphens and matches the directory name
- `description` states the trigger conditions, including the exact words a user might say, kept within a few hundred characters
- Write the body steps in the imperative mood, with one input/output example — that beats adjectives
- When you need to restrict tools, declare `allowed-tools`, for example allowing only `Bash(git:*)` and `Read`

Project-level skills go under the repo's `.claude/skills/` so they're committed with the code and shared by the team; personal skills go in `~/.claude/skills/` and work across projects.

## 5. Hands-on: A Weather Lookup Skill

A skill with a script illustrates the value of "read on demand" better:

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

The reason `description` mentions "bring an umbrella" and "what should I wear" is that users really do ask that way; writing only "check the weather" will miss those phrasings.

## 6. Debugging

```bash
# 1. 结构检查：目录里必须有 SKILL.md
ls -R ~/.claude/skills/weather-helper

# 2. 脚本单独跑通，再交给模型
OPENWEATHER_API_KEY=xxx python3 scripts/weather.py 杭州
```

Troubleshooting order:

1. **Not triggered** → add the user's exact words to `description`, and restart the session so the skill list is rescanned
2. **Triggered but the steps went off track** → the body steps aren't specific enough; add the commands and decision conditions
3. **Errors** → run the script manually first to see whether the problem is in the script or in how it's invoked
4. **Verbose output** → specify the output format and length in the body

After editing a skill file you must restart the session to reload it — this is the easiest thing to forget.

## 7. Design Principles

| Principle | Description |
|---|---|
| Single responsibility | One skill does one thing; split mixed flows apart |
| Concrete description | Write the words users actually say, not an abstract goal |
| Executable steps | Each step maps to a command or a clear decision |
| Examples first | One input/output example beats three paragraphs of explanation |

## 8. Common Pitfalls

- **Dumping the entire project documentation into SKILL.md**: an overlong body eats into the context — put long docs in `references/` and keep only an index and key conclusions in the body
- **Writing the description as a feature introduction**: `description` is used by the model for routing decisions, so trigger words matter more than adjectives
- **Scripts with no error handling**: network failures and missing keys need explicit messages, otherwise the model will make up its own results
- **Granting overly broad permissions**: `allowed-tools` should include only what this flow needs — if `Read` will do, don't hand out `Bash`
- **Same-named skills scattered across directories**: when a project-level and personal-level skill share a name, behavior is unpredictable — confirm loading precedence before renaming
- **Forgetting version control**: `~/.claude/skills/` should be in git too, so you don't have to rewrite them on a new machine

## 9. Finding and Sharing Skills

For ready-made skills, start with the official repository and community collections; installation usually just means copying the directory to `~/.claude/skills/`:

```bash
git clone https://github.com/user/awesome-skills.git
cp -r awesome-skills/<skill-name> ~/.claude/skills/
```

Publish skills you write in the structure below, and anyone can copy the directory to use them:

```markdown
# SKILL.md frontmatter 至少包含
name: my-skill
description: 做什么 + 什么时候用
```

Add three sections to the README: dependencies, configuration (environment variables), and a minimal example. Add a license if needed — MIT is the most common.

## Related Reading

- [Hermes Agent: a self-hostable open-source AI agent](/en/ai/hermesAgent): the host environment for running these skills
- [OpenClaw open-source AI assistant deployment guide](/en/ai/openclaw): a complete example of connecting messaging platforms

## References

- [Claude Code documentation](https://docs.anthropic.com)
- [Anthropic: introducing Agent Skills](https://www.anthropic.com/news/agent-skills)
- [Model Context Protocol](https://modelcontextprotocol.io)
- [MCP official server list](https://github.com/modelcontextprotocol/servers)