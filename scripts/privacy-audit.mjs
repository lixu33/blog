#!/usr/bin/env node
// 隐私扫描 —— 文章里不该出现的身份 / 基础设施信息。
//
// 用法：
//   node scripts/privacy-audit.mjs              # 扫 docs/**/*.md（中英都扫）
//   node scripts/privacy-audit.mjs ai/dsh.md    # 只查一篇
//
// 退出码：0 = 干净，1 = 有命中。命中不等于一定泄露，逐条看：示例值换成 192.0.2.x / example.com。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DOCS = path.join(ROOT, 'docs')

const IPV4_OK = new Set(['127.0.0.1', '0.0.0.0', '255.255.255.255', '10.0.0.1', '10.0.0.2'])
function ipOk(ip) {
  if (IPV4_OK.has(ip)) return true
  return /^(192\.0\.2|198\.51\.100|203\.0\.113)\./.test(ip) // 文档示例网段
}

const RULES = [
  { name: '邮箱', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  { name: 'Windows 用户目录', re: /C:[\\/]+Users[\\/]+[^\\/\s"'`]+/gi },
  { name: 'Linux 用户目录', re: /\/home\/[a-z][a-z0-9_-]*/g },
  { name: '令牌', re: /\b(sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,}|Bearer\s+[A-Za-z0-9._-]{16,})/g },
  { name: '手机号', re: /(?<!\d)1[3-9]\d{9}(?!\d)/g },
  { name: '私人 ID', re: /\b(1922470293|15685|15687|447035380|lixu402674|44703)\b/g }
]

function collect(target) {
  if (target) {
    const p = path.isAbsolute(target) ? target : path.join(DOCS, target.replace(/^docs\//, ''))
    return fs.existsSync(p) ? [p] : []
  }
  const out = []
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue
      const full = path.join(dir, e.name)
      if (e.isDirectory()) walk(full)
      else if (e.name.endsWith('.md')) out.push(full)
    }
  }
  walk(DOCS)
  return out
}

const files = collect(process.argv[2])
let hits = 0
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8')
  const rel = path.relative(ROOT, f)
  for (const { name, re } of RULES) {
    for (const m of s.matchAll(re)) {
      const line = s.slice(0, m.index).split('\n').length
      console.log(`✗ ${rel}:${line} [${name}] ${m[0].slice(0, 60)}`)
      hits++
    }
  }
  // IPv4：除白名单/示例网段外都算
  for (const m of s.matchAll(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g)) {
    if (!ipOk(m[0])) {
      const line = s.slice(0, m.index).split('\n').length
      console.log(`✗ ${rel}:${line} [IP] ${m[0]}`)
      hits++
    }
  }
}

if (hits) {
  console.log(`\n隐私扫描：${hits} 处命中（${files.length} 个文件）`)
  process.exit(1)
}
console.log(`隐私扫描通过（${files.length} 个文件）`)
