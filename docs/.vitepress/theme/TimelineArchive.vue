<script setup lang="ts">
import { computed } from 'vue'
import { withBase, useData } from 'vitepress'
import type { Theme } from '@sugarat/theme'

// 使用 VitePress 的 useData 获取主题配置
const { theme, localeIndex, site } = useData<Theme.Config>()

interface Article {
  route: string
  meta: { title: string; date?: string; tags?: string[] }
}

// 界面文案随语言切换
const isEN = computed(() => String(localeIndex.value).startsWith('en'))
const L = computed(() =>
  isEN.value
    ? {
        empty: 'No posts yet',
        count: (n: number) => `${n} posts`,
        total: (n: number) => `${n} posts in total`
      }
    : {
        empty: '暂无文章',
        count: (n: number) => `${n} 篇`,
        total: (n: number) => `共 ${n} 篇文章`
      }
)
const dateLocale = computed(() => (isEN.value ? 'en-US' : 'zh-CN'))

// 获取全部文章数据 - 按语言取值：中文站列中文文章，英文站没有英文文章即为空
const allArticles = computed<Article[]>(() => {
  const blog = theme.value?.blog
  const localeKeys = Object.keys(site.value.locales || [])

  // 如果没有多语言配置，直接返回 pagesData
  if (localeKeys.length === 0) {
    return (blog?.pagesData as Article[]) || []
  }

  // 有多语言配置时，返回当前语言的 pagesData
  return (blog?.locales?.[localeIndex.value]?.pagesData as Article[]) || []
})

// 全部文章（排除各目录 index 页和时间线自身），按日期降序
const articles = computed(() => {
  return allArticles.value
    .filter(article => {
      const route = article.route
      // 排除 index 页（/xxx/index 或根 index）
      if (route.endsWith('/index') || route === '/') return false
      // 排除时间线页自身（/timeline、/en/timeline），否则会把自己也列成一篇
      return !/(^|\/)timeline$/.test(route)
    })
    .sort((a, b) => {
      const dateA = a.meta.date ? new Date(a.meta.date).getTime() : 0
      const dateB = b.meta.date ? new Date(b.meta.date).getTime() : 0
      return dateB - dateA
    })
})

// 按年份分组
const groupedByYear = computed(() => {
  const map = new Map<string, typeof articles.value>()
  for (const article of articles.value) {
    if (!article.meta.date) continue
    const year = new Date(article.meta.date).getFullYear()
    if (!map.has(String(year))) map.set(String(year), [])
    map.get(String(year))!.push(article)
  }
  // 年份降序
  return Array.from(map.entries()).sort((a, b) => Number(b[0]) - Number(a[0]))
})

function formatDate(date: string): string {
  if (!date) return ''
  return new Date(date).toLocaleDateString(dateLocale.value, {
    month: '2-digit',
    day: '2-digit'
  })
}

function formatFullDate(date: string): string {
  if (!date) return ''
  return new Date(date).toLocaleDateString(dateLocale.value, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  })
}
</script>

<template>
  <div class="timeline-archive">
    <div v-if="articles.length === 0" class="empty">
      {{ L.empty }}
    </div>

    <div v-for="[year, list] in groupedByYear" :key="year" class="timeline-year">
      <h2 class="year-title">
        {{ year }}
        <span class="year-count">{{ L.count(list.length) }}</span>
      </h2>
      <ul class="timeline-list">
        <li v-for="article in list" :key="article.route" class="timeline-item">
          <span class="timeline-date">{{ formatDate(article.meta.date) }}</span>
          <a :href="withBase(article.route)" class="timeline-link">
            {{ article.meta.title }}
          </a>
          <span v-if="article.meta.tags?.length" class="timeline-tags">
            <span v-for="tag in article.meta.tags" :key="tag" class="timeline-tag">
              {{ tag }}
            </span>
          </span>
        </li>
      </ul>
    </div>

    <p v-if="articles.length" class="timeline-total">{{ L.total(articles.length) }}</p>
  </div>
</template>

<style scoped>
.timeline-archive {
  margin-top: 1rem;
}

.empty {
  text-align: center;
  padding: 2rem;
  color: var(--vp-c-text-2);
}

.timeline-year {
  margin-bottom: 2.5rem;
}

.year-title {
  display: flex;
  align-items: baseline;
  gap: 0.6rem;
  font-size: 1.35rem;
  font-weight: 700;
  margin-bottom: 1.25rem;
  color: var(--vp-c-text-1);
}

.year-count {
  font-size: 0.8rem;
  font-weight: 500;
  color: var(--vp-c-text-2);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  padding: 0.05rem 0.55rem;
  border-radius: 999px;
}

.timeline-list {
  list-style: none;
  padding: 0;
  margin: 0;
  margin-left: 0.35rem;
  padding-left: 1.6rem;
  border-left: 2px solid var(--vp-c-divider);
  position: relative;
}

/* 渐变时间轴 */
.timeline-list::before {
  content: '';
  position: absolute;
  left: -2px;
  top: 0;
  bottom: 0;
  width: 2px;
  background: linear-gradient(
    180deg,
    var(--vp-c-brand-1) 0%,
    var(--vp-c-divider) 30%,
    var(--vp-c-divider) 100%
  );
  opacity: 0.6;
}

.timeline-item {
  position: relative;
  margin-bottom: 0.9rem;
  padding: 0.35rem 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.15rem 0;
}

/* 标题占据中间弹性空间，标签推到右侧，整行铺满 */
.timeline-link {
  flex: 1;
  min-width: 12rem;
}

.timeline-tags {
  margin-left: 1rem;
  margin-right: 0.25rem;
  display: inline-flex;
  gap: 0.35rem;
  justify-content: flex-end;
}

/* 时间轴圆点 - 品牌色 + 发光 */
.timeline-item::before {
  content: '';
  position: absolute;
  left: -2.05rem;
  top: 0.72rem;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--vp-c-brand-1);
  box-shadow: 0 0 0 3px var(--vp-c-bg), 0 0 8px var(--vp-c-brand-soft);
  transition: transform var(--motion-dur-fast) var(--motion-ease-out), box-shadow var(--motion-dur-fast) var(--motion-ease-out);
}

.timeline-item:hover::before {
  transform: scale(1.25);
  box-shadow: 0 0 0 3px var(--vp-c-bg), 0 0 12px var(--vp-c-brand-1);
}

.timeline-date {
  font-size: 0.82rem;
  color: var(--vp-c-text-2);
  margin-right: 0.9rem;
  font-variant-numeric: tabular-nums;
  min-width: 3rem;
  letter-spacing: 0.02em;
}

.timeline-link {
  font-size: 1rem;
  font-weight: 500;
  color: var(--vp-c-text-1);
  text-decoration: none;
  transition: color var(--motion-dur-fast) var(--motion-ease-out), transform var(--motion-dur-fast) var(--motion-ease-out);
  line-height: 1.6;
}

.timeline-link:hover {
  color: var(--vp-c-brand-1);
}



.timeline-tag {
  display: inline-block;
  font-size: 0.7rem;
  padding: 0.08rem 0.5rem;
  border-radius: 0.25rem;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  border: 1px solid var(--vp-c-divider);
  transition: color var(--motion-dur-fast) var(--motion-ease-out), border-color var(--motion-dur-fast) var(--motion-ease-out);
}

.timeline-tag:hover {
  color: var(--vp-c-brand-1);
  border-color: var(--vp-c-brand-1);
}

.timeline-total {
  margin-top: 2rem;
  color: var(--vp-c-text-2);
  font-size: 0.9rem;
  text-align: center;
}

/* 移动端：宽度放不下「日期 + 标题 + 标签」一行，flex 换行后三者起点对不上
   （日期在 .timeline-list 内边距处、标签换行后又从行首开始）。
   改为纵向堆叠并左对齐，标签允许换行。 */
@media (max-width: 640px) {
  .timeline-item {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.15rem;
    margin-bottom: 1.1rem;
  }
  .timeline-date {
    min-width: 0;
    margin-right: 0;
  }
  .timeline-link {
    min-width: 0;
    width: 100%;
  }
  .timeline-tags {
    margin-left: 0;
    margin-right: 0;
    margin-top: 0.15rem;
    justify-content: flex-start;
    flex-wrap: wrap;
  }
}
</style>
