<script setup lang="ts">
import { computed } from 'vue'
import { useData } from 'vitepress'

const props = defineProps<{ title?: string }>()
const { localeIndex } = useData()
const heading = computed(
  () => props.title?.trim() || (localeIndex.value === 'en' ? 'Quick take' : '一分钟速览')
)
</script>

<template>
  <aside class="article-quicktake">
    <div class="article-quicktake__title">{{ heading }}</div>
    <div class="article-quicktake__body">
      <slot />
    </div>
  </aside>
</template>

<style>
.article-quicktake {
  margin: 24px 0 30px;
  padding: 16px 22px 14px;
  border-left: 3px solid var(--vp-c-brand-1);
  border-radius: 0 12px 12px 0;
  background: var(--vp-c-brand-soft);
}

.article-quicktake__title {
  margin-bottom: 6px;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--vp-c-brand-1);
}

.article-quicktake__body ul,
.article-quicktake__body ol {
  margin: 6px 0;
  padding-left: 1.25em;
}

.article-quicktake__body li {
  margin: 4px 0;
  line-height: 1.75;
}

.article-quicktake__body p {
  margin: 6px 0;
  line-height: 1.75;
}

.article-quicktake__body > :first-child {
  margin-top: 0;
}

.article-quicktake__body > :last-child {
  margin-bottom: 0;
}
</style>
