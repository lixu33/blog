<script setup lang="ts">
defineProps<{ left?: string; right?: string }>()
</script>

<template>
  <div class="article-compare">
    <div class="article-compare__col">
      <div v-if="left" class="article-compare__title">{{ left }}</div>
      <div class="article-compare__body">
        <slot name="left" />
      </div>
    </div>
    <div class="article-compare__col">
      <div v-if="right" class="article-compare__title">{{ right }}</div>
      <div class="article-compare__body">
        <slot name="right" />
      </div>
    </div>
  </div>
</template>

<style>
.article-compare {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  margin: 26px 0 30px;
}

.article-compare__col {
  min-width: 0;
  padding: 12px 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
}

.article-compare__title {
  margin-bottom: 6px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--vp-c-divider);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: var(--vp-c-brand-1);
}

.article-compare__body > :first-child {
  margin-top: 0;
}

.article-compare__body > :last-child {
  margin-bottom: 0;
}

.article-compare__body ul,
.article-compare__body ol {
  margin: 8px 0;
  padding-left: 1.2em;
}

.article-compare__body li {
  margin: 4px 0;
  line-height: 1.7;
}

.article-compare__body p {
  margin: 8px 0;
  line-height: 1.7;
}

@media (max-width: 640px) {
  .article-compare {
    grid-template-columns: 1fr;
  }
}
</style>
