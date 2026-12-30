<script setup lang="ts">
import { computed } from 'vue'
import { useData } from 'vitepress'
import { useTablist } from '../useTablist'

const props = defineProps<{ labels: string[]; hint?: string }>()
const { localeIndex } = useData()
const { active, uid, tabs, select, onKeydown } = useTablist(() => props.labels.length)
const tip = computed(
  () => props.hint?.trim() || (localeIndex.value === 'en' ? 'Click a layer to see what it does' : '点任意一层，看它负责什么')
)
</script>

<template>
  <div class="article-layerstack">
    <div class="article-layerstack__hint">{{ tip }}</div>
    <div class="article-layerstack__body">
      <div class="article-layerstack__stack" role="tablist" @keydown="onKeydown">
        <button
          v-for="(label, i) in labels"
          :key="i"
          :ref="(el) => { if (el) tabs[i] = el as HTMLButtonElement }"
          :id="`${uid}-tab-${i}`"
          type="button"
          role="tab"
          class="article-layerstack__layer"
          :class="{ 'is-active': active === i }"
          :aria-selected="active === i"
          :aria-controls="`${uid}-panel-${i}`"
          :tabindex="active === i ? 0 : -1"
          @click="select(i)"
        >
          <span class="article-layerstack__idx">{{ String(i + 1).padStart(2, '0') }}</span>
          <span>{{ label }}</span>
        </button>
      </div>
      <div class="article-layerstack__detail">
        <div
          v-for="(label, i) in labels"
          v-show="active === i"
          :key="i"
          :id="`${uid}-panel-${i}`"
          class="article-layerstack__pane"
          :class="{ 'motion-pane-in': active === i }"
          role="tabpanel"
          :aria-labelledby="`${uid}-tab-${i}`"
        >
          <slot :name="`layer${i}`" />
        </div>
      </div>
    </div>
  </div>
</template>

<style>
.article-layerstack {
  margin: 26px 0 30px;
}

.article-layerstack__hint {
  margin-bottom: 8px;
  font-size: 12.5px;
  color: var(--vp-c-text-3);
}

.article-layerstack__body {
  display: flex;
  gap: 14px;
  align-items: flex-start;
}

.article-layerstack__stack {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 0 0 190px;
}

.article-layerstack__layer {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  font-size: 14px;
  text-align: left;
  cursor: pointer;
  transition: border-color var(--motion-dur-fast) var(--motion-ease-out), background-color var(--motion-dur-fast) var(--motion-ease-out),
    color var(--motion-dur-fast) var(--motion-ease-out), transform var(--motion-dur-fast) var(--motion-ease-out);
}

.article-layerstack__layer:active {
  transform: scale(0.98);
}

.article-layerstack__layer:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-text-1);
}

.article-layerstack__layer.is-active {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-2);
  font-weight: 600;
}

.article-layerstack__idx {
  font-family: var(--vp-font-family-mono);
  font-size: 11px;
  letter-spacing: 0.06em;
  opacity: 0.75;
}

.article-layerstack__detail {
  flex: 1 1 auto;
  min-width: 0;
  padding: 14px 18px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg);
}

.article-layerstack__pane > :first-child {
  margin-top: 0;
}

.article-layerstack__pane > :last-child {
  margin-bottom: 0;
}

.article-layerstack__pane p {
  line-height: 1.8;
}

@media (max-width: 640px) {
  .article-layerstack__body {
    flex-direction: column;
  }

  .article-layerstack__stack {
    flex: 1 1 auto;
    flex-direction: row;
    flex-wrap: wrap;
    width: 100%;
  }

  .article-layerstack__layer {
    flex: 1 1 calc(50% - 8px);
    padding: 8px 10px;
    font-size: 13px;
  }

  .article-layerstack__detail {
    width: 100%;
  }
}
</style>
