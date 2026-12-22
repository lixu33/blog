<script setup lang="ts">
defineProps<{ labels: string[] }>()
</script>

<template>
  <div class="article-steps">
    <div
      v-for="(label, i) in labels"
      :key="i"
      class="article-steps__item"
    >
      <span class="article-steps__num">{{ i + 1 }}</span>
      <div class="article-steps__content">
        <div class="article-steps__title">{{ label }}</div>
        <div class="article-steps__body">
          <slot :name="`step${i}`" />
        </div>
      </div>
    </div>
  </div>
</template>

<style>
.article-steps {
  margin: 22px 0 30px;
}

.article-steps__item {
  position: relative;
  display: flex;
  gap: 14px;
  padding-bottom: 20px;
}

.article-steps__item:last-child {
  padding-bottom: 0;
}

.article-steps__item:not(:last-child)::before {
  content: '';
  position: absolute;
  left: 13px;
  top: 34px;
  bottom: 2px;
  width: 2px;
  background: var(--vp-c-divider);
}

.article-steps__num {
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-family: var(--vp-font-family-mono);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1;
}

.article-steps__content {
  flex: 1;
  min-width: 0;
}

.article-steps__title {
  margin: 2px 0 4px;
  font-size: 16px;
  font-weight: 600;
  line-height: 24px;
  color: var(--vp-c-text-1);
}

.article-steps .article-steps__body p {
  margin: 0;
  font-size: 15.5px;
  line-height: 1.75;
  color: var(--vp-c-text-2);
}

.article-steps__body > :first-child {
  margin-top: 0;
}

.article-steps__body > :last-child {
  margin-bottom: 0;
}
</style>
