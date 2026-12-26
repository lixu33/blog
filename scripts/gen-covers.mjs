// 生成每篇文章的分享封面（1200×630）HTML + manifest，供 ego-browser 截图。
// 用法：node scripts/gen-covers.mjs  → 输出到 /mnt/c/Users/44703/Downloads/zeno/tmp/covers/
//       再由 ego-browser 脚本读 manifest.json 逐张截图，最后拷进 docs/public/og/
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const docs = path.join(root, 'docs')
const outDir = process.env.COVERS_DIR || '/mnt/c/Users/44703/Downloads/zeno/tmp/covers'
fs.mkdirSync(outDir, { recursive: true })

const SERIES = [
  { key: 'ai', zh: 'AI 工具拆解', en: 'AI Tools' },
  { key: 'backend', zh: '后端手记', en: 'Backend Notes' },
  { key: 'devops', zh: '运维手册', en: 'DevOps Notes' },
  { key: 'frontend', zh: '前端笔记', en: 'Frontend Notes' },
  { key: 'security', zh: '安全笔记', en: 'Security Notes' }
]

function parseFm(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!m) return {}
  const out = {}
  for (const line of m[1].split(/\r?\n/)) {
    const mm = line.match(/^([A-Za-z_]+):\s*(.*)$/)
    if (!mm) continue
    let v = mm[2].trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
    out[mm[1]] = v
  }
  return out
}

function readPosts(lang) {
  const base = lang === 'en' ? path.join(docs, 'en') : docs
  const posts = []
  for (const s of SERIES) {
    const dir = path.join(base, s.key)
    if (!fs.existsSync(dir)) continue
    for (const f of fs.readdirSync(dir).sort()) {
      if (!f.endsWith('.md') || f === 'index.md') continue
      const fm = parseFm(fs.readFileSync(path.join(dir, f), 'utf8'))
      if (!fm.title || !fm.date) continue
      posts.push({
        lang,
        rel: `${lang === 'en' ? 'en/' : ''}${s.key}/${f.replace(/\.md$/, '')}`,
        title: fm.title,
        date: fm.date,
        series: s
      })
    }
  }
  // 系列内按日期升序编号（最早 = 01），与站点 ArticleKicker / HomeC2 一致
  for (const s of SERIES) {
    posts
      .filter((p) => p.series.key === s.key)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
      .forEach((p, i) => { p.num = String(i + 1).padStart(2, '0') })
  }
  return posts
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const byLang = { zh: readPosts('zh'), en: readPosts('en') }
const all = [...byLang.zh, ...byLang.en]

const html = (p) => `<!doctype html>
<html lang="${p.lang === 'en' ? 'en' : 'zh-CN'}">
<head>
<meta charset="utf-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 1200px; height: 630px; overflow: hidden; }
  :root {
    --paper: #f8f4ec;
    --ink: #1c1a17;
    --muted: #6e675c;
    --coral: #ad4f2f;
    --serif: "Noto Serif SC", "Songti SC", "SimSun", "STSong", Georgia, serif;
    --mono: ui-monospace, "SF Mono", Consolas, monospace;
  }
  .cover-page { width: 1200px; height: 630px; background: var(--paper); position: relative; overflow: hidden; }
  .cp-top { display: flex; justify-content: space-between; align-items: baseline; padding: 44px 56px 0; font-family: var(--mono); font-size: 15px; letter-spacing: .18em; color: var(--coral); }
  .cp-top .brand2 { font-family: var(--serif); font-size: 22px; letter-spacing: .06em; color: var(--ink); font-weight: 700; }
  .cp-title { font-family: var(--serif); font-weight: 700; font-size: 58px; line-height: 1.32; letter-spacing: .01em; margin: 56px 56px 0; max-width: 1080px; text-wrap: balance; }
  .cp-meta { position: absolute; left: 56px; bottom: 46px; font-family: var(--mono); font-size: 14px; letter-spacing: .1em; color: var(--muted); }
  svg.cp-art { position: absolute; right: 0; bottom: 0; width: 360px; height: auto;
    -webkit-mask-image: linear-gradient(to right, transparent 0, #000 18%);
    mask-image: linear-gradient(to right, transparent 0, #000 18%); }
</style>
</head>
<body>
<div class="cover-page">
  <div class="cp-top">
    <span class="brand2">烟霞不系舟</span>
    <span>${p.lang === 'en' ? p.series.en : p.series.zh} · ${p.num}</span>
  </div>
  <div class="cp-title" id="t">${esc(p.title)}</div>
  <div class="cp-meta">${p.date} · BLOG.LIXU.DEV</div>
  <svg class="cp-art" viewBox="0 0 420 300" aria-hidden="true">
    <defs>
      <linearGradient id="sunGc" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#f3b27c"/><stop offset=".55" stop-color="#dd7c5f"/><stop offset="1" stop-color="#c76b8d"/>
      </linearGradient>
    </defs>
    <circle cx="292" cy="120" r="72" fill="url(#sunGc)"/>
    <circle cx="292" cy="120" r="98" fill="none" stroke="#1c1a17" stroke-opacity=".16" stroke-dasharray="1.5 9" stroke-width="1.5"/>
    <path d="M0 216 C 60 202 110 228 170 216 S 270 196 320 210 S 390 224 420 214 L420 300 L0 300 Z" fill="#eee3cd"/>
    <path d="M0 246 C 70 232 120 258 185 246 S 290 228 340 240 S 400 252 420 246 L420 300 L0 300 Z" fill="#f6ecda"/>
    <path d="M0 276 C 75 262 130 286 195 276 S 300 258 350 270 S 405 282 420 276 L420 300 L0 300 Z" fill="#e7d2b4"/>
    <g transform="translate(96, 108) scale(.8)" stroke="#1c1a17" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">
      <line x1="0" y1="92" x2="0" y2="-6"/>
      <path d="M5 -2 L 62 96 L 5 96 Z" fill="#cf6540"/>
      <path d="M-5 8 L -48 96 L -5 96 Z" fill="#f7efe0"/>
      <path d="M-64 92 L 64 92 L 50 116 Q 0 136 -50 116 Z" fill="#f7efe0"/>
    </g>
  </svg>
</div>
<script>
  // 标题自动收缩：不超过 250px 高（给右下角插画与底部署名留量）
  (function () {
    var el = document.getElementById('t');
    var fs = 58;
    el.style.fontSize = fs + 'px';
    while (el.getBoundingClientRect().height > 250 && fs > 30) {
      fs -= 2;
      el.style.fontSize = fs + 'px';
    }
  })();
</script>
</body>
</html>`

const manifest = []
for (const p of all) {
  const base = p.rel.replace(/\//g, '-')
  const file = path.join(outDir, base + '.html')
  fs.writeFileSync(file, html(p))
  manifest.push({
    file: file.replace(/^\/mnt\/c\//, 'C:/'),
    out: path.join(outDir, base + '.png').replace(/^\/mnt\/c\//, 'C:/'),
    rel: p.rel
  })
}
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 1))
console.log('generated', manifest.length, 'covers →', outDir)
