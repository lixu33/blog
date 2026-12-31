---
isTimeLine: true
title: "Getting Started with AI Agent Skills: From Concept to a Runnable Skill Package"
description: Explain how Agent Skills, tool calling and MCP divide responsibilities; describe the SKILL.md directory structure, frontmatter fields and three-level progressive loading mechanism; and provide two runnable skill examples—committing code and checking the weather—plus debugging methods and a troubleshooting checklist for common pitfalls.
date: 2026-01-24
updated: 2026-12-30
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
    content: AI Agent,Agent Skills,SKILL.md,LLM,MCP,Model Context Protocol,Claude Code,Tool calling,Prompt engineering,Progressive Loading
translatedFrom: 65aedd1fcfbfa552
---
# Getting Started with AI Agent Skills: From Concept to a Runnable Skill Package

Ask the same model "how do I commit code" in a web chat, and it only hands you three git commands.

Say "commit this for me" in Claude Code, and it first runs `git status`, reads the diff, and digs through the project's commit history to learn the style.

After writing the message, it still asks you to confirm.

The difference isn't in the model weights — it's the `SKILL.md` sitting in the working directory.

## Which Layer Do Tools, MCP, and Skills Each Own

All the model can do on its own is reason and generate text. Making it actually *do* things takes three pieces working together.

| Layer | Responsibility |
|---|---|
| Tool calling | Provides atomic actions, such as reading files or running commands |
| MCP | Brings external systems in through a unified protocol |
| Skills | Teaches the model how to combine actions to complete a task |

Tools are the hands, MCP is the interface, Skills are the operating manual. Without the manual, the model is improvising in front of the `bash` tool, and the same task takes a different path every time.

With the manual, the process is fixed and results are reproducible.

Concretely, for the "commit code" task:

```
没有 Skill：
  模型 → 建议三条命令 → 用户手动执行

有 Skill：
  git status → git diff → 读 git log 学风格
  → 生成 message → 用户确认 → git add + git commit
```

The difference is that the knowledge lives in a file instead of being cobbled together in a prompt every time.

## Why Not Write the Process into the System Prompt

The system prompt is sent on every turn.

Documenting one complex process easily runs to a thousand tokens, and that's a high always-on cost. Stack ten processes together and they start interfering with each other.

Skills solve this with on-demand reading.

At startup, only the name and description of each skill are loaded — a few dozen tokens apiece.

When a task matches, the body of that skill's `SKILL.md` gets read — a few thousand tokens.

Bundled scripts, templates, or reference docs are only read when execution genuinely needs them.

That way, installing twenty skills won't blow up your context. Only the one actually in use gets expanded.

The trade-off is an extra file-read round trip, plus the model has to be able to judge from the description whether a skill applies.

## Where in the Flow Loading Happens

<Diagram name="skills-flow" caption="Skills load on demand: no description match means a normal conversation; a match means reading the body" />

A description that clearly states *when to use it* determines whether the body gets read.

A body that clearly states *how to do it* determines the quality of execution.

Neither needs special syntax — just natural language plus the necessary command examples.

## Writing Your First Skill: commit-helper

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

- `name` uses lowercase with hyphens, matching the directory name
- `description` states the trigger conditions, including the exact words a user might say; keep it within a few hundred characters
- Write the body steps in the imperative, with one input/output example — more effective than adjectives
- When you need to restrict tools, declare them with `allowed-tools`, e.g. allow only `Bash(git:*)` and `Read`
- One skill does one thing; split mixed processes apart
- Each step maps to one command or one explicit decision

Project-level skills live under the repo's `.claude/skills/`, get committed alongside the code, and are shared by the team; personal skills go in `~/.claude/skills/` and work across projects.

## Pairing a Skill with a Script: Weather Lookup

A skill with a script illustrates the value of on-demand reading better:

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

The `description` mentions "bring an umbrella" and "what to wear" because that's genuinely how users ask. Writing only "check the weather" misses those phrasings.

## When a Skill Doesn't Trigger, Check in This Order

```bash
# 1. 结构检查：目录里必须有 SKILL.md
ls -R ~/.claude/skills/weather-helper

# 2. 脚本单独跑通，再交给模型
OPENWEATHER_API_KEY=xxx python3 scripts/weather.py 杭州
```

The troubleshooting order:

1. Didn't trigger → add the user's exact words to `description`, then restart the session so the skill list is rescanned
2. Triggered but steps went off track → the body steps aren't specific enough; add commands and decision criteria
3. Error thrown → run the script by hand first to determine whether the script or the invocation is at fault
4. Bloated output → specify the output format and length in the body

Skill file changes only reload after a session restart — the easiest thing to forget.

## Installing Other People's Skills, or Shipping Your Own

For ready-made skills, start with the official repository and community collections; installation usually means copying the directory into `~/.claude/skills/`:

```bash
git clone https://github.com/user/awesome-skills.git
cp -r awesome-skills/<skill-name> ~/.claude/skills/
```

Publish your own skill with the structure below, and others can just copy the directory:

```markdown
# SKILL.md frontmatter 至少包含
name: my-skill
description: 做什么 + 什么时候用
```

Add three sections to the README: dependencies, configuration (environment variables), and a minimal example. Add a license as needed — MIT is the most common.

## Avoid These Pitfalls First

- Stuffing the whole project doc into SKILL.md: an overlong body eats into your context; put long documents in `references/` and leave only an index and key conclusions in the body
- Writing the description as a feature overview: `description` is for the model's routing decision, so trigger words matter more than adjectives
- Scripts without error handling: network failures and missing keys need explicit messages, or the model will make up results on its own
- Over-broad permissions: grant only what this flow requires in `allowed-tools`; if `Read` will do, don't hand out `Bash`
- Same-named skills scattered across directories: behavior is undefined when project-level and personal skills collide; confirm load precedence before renaming
- Forgetting version control: `~/.claude/skills/` belongs in git too, so switching machines doesn't mean rewriting everything

## Related Reading

- [Hermes Agent: a self-hostable open-source AI agent](/en/ai/hermesAgent): the host environment where these skills run
- [OpenClaw Open-Source AI Assistant Deployment Guide](/en/ai/openclaw): a complete example of hooking up a messaging platform

## References

- [Claude Code documentation](https://docs.anthropic.com)
- [Anthropic: Introducing Agent Skills](https://www.anthropic.com/research/equipping-agents-for-the-real-world-with-agent-skills)
- [Model Context Protocol](https://modelcontextprotocol.io)
- [Official MCP server list](https://github.com/modelcontextprotocol/servers)