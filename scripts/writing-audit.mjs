#!/usr/bin/env node
// 博客写作审计 —— 按「blog-post-writing」技能的硬指标 + AI 腔黑名单，给中文稿打红绿灯。
//
// 用法：
//   node scripts/writing-audit.mjs                    # 全部中文文章（有 date 的）
//   node scripts/writing-audit.mjs docs/ai/dsh.md     # 只查一篇（发布前）
//   node scripts/writing-audit.mjs ai/dsh.md          # 相对 docs/ 也行
//
// 通过线：均段 30–250、均句 ≤90、单句段 ≤30%、连续单句段 ≤3、表格 ≤1 个、粗体 ≤2、第一人称 0–4 次/千字、黑名单 0
// 退出码：全绿 0，有红 1。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DOCS = path.join(ROOT, 'docs')

const LIMIT = {
  avgPara: [30, 250],
  avgSent: 90,
  singlePara: 0.3, // 单句段占比上限（Google AI 改写样文 24%）
  singleRun: 3, // 连续单句段上限（样文 3）
  tables: 1,
  bold: 2,
  firstPerson: [0, 4], // 0–4 都算过；>4 = 太自我（不设下限）
  blacklist: 0
}

// 只看中文稿：docs/<分类>/*.md（跳过 en、.vitepress、index.md 与没有 date 的页）
function collect(dir = DOCS, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'en' || e.name === 'node_modules') continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) collect(p, out)
    else if (e.name.endsWith('.md') && e.name !== 'index.md') out.push(p)
  }
  return out
}

const splitFm = (md) => {
  if (!md.startsWith('---')) return null
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  if (!m) return null
  return { fm: m[1], body: md.slice(m[0].length) }
}

// AI 腔黑名单（对应技能里的病灶表）；每条都能说清为什么留
const BLACKLIST = [
  { name: '不是A而是B', re: /不是[^。！？\n]{0,16}而是/g },
  { name: '不仅…更是', re: /不仅[^。！？\n]{0,16}(?:更是|还是|而且)/g },
  { name: '起跑式预告', re: /(?:接下来|下面|让我们|让我)(?:让?我们|咱们)?(?:一起)?(?:来)?(?:看看|了解|学习|深入|看)/g },
  { name: '总结拔高', re: /总而言之|综上所述|总之|写在最后|总结一下|希望对你有所帮助|希望对你有帮助|希望本文|祝你/g },
  { name: '时代铺垫', re: /(?:随着|在当今|在这个)[^。！？\n]{0,10}(?:时代|发展|普及|浪潮)/g },
  { name: '值得注意', re: /值得注意|需要说明的是|值得一提的是/g },
  { name: '首先其次', re: /首先[^。\n]{0,30}[。；，]?[^。\n]{0,20}其次/g },
  { name: '本文将', re: /本文(?:将|会|介绍|讲)/g },
  { name: '自指表功', re: /结论先行|我查过了|按你的要求/g },
  { name: '文白夹杂', re: /凡事皆有其命门/g },
  { name: '带你了解', re: /(?:让我们|带你|一起)(?:看看|了解|深入)/g }
]

const cpLen = (s) => [...s].length // 按 Unicode 码点算长度（与 Python len 一致，emoji 不重复计）

function audit(file) {
  const md = fs.readFileSync(file, 'utf8')
  const sp = splitFm(md)
  if (!sp || !/^date:/m.test(sp.fm)) return null
  const body = sp.body
  // 口径：fenced code 不进正文统计（否则大段代码会被拼成一个「长句」）
  // 注：前缀判断用未 trim 的原始行（缩进的 `- 列表项` 不算正文段落）
  const proseBody = body.replace(/```[\s\S]*?```/g, '')
  const paras = proseBody
    .split('\n')
    .filter((l) => l.trim() && !l.startsWith('#') && !l.startsWith('```') && !l.startsWith('|') && !l.startsWith('<') && !l.startsWith('-') && !l.startsWith('>') && !l.startsWith('!') && !/^[123]\./.test(l))
    .map((l) => l.trim())
    .filter((l) => cpLen(l) > 12)
  const prose = paras.join('\n')
  const cjk = (prose.match(/[\u4e00-\u9fff]/g) || []).length
  const sents = prose
    .replace(/\n/g, '')
    .split(/(?<=[。！？；])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 3)
  const totalSent = sents.reduce((n, s) => n + cpLen(s), 0)

  // 单句段：一段里切出来的句子 ≤1 个；算总数占比与最长连续段数
  const paraSentCounts = paras.map((p) => p.split(/(?<=[。！？；])/).map((s) => s.trim()).filter((s) => s.length > 3).length)
  const singleParas = paraSentCounts.filter((n) => n <= 1).length
  const singlePara = singleParas / Math.max(paras.length, 1)
  let singleRun = 0
  let run = 0
  for (const n of paraSentCounts) {
    if (n <= 1) { run++; if (run > singleRun) singleRun = run } else run = 0
  }

  // 表格：按「表块」计数（连续 | 行算一个表）；行数只做展示
  const lines = body.split('\n')
  let tableRows = 0
  let tables = 0
  lines.forEach((l, i) => {
    if (/^\|/.test(l)) {
      tableRows++
      if (i === 0 || !/^\|/.test(lines[i - 1])) tables++
    }
  })

  const bold = Math.floor((body.match(/\*\*/g) || []).length / 2)
  const firstPerson = cjk ? (prose.match(/我/g) || []).length / cjk * 1000 : 0

  const hits = []
  for (const { name, re } of BLACKLIST) {
    const m = body.match(re)
    if (m) hits.push({ name, count: m.length, sample: m[0] })
  }

  const avgPara = Math.round(cpLen(prose) / Math.max(paras.length, 1))
  const avgSent = Math.round((totalSent / Math.max(sents.length, 1)) * 10) / 10

  const checks = {
    avgPara: avgPara >= LIMIT.avgPara[0] && avgPara <= LIMIT.avgPara[1],
    avgSent: avgSent <= LIMIT.avgSent,
    singlePara: singlePara <= LIMIT.singlePara,
    singleRun: singleRun <= LIMIT.singleRun,
    tables: tables <= LIMIT.tables,
    bold: bold <= LIMIT.bold,
    firstPerson: firstPerson <= LIMIT.firstPerson[1],
    blacklist: hits.length <= LIMIT.blacklist
  }
  return {
    file: path.relative(ROOT, file),
    avgPara, avgSent, singlePara: Math.round(singlePara * 100), singleRun, tables, tableRows, bold, firstPerson: Math.round(firstPerson * 10) / 10, hits, checks,
    pass: Object.values(checks).every(Boolean)
  }
}

const mark = (ok) => (ok ? '✓' : '✗')
const args = process.argv.slice(2)
let files
if (args.length) {
  files = args.map((a) => {
    if (fs.existsSync(path.resolve(a))) return path.resolve(a)
    if (fs.existsSync(path.join(DOCS, a))) return path.join(DOCS, a)
    console.error('找不到文件：' + a)
    process.exit(2)
  })
} else {
  files = collect().sort()
}

const results = files.map(audit).filter(Boolean)
if (!results.length) {
  console.error('没有找到有 date 的中文稿')
  process.exit(2)
}

// 表头
const pad = (s, n) => String(s).padEnd(n)
console.log(`写作审计（中文稿 ${results.length} 篇）  通过线：均段 30–250 · 均句 ≤90 · 单句段 ≤30% · 连单 ≤3 · 表格 ≤1 · 粗体 ≤2 · 第一人称 0–4/千字 · 黑名单 0`)
console.log('─'.repeat(112))
console.log('文件'.padEnd(30) + '均段'.padEnd(8) + '均句'.padEnd(9) + '表格(行)'.padEnd(11) + '粗体'.padEnd(6) + '我/千字'.padEnd(8) + '单句段'.padEnd(8) + '连单'.padEnd(6) + '黑名单'.padEnd(8) + '结果')
for (const r of results) {
  const c = r.checks
  console.log(
    pad(r.file, 30) +
      pad(r.avgPara + mark(c.avgPara), 8) +
      pad(r.avgSent + mark(c.avgSent), 9) +
      pad(r.tables + '(' + r.tableRows + ')' + mark(c.tables), 11) +
      pad(r.bold + mark(c.bold), 6) +
      pad(r.firstPerson + mark(c.firstPerson), 8) +
      pad(r.singlePara + '%' + mark(c.singlePara), 8) +
      pad(r.singleRun + mark(c.singleRun), 6) +
      pad(r.hits.length + mark(c.blacklist), 8) +
      (r.pass ? '绿' : '红')
  )
}

const bad = results.filter((r) => !r.pass)
const withHits = results.filter((r) => r.hits.length)
if (withHits.length) {
  console.log('\n黑名单命中：')
  for (const r of withHits) {
    console.log('  ' + r.file)
    for (const h of r.hits) console.log(`    - ${h.name} ×${h.count}：${h.sample.slice(0, 40)}`)
  }
}
console.log(`\n汇总：${results.length - bad.length} 绿 / ${bad.length} 红`)
process.exit(bad.length ? 1 : 0)
