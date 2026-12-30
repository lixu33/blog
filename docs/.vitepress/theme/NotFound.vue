<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { useData, useRoute, withBase } from 'vitepress'

const { localeIndex } = useData()
const route = useRoute()

// VitePress 只生成一个 404.html；构建期 relativePath 固定是 404.md（root locale），
// 英文站的 404 在客户端按 URL 前缀判断（localeIndex 也可能已经解析成 en）。
const isEN = computed(() => {
  if (localeIndex.value === 'en') return true
  const path = route.path || (typeof window !== 'undefined' ? window.location.pathname : '')
  return path === '/en' || path.startsWith('/en/')
})

const T = computed(() =>
  isEN.value
    ? {
        label: '404 · PAGE NOT FOUND',
        title: 'This page has swum away.',
        lede: "There's no article at this address — the link may be old, or I just haven't written it yet. Head back home and see what's new.",
        home: 'Back home',
        timeline: 'Browse the timeline'
      }
    : {
        label: '404 · 页面未找到',
        title: '这页大概是游走了。',
        lede: '这个地址没有对应的文章——可能链接旧了，也可能我还没写到这儿。回首页，看看最近写了什么。',
        home: '回首页',
        timeline: '翻翻时间线'
      }
)

const homeLink = computed(() => withBase(isEN.value ? '/en/' : '/'))
const timelineLink = computed(() => withBase(isEN.value ? '/en/timeline' : '/timeline'))

// 404 的 html lang 由 VitePress 按 locale 写；URL 在 /en 下但 locale 还没解析过来时兜底。
watchEffect(() => {
  if (typeof document === 'undefined') return
  if (isEN.value && document.documentElement.lang !== 'en') {
    document.documentElement.lang = 'en'
  }
})
</script>

<template>
  <section class="nf" aria-labelledby="nf-title">
    <div class="nf-inner">
      <div class="nf-copy">
        <p class="nf-label">{{ T.label }}</p>
        <h1 id="nf-title" class="nf-title">{{ T.title }}</h1>
        <p class="nf-lede">{{ T.lede }}</p>
        <div class="nf-actions">
          <a class="nf-home" :href="homeLink">
            <span>{{ T.home }}</span>
            <span class="nf-arrow" aria-hidden="true">→</span>
          </a>
          <a class="nf-timeline" :href="timelineLink">{{ T.timeline }}</a>
        </div>
      </div>
      <div class="nf-code" aria-hidden="true">404</div>
    </div>
  </section>
</template>

<style scoped>
.nf {
  display: flex;
  align-items: center;
  min-height: calc(100vh - var(--vp-nav-height));
}

.nf-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 48px;
  width: min(1120px, calc(100% - 48px));
  margin: 0 auto;
  padding: 48px 0;
}

.nf-copy {
  max-width: 620px;
}

.nf-label {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  font-family: var(--vp-font-family-mono);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: var(--vp-c-brand-1);
}

.nf-label::before {
  content: '';
  width: 20px;
  height: 1px;
  background: var(--vp-c-brand-1);
}

.nf-title {
  margin: 20px 0 0;
  font-family: var(--c2-serif);
  font-size: 44px;
  font-weight: 700;
  line-height: 1.32;
  letter-spacing: 0;
  color: var(--vp-c-text-1);
  word-break: keep-all;
}

.nf-lede {
  margin: 18px 0 0;
  max-width: 34em;
  font-size: 17px;
  line-height: 1.85;
  color: var(--vp-c-text-3);
  text-wrap: pretty;
}

.nf-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 24px;
  margin-top: 32px;
}

.nf-home {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 20px;
  border: 1px solid var(--vp-c-brand-1);
  border-radius: 999px;
  font-size: 14px;
  font-weight: 500;
  line-height: 1.4;
  color: var(--vp-c-brand-1);
  text-decoration: none;
  transition:
    color var(--motion-dur-fast) var(--motion-ease-out),
    background-color var(--motion-dur-fast) var(--motion-ease-out),
    border-color var(--motion-dur-fast) var(--motion-ease-out),
    transform var(--motion-dur-fast) var(--motion-ease-out);
}

.nf-home:hover {
  color: var(--vp-c-brand-2);
  border-color: var(--vp-c-brand-2);
  background: var(--vp-c-brand-soft);
}

.nf-home:active {
  transform: scale(0.98);
}

.nf-home:focus-visible,
.nf-timeline:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

.nf-arrow {
  transition: transform var(--motion-dur-fast) var(--motion-ease-out);
}

.nf-home:hover .nf-arrow {
  transform: translateX(2px);
}

.nf-timeline {
  font-size: 14px;
  line-height: 1.4;
  color: var(--vp-c-text-3);
  text-decoration: underline;
  text-decoration-color: var(--vp-c-divider);
  text-underline-offset: 4px;
  transition:
    color var(--motion-dur-fast) var(--motion-ease-out),
    text-decoration-color var(--motion-dur-fast) var(--motion-ease-out),
    transform var(--motion-dur-fast) var(--motion-ease-out);
}

.nf-timeline:hover {
  color: var(--vp-c-brand-1);
  text-decoration-color: currentColor;
}

.nf-timeline:active {
  transform: scale(0.98);
}

.nf-code {
  flex: none;
  font-family: var(--c2-serif);
  font-size: 240px;
  font-weight: 700;
  line-height: 0.9;
  letter-spacing: -0.02em;
  color: var(--vp-c-divider);
  user-select: none;
}

@media (min-width: 768px) {
  .nf-title {
    text-wrap: balance;
  }
}

@media (max-width: 900px) {
  .nf-code {
    display: none;
  }
}

@media (max-width: 640px) {
  .nf {
    min-height: 0;
    align-items: flex-start;
  }

  .nf-inner {
    width: calc(100% - 32px);
    padding: 56px 0 96px;
  }

  .nf-title {
    font-size: 28px;
    line-height: 1.34;
  }

  .nf-lede {
    font-size: 16px;
  }

  .nf-actions {
    margin-top: 28px;
  }
}
</style>
