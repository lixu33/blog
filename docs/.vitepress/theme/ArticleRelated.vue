<script setup lang="ts">
import { computed } from 'vue'
import { useData, withBase } from 'vitepress'
import { useBlogArticles, sortedPosts, seriesForPath, seriesIndex, postDate } from './series'

const { frontmatter, page, localeIndex } = useData()
const docs = useBlogArticles()
const isEN = computed(() => localeIndex.value === 'en')
const isArticle = computed(() => !!frontmatter.value.date)

const posts = computed(() => sortedPosts(docs.value))
const idx = computed(() => seriesIndex(posts.value, isEN.value))

const currentKey = computed(() => (page.value.relativePath || '').replace(/\.md$/, ''))
const current = computed(() =>
  posts.value.find((p) => {
    const r = p.route.replace(/\.html$/, '')
    return r === '/' + currentKey.value || r === currentKey.value
  })
)
const series = computed(() => seriesForPath(current.value?.route || currentKey.value))

const related = computed(() => {
  const cur = current.value
  if (!cur) return []
  const same = posts.value.filter(
    (p) => p.route !== cur.route && seriesForPath(p.route)?.key === series.value?.key
  )
  const rest = posts.value.filter(
    (p) => p.route !== cur.route && seriesForPath(p.route)?.key !== series.value?.key
  )
  return [...same, ...rest].slice(0, 3)
})

const seriesLink = computed(() => withBase(`${isEN.value ? '/en' : ''}/${series.value?.key || ''}/`))
const seriesLabel = computed(() => (isEN.value ? series.value?.en : series.value?.zh) || '')
const dateOf = (p: { meta: Record<string, any> }) => postDate(p.meta.date)
</script>

<template>
  <section v-if="isArticle && related.length" class="article-related">
    <div class="ar-head">
      <h3>{{ isEN ? 'Related reading' : '相关阅读' }}</h3>
      <a v-if="series" class="ar-series" :href="seriesLink">{{ seriesLabel }} →</a>
    </div>
    <a v-for="p in related" :key="p.route" class="ar-row" :href="withBase(p.route)">
      <b>{{ p.meta.title }}</b>
      <small>{{ idx.get(p.route)?.name }} · {{ idx.get(p.route)?.num }} · {{ dateOf(p) }}</small>
    </a>
  </section>
</template>

<style>
.article-related {
  border-top: 1px solid var(--vp-c-text-1);
  margin-top: 40px;
  padding-top: 14px;
}
.article-related .ar-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 4px;
}
.article-related h3 {
  font-family: var(--c2-serif);
  font-size: 21px;
  font-weight: 700;
  margin: 0;
  color: var(--vp-c-text-1);
}
.article-related .ar-series {
  font-family: var(--vp-font-family-mono);
  font-size: 10.5px;
  letter-spacing: 0.1em;
  color: var(--vp-c-text-3);
  text-decoration: none;
  transition: color var(--motion-dur-fast) var(--motion-ease-out);
}
.article-related .ar-series:hover {
  color: var(--vp-c-brand-1);
}
.article-related .ar-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 18px;
  padding: 13px 0;
  border-bottom: 1px solid var(--vp-c-divider);
  text-decoration: none;
}
.article-related .ar-row b {
  font-family: var(--c2-serif);
  font-size: 18.5px;
  font-weight: 700;
  line-height: 1.45;
  color: var(--vp-c-text-1);
  transition: color var(--motion-dur-fast) var(--motion-ease-out);
}
.article-related .ar-row small {
  flex: none;
  font-family: var(--vp-font-family-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
  color: var(--vp-c-text-3);
}
.article-related .ar-row:hover b {
  color: var(--vp-c-brand-1);
}

@media (max-width: 640px) {
  .article-related .ar-row {
    flex-direction: column;
    gap: 2px;
  }
  .article-related .ar-row b {
    font-size: 17px;
  }
  .article-related .ar-series {
    padding: 8px 0;
  }
}
</style>
