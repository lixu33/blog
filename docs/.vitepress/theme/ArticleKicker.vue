<script setup lang="ts">
import { computed } from 'vue'
import { useData } from 'vitepress'
import { useBlogArticles, sortedPosts, seriesIndex, postDate } from './series'

const { page, frontmatter, localeIndex } = useData()
const docs = useBlogArticles()
const isEN = computed(() => localeIndex.value === 'en')

const posts = computed(() => sortedPosts(docs.value))

const entry = computed(() => {
  const rel = (page.value.relativePath || '').replace(/\.md$/, '')
  const key = '/' + rel
  const map = seriesIndex(posts.value, isEN.value)
  const direct = map.get(key)
  if (direct) return direct
  const p = posts.value.find((it) => it.route.replace(/\.html$/, '') === key)
  return p ? map.get(p.route) : undefined
})

const date = computed(() => postDate(frontmatter.value.date))
</script>

<template>
  <div v-if="entry" class="article-kicker">
    <span>{{ entry.name }} · {{ entry.num }}</span>
    <i class="dot" aria-hidden="true"></i>
    <span class="date">{{ date }}</span>
  </div>
</template>

<style>
.article-kicker {
  display: flex;
  align-items: center;
  gap: 10px;
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  letter-spacing: 0.16em;
  line-height: 1.4;
  color: var(--vp-c-brand-1);
  margin-bottom: 4px;
}
.article-kicker .dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
}
.article-kicker .date {
  color: var(--vp-c-text-3);
  letter-spacing: 0.08em;
}
</style>
