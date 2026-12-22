<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData, useRoute } from 'vitepress'

const { frontmatter } = useData()
const route = useRoute()

// 只有带 date 的文章页才显示（分类目录、时间线没有 date）
const isArticle = computed(() => Boolean(frontmatter.value?.date))

const progress = ref(0)
const current = ref(1)
const total = ref(0)

let ticking = false

function refresh() {
  ticking = false
  const doc = document.documentElement
  const max = doc.scrollHeight - window.innerHeight
  progress.value = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0

  const headings = document.querySelectorAll<HTMLElement>('.vp-doc h2:not(.year-title):not(.h2-tail)')
  total.value = headings.length
  let passed = 0
  headings.forEach((h) => {
    if (h.getBoundingClientRect().top <= 140) passed += 1
  })
  current.value = Math.min(Math.max(1, passed), Math.max(1, headings.length))
}

function schedule() {
  if (ticking) return
  ticking = true
  requestAnimationFrame(refresh)
}

const pad = (n: number) => String(n).padStart(2, '0')

onMounted(() => {
  refresh()
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('resize', schedule)
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', schedule)
  window.removeEventListener('resize', schedule)
})

watch(
  () => route.path,
  () => nextTick(refresh)
)
</script>

<template>
  <template v-if="isArticle">
    <div class="article-progress" aria-hidden="true">
      <div class="article-progress__bar" :style="{ transform: `scaleX(${progress})` }"></div>
    </div>
    <div v-if="total > 0" class="article-progress__count" aria-hidden="true">
      <span class="article-progress__cur">{{ pad(current) }}</span> / {{ pad(total) }}
    </div>
  </template>
</template>
