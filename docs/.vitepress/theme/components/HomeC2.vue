<script setup lang="ts">
import { computed } from 'vue'
import { useData, withBase } from 'vitepress'
import { SERIES, seriesForPath, seriesName, seriesIndex, sortedPosts, postDate, useBlogArticles } from '../series'

const { localeIndex } = useData()
const isEN = computed(() => localeIndex.value === 'en')
const docs = useBlogArticles()

const posts = computed(() => sortedPosts(docs.value))
const idx = computed(() => seriesIndex(posts.value, isEN.value))
const lead = computed(() => posts.value[0])
const rest = computed(() => posts.value.slice(1, 6))
const seriesList = computed(() =>
  SERIES.map((s) => ({
    ...s,
    name: seriesName(s, isEN.value),
    count: posts.value.filter((p) => seriesForPath(p.route)?.key === s.key).length,
    link: withBase(`${isEN.value ? '/en' : ''}/${s.key}/`)
  }))
)
const allLink = computed(() => withBase(isEN.value ? '/en/timeline' : '/timeline'))
const rssLink = withBase('/feed.rss')

const T = computed(() =>
  isEN.value
    ? {
        label: 'PERSONAL NOTES · SINCE 2023',
        h1: 'Write something.',
        sub: 'About code, tools, and the road ahead.',
        lede: "I'm 烟霞不系舟. Notes on AI agents, backend and DevOps — and a few questions I haven't figured out yet.",
        recent: 'Recently written',
        recentNote: `Newest first · ${posts.value.length} posts`,
        all: 'All posts →',
        series: 'Series',
        about: 'About',
        aboutText: 'I write code. Breakdowns and notes, occasionally off-topic.',
        rssText: 'Updates are infrequent — RSS is the easiest way to follow.',
        rss: 'RSS →',
        foot: '© 2026 烟霞不系舟 · Write Something Today'
      }
    : {
        label: '个人笔记 · SINCE 2023',
        h1: '总要写点什么。',
        sub: '关于代码、工具和远方。',
        lede: '我是烟霞不系舟。这里记一些 AI agent、后端和运维的拆解，和一些还没想明白的问题。',
        recent: '最近写的',
        recentNote: `按时间倒序 · ${posts.value.length} 篇`,
        all: '全部文章 →',
        series: '系列',
        about: '关于',
        aboutText: '烟霞不系舟，写代码的人。这里放一些拆解和笔记，偶尔跑题。',
        rssText: '更新不勤，RSS 订阅最省心。',
        rss: 'RSS →',
        foot: '© 2026 烟霞不系舟 · 总要写点什么'
      }
)

const dateOf = (p: { meta: Record<string, any> }) => postDate(p.meta.date)
const hrefOf = (p: { route: string }) => withBase(p.route)
</script>

<template>
  <div class="home-c2">
    <section class="c2-hero">
      <div class="c2-wrap">
        <div class="c2-label">{{ T.label }}</div>
        <h1 class="c2-h1">{{ T.h1 }}<span>{{ T.sub }}</span></h1>
        <p class="c2-lede">{{ T.lede }}</p>

        <div class="c2-art c2-art--desk">
          <svg viewBox="0 0 1120 250" role="img" aria-label="海浪、落日和一叶小舟">
            <defs>
              <linearGradient id="c2SunDesk" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#f3b27c" />
                <stop offset=".55" stop-color="#dd7c5f" />
                <stop offset="1" stop-color="#c76b8d" />
              </linearGradient>
            </defs>
            <circle cx="930" cy="92" r="72" fill="url(#c2SunDesk)" />
            <circle cx="930" cy="92" r="98" fill="none" stroke="#1c1a17" stroke-opacity=".16" stroke-dasharray="1.5 9" stroke-width="1.5" />
            <path d="M66 112 q 14 -28 44 -20 q 10 -26 42 -16 q 22 -8 30 16 q 24 -2 26 20 z" fill="#f3e9d6" stroke="#1c1a17" stroke-width="2" stroke-linejoin="round" />
            <path d="M620 76 q 12 -20 34 -14 q 8 -18 28 -10 q 16 -4 20 12 q 16 0 18 12 z" fill="#f3e9d6" stroke="#1c1a17" stroke-width="2" stroke-linejoin="round" />
            <path d="M250 76 q 10 -10 20 0 M270 76 q 10 -10 20 0" fill="none" stroke="#1c1a17" stroke-width="2" stroke-linecap="round" />
            <path d="M480 56 q 8 -8 16 0 M496 56 q 8 -8 16 0" fill="none" stroke="#1c1a17" stroke-width="1.8" stroke-linecap="round" />
            <circle cx="180" cy="40" r="2" fill="#1c1a17" />
            <circle cx="780" cy="40" r="1.8" fill="#1c1a17" />
            <circle cx="1060" cy="150" r="1.8" fill="#1c1a17" />
            <path d="M0 198 C 120 178 230 214 360 196 S 600 170 740 192 S 980 214 1120 194 L1120 250 L0 250 Z" fill="#eee3cd" />
            <path d="M0 234 C 140 214 260 252 400 234 S 660 210 800 230 S 1020 252 1120 234 L1120 250 L0 250 Z" fill="#f6ecda" />
            <path d="M120 248 q 30 -14 60 0" fill="none" stroke="#2f5b74" stroke-width="2" stroke-linecap="round" />
            <g transform="translate(330, 88) scale(.9)" stroke="#1c1a17" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">
              <line x1="0" y1="92" x2="0" y2="-6" />
              <path d="M5 -2 L 62 96 L 5 96 Z" fill="#cf6540" />
              <path d="M-5 8 L -48 96 L -5 96 Z" fill="#f7efe0" />
              <path d="M-64 92 L 64 92 L 50 116 Q 0 136 -50 116 Z" fill="#f7efe0" />
              <path d="M-54 102 L 52 102" fill="none" stroke-width="2" />
            </g>
            <path d="M282 214 q 20 6 40 0 M292 228 q 14 5 28 0" fill="none" stroke="#1c1a17" stroke-opacity=".38" stroke-width="2" stroke-linecap="round" />
          </svg>
        </div>

        <div class="c2-art c2-art--mob">
          <svg viewBox="0 0 390 220" role="img" aria-label="海浪、落日和一叶小舟">
            <defs>
              <linearGradient id="c2SunMob" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#f3b27c" />
                <stop offset=".55" stop-color="#dd7c5f" />
                <stop offset="1" stop-color="#c76b8d" />
              </linearGradient>
            </defs>
            <circle cx="300" cy="64" r="44" fill="url(#c2SunMob)" />
            <circle cx="300" cy="64" r="60" fill="none" stroke="#1c1a17" stroke-opacity=".16" stroke-dasharray="1.5 8" stroke-width="1.3" />
            <path d="M26 92 q 10 -20 30 -14 q 7 -18 29 -11 q 15 -5 20 11 q 16 -1 18 14 z" fill="#f3e9d6" stroke="#1c1a17" stroke-width="1.8" stroke-linejoin="round" />
            <path d="M228 42 q 8 -13 22 -9 q 5 -12 18 -7 q 10 -2 13 8 q 10 0 12 8 z" fill="#f3e9d6" stroke="#1c1a17" stroke-width="1.8" stroke-linejoin="round" />
            <path d="M206 88 q 7 -7 14 0 M220 88 q 7 -7 14 0" fill="none" stroke="#1c1a17" stroke-width="1.8" stroke-linecap="round" />
            <circle cx="72" cy="36" r="1.8" fill="#1c1a17" />
            <path d="M0 140 C 55 128 100 152 150 140 S 250 124 300 138 S 360 150 390 140 L390 220 L0 220 Z" fill="#eee3cd" />
            <path d="M0 164 C 60 150 108 176 165 164 S 270 148 325 160 S 375 172 390 166 L390 220 L0 220 Z" fill="#f6ecda" />
            <path d="M0 190 C 65 176 118 200 180 190 S 290 174 345 186 S 380 194 390 190 L390 220 L0 220 Z" fill="#e7d2b4" />
            <path d="M52 192 q 22 -10 44 0" fill="none" stroke="#2f5b74" stroke-width="1.8" stroke-linecap="round" />
            <path d="M286 196 q 20 -9 40 0" fill="none" stroke="#2f5b74" stroke-width="1.8" stroke-linecap="round" />
            <g transform="translate(150, 56) scale(.66)" stroke="#1c1a17" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">
              <line x1="0" y1="92" x2="0" y2="-6" />
              <path d="M5 -2 L 62 96 L 5 96 Z" fill="#cf6540" />
              <path d="M-5 8 L -48 96 L -5 96 Z" fill="#f7efe0" />
              <path d="M-64 92 L 64 92 L 50 116 Q 0 136 -50 116 Z" fill="#f7efe0" />
            </g>
          </svg>
        </div>
      </div>
    </section>

    <section class="c2-wrap">
      <div class="c2-sechead">
        <h2>{{ T.recent }}</h2>
        <span class="c2-note">{{ T.recentNote }}</span>
        <a class="c2-all" :href="allLink">{{ T.all }}</a>
      </div>

      <div class="c2-cols">
        <div class="c2-main">
          <a v-if="lead" class="c2-post c2-post--lead" :href="hrefOf(lead)">
            <div class="c2-pmeta">
              <span>{{ idx.get(lead.route)?.name }} · {{ idx.get(lead.route)?.num }}</span>
              <span class="c2-date">{{ dateOf(lead) }}</span>
              <span class="c2-new">LATEST</span>
            </div>
            <h3>{{ lead.meta.title }}</h3>
            <p>{{ lead.meta.description }}</p>
          </a>

          <a v-for="p in rest" :key="p.route" class="c2-post" :href="hrefOf(p)">
            <div class="c2-pmeta">
              <span>{{ idx.get(p.route)?.name }} · {{ idx.get(p.route)?.num }}</span>
              <span class="c2-date">{{ dateOf(p) }}</span>
            </div>
            <h3>{{ p.meta.title }}</h3>
            <p>{{ p.meta.description }}</p>
          </a>
        </div>

        <aside class="c2-side">
          <div class="c2-side-block">
            <h4>{{ T.series }}</h4>
            <ul class="c2-series">
              <li v-for="s in seriesList" :key="s.key">
                <a :href="s.link">{{ s.name }}</a><span>{{ s.count }}</span>
              </li>
            </ul>
          </div>

          <div class="c2-side-block c2-about">
            <div class="c2-avatar">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16c2.5-6 8-8 13-6l3-3-1.5 4.5c1.6 1.2 1.8 3 1.5 4.5-4 2-11 2-16 0z" fill="#f8f4ec" /><circle cx="9" cy="13.2" r="1" fill="#1c1a17" /></svg>
            </div>
            <h4>{{ T.about }}</h4>
            <p>{{ T.aboutText }}</p>
          </div>

          <div class="c2-side-block c2-sub">
            <p>{{ T.rssText }}</p>
            <a :href="rssLink" target="_blank" rel="noopener">{{ T.rss }}</a>
          </div>
        </aside>
      </div>

      <footer class="c2-foot">
        <span>{{ T.foot }}</span>
      </footer>
    </section>
  </div>
</template>

<style>
.home-c2 {
  margin: 0;
  color: var(--vp-c-text-1);
}
.home-c2 .c2-wrap {
  width: min(1120px, calc(100% - 48px));
  margin: 0 auto;
}

/* hero */
.home-c2 .c2-hero {
  padding: 40px 0 0;
}
.home-c2 .c2-label {
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: var(--vp-c-brand-1);
}
.home-c2 .c2-h1 {
  font-family: var(--c2-serif);
  font-size: 78px;
  line-height: 1.2;
  font-weight: 700;
  letter-spacing: 0.015em;
  margin: 20px 0 0;
  border: 0;
  padding: 0;
  text-wrap: balance;
}
.home-c2 .c2-h1 span {
  display: block;
  color: #b3a48d;
  font-size: 50px;
  letter-spacing: 0.04em;
  margin-top: 4px;
}
.home-c2 .c2-lede {
  margin: 18px 0 0;
  font-size: 18px;
  line-height: 1.9;
  color: var(--vp-c-text-3);
  max-width: 36em;
}
.home-c2 .c2-art {
  margin-top: 10px;
}
.home-c2 .c2-art svg {
  display: block;
  width: 100%;
  height: auto;
  -webkit-mask-image: linear-gradient(to bottom, #000 84%, transparent 100%);
  mask-image: linear-gradient(to bottom, #000 84%, transparent 100%);
}
.home-c2 .c2-art--mob {
  display: none;
}

/* section head */
.home-c2 .c2-sechead {
  display: flex;
  align-items: baseline;
  gap: 16px;
  border-top: 1px solid var(--vp-c-text-1);
  padding-top: 14px;
  margin-top: 8px;
}
.home-c2 .c2-sechead h2 {
  font-family: var(--c2-serif);
  font-size: 30px;
  font-weight: 700;
  letter-spacing: 0.02em;
  margin: 0;
  padding: 0;
  border: 0;
}
.home-c2 .c2-note {
  font-size: 13.5px;
  color: var(--vp-c-text-3);
}
.home-c2 .c2-all {
  margin-left: auto;
  font-size: 13px;
  color: var(--vp-c-text-3);
  transition: color var(--motion-dur-fast) var(--motion-ease-out);
}
.home-c2 .c2-all:hover {
  color: var(--vp-c-brand-1);
}

/* columns */
.home-c2 .c2-cols {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 250px;
  gap: 54px;
  padding-bottom: 40px;
}

/* posts */
.home-c2 .c2-post {
  display: block;
  padding: 24px 0 22px;
  border-bottom: 1px solid var(--vp-c-divider);
  text-decoration: none;
  color: inherit;
  transition: border-color var(--motion-dur-fast) var(--motion-ease-out);
}
.home-c2 .c2-post:last-child {
  border-bottom: 0;
}
.home-c2 .c2-post:hover {
  border-bottom-color: var(--vp-c-brand-1);
}
.home-c2 .c2-pmeta {
  display: flex;
  gap: 12px;
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  letter-spacing: 0.12em;
  color: var(--vp-c-brand-1);
}
.home-c2 .c2-pmeta .c2-date {
  color: var(--vp-c-text-3);
}
.home-c2 .c2-new {
  border: 1px solid var(--vp-c-brand-1);
  border-radius: 999px;
  padding: 1px 7px;
  letter-spacing: 0.08em;
}
.home-c2 .c2-post h3 {
  font-family: var(--c2-serif);
  font-size: 27px;
  line-height: 1.45;
  font-weight: 700;
  letter-spacing: 0.005em;
  margin: 8px 0 0;
  padding: 0;
  text-wrap: balance;
  color: var(--vp-c-text-1);
  transition: color var(--motion-dur-fast) var(--motion-ease-out);
}
.home-c2 .c2-post p {
  margin: 8px 0 0;
  font-size: 14.5px;
  line-height: 1.75;
  color: var(--vp-c-text-3);
  max-width: 40em;
}
.home-c2 .c2-post:hover h3 {
  color: var(--vp-c-brand-1);
}
.home-c2 .c2-post--lead {
  background: #f3eee1;
  border: 1px solid #e5dcc8;
  border-radius: 16px;
  padding: 22px 24px 24px;
  margin: 10px 0 6px;
  transition: border-color var(--motion-dur-fast) var(--motion-ease-out);
}
.home-c2 .c2-post--lead:hover {
  border-color: var(--vp-c-brand-1);
}
.home-c2 .c2-post--lead h3 {
  font-size: 32px;
  line-height: 1.36;
}
.home-c2 .c2-post--lead p {
  font-size: 15.5px;
}

/* sidebar */
.home-c2 .c2-side {
  border-left: 1px solid var(--vp-c-divider);
  padding-left: 26px;
  padding-top: 24px;
}
.home-c2 .c2-side-block + .c2-side-block {
  margin-top: 34px;
}
.home-c2 .c2-side h4 {
  font-family: var(--c2-serif);
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 0.04em;
  margin: 0 0 12px;
}
.home-c2 .c2-side p {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.85;
  color: var(--vp-c-text-3);
}
.home-c2 .c2-series {
  list-style: none;
  padding: 0;
  margin: 0;
}
.home-c2 .c2-series li {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  padding: 7px 0;
  border-bottom: 1px dashed var(--vp-c-divider);
  font-size: 14px;
}
.home-c2 .c2-series li:last-child {
  border-bottom: 0;
}
.home-c2 .c2-series a {
  color: var(--vp-c-text-1);
  text-decoration: none;
  transition: color var(--motion-dur-fast) var(--motion-ease-out);
}
.home-c2 .c2-series a:hover {
  color: var(--vp-c-brand-1);
}
.home-c2 .c2-series li span {
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  color: var(--vp-c-text-3);
  letter-spacing: 0.06em;
}
.home-c2 .c2-avatar {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  margin-bottom: 10px;
  background: linear-gradient(135deg, #f1b07a, #d97a6c 60%, #b7698a);
  display: grid;
  place-items: center;
}
.home-c2 .c2-avatar svg {
  width: 30px;
  height: 30px;
}
.home-c2 .c2-sub {
  border: 1px solid var(--vp-c-divider);
  border-radius: 14px;
  padding: 14px 16px;
  background: var(--vp-c-bg-soft);
}
.home-c2 .c2-sub p {
  font-size: 12.5px;
  margin-bottom: 8px;
}
.home-c2 .c2-sub a {
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  letter-spacing: 0.08em;
  color: var(--vp-c-brand-1);
  text-decoration: none;
}

/* footer */
.home-c2 .c2-foot {
  display: flex;
  justify-content: space-between;
  border-top: 1px solid var(--vp-c-text-1);
  padding: 16px 0 40px;
  font-size: 12.5px;
  color: var(--vp-c-text-3);
}
.home-c2 .c2-fmono {
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  letter-spacing: 0.08em;
}

@media (max-width: 900px) {
  .home-c2 .c2-wrap {
    width: calc(100% - 32px);
  }
  .home-c2 .c2-hero {
    padding-top: 30px;
  }
  .home-c2 .c2-h1 {
    font-size: 42px;
    letter-spacing: 0.02em;
  }
  .home-c2 .c2-h1 span {
    font-size: 24px;
  }
  .home-c2 .c2-lede {
    font-size: 15.5px;
    margin-top: 18px;
  }
  .home-c2 .c2-art--desk {
    display: none;
  }
  .home-c2 .c2-art--mob {
    display: block;
    margin-top: 14px;
  }
  .home-c2 .c2-sechead h2 {
    font-size: 23px;
  }
  .home-c2 .c2-note {
    display: none;
  }
  .home-c2 .c2-cols {
    grid-template-columns: 1fr;
    gap: 6px;
  }
  .home-c2 .c2-post {
    padding: 18px 0 16px;
  }
  .home-c2 .c2-post--lead {
    padding: 14px 14px 16px;
  }
  .home-c2 .c2-post--lead h3 {
    font-size: 22px;
  }
  .home-c2 .c2-post h3 {
    font-size: 19px;
    line-height: 1.5;
  }
  .home-c2 .c2-post p {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    font-size: 13px;
    line-height: 1.65;
    margin-top: 6px;
  }
  .home-c2 .c2-post--lead p {
    font-size: 13.5px;
  }
  .home-c2 .c2-pmeta {
    flex-wrap: wrap;
    gap: 4px 10px;
  }
  .home-c2 .c2-side {
    border-left: 0;
    border-top: 1px solid var(--vp-c-divider);
    padding: 22px 0 0;
  }
  .home-c2 .c2-side-block + .c2-side-block {
    margin-top: 24px;
  }
  .home-c2 .c2-series {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .home-c2 .c2-series li {
    border: 1px solid var(--vp-c-divider);
    border-radius: 999px;
    padding: 4px 12px;
    font-size: 13px;
    gap: 6px;
  }
  .home-c2 .c2-series a {
    padding: 8px 0;
  }
  .home-c2 .c2-all {
    display: inline-block;
    padding: 8px 0;
  }
  .home-c2 .c2-sub a {
    display: inline-block;
    padding: 10px 0;
  }
  .home-c2 .c2-foot {
    flex-direction: column;
    gap: 5px;
    padding-bottom: 30px;
  }
}
</style>
