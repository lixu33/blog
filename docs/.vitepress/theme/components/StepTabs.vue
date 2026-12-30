<script setup lang="ts">
import { useTablist } from '../useTablist'

const props = defineProps<{ labels: string[] }>()
const { active, uid, tabs, select, onKeydown } = useTablist(() => props.labels.length)
</script>

<template>
  <div class="article-steptabs">
    <div class="article-steptabs__nav" role="tablist" @keydown="onKeydown">
      <button
        v-for="(label, i) in labels"
        :key="i"
        :ref="(el) => { if (el) tabs[i] = el as HTMLButtonElement }"
        :id="`${uid}-tab-${i}`"
        type="button"
        role="tab"
        class="article-steptabs__tab"
        :class="{ 'is-active': active === i }"
        :aria-selected="active === i"
        :aria-controls="`${uid}-panel-${i}`"
        :tabindex="active === i ? 0 : -1"
        @click="select(i)"
      >
        <span class="article-steptabs__num">{{ i + 1 }}</span>
        <span>{{ label }}</span>
      </button>
    </div>
    <div class="article-steptabs__body">
      <div
        v-for="(label, i) in labels"
        v-show="active === i"
        :key="i"
        :id="`${uid}-panel-${i}`"
        class="article-steptabs__pane"
        :class="{ 'motion-pane-in': active === i }"
        role="tabpanel"
        :aria-labelledby="`${uid}-tab-${i}`"
      >
        <slot :name="`step${i}`" />
      </div>
    </div>
  </div>
</template>

<style>
.article-steptabs {
  margin: 26px 0 30px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  overflow: hidden;
  background: var(--vp-c-bg-soft);
}

.article-steptabs__nav {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--vp-c-divider);
}

.article-steptabs__tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px 4px 4px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: var(--vp-c-text-2);
  font-size: 13px;
  line-height: 1.5;
  cursor: pointer;
  transition: background-color var(--motion-dur-fast) var(--motion-ease-out), color var(--motion-dur-fast) var(--motion-ease-out),
    border-color var(--motion-dur-fast) var(--motion-ease-out), transform var(--motion-dur-fast) var(--motion-ease-out);
}

.article-steptabs__tab:active {
  transform: scale(0.98);
}

.article-steptabs__tab:hover {
  color: var(--vp-c-text-1);
  background: var(--vp-c-default-soft);
}

.article-steptabs__tab.is-active {
  color: var(--vp-c-brand-2);
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}

.article-steptabs__num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 999px;
  background: var(--vp-c-bg);
  font-family: var(--vp-font-family-mono);
  font-size: 11px;
  font-weight: 600;
}

.article-steptabs__tab.is-active .article-steptabs__num {
  background: var(--vp-c-brand-1);
  color: #fff;
}

.article-steptabs__pane {
  padding: 4px 18px 8px;
}

.article-steptabs__pane > :first-child {
  margin-top: 10px;
}

.article-steptabs__pane > :last-child {
  margin-bottom: 10px;
}

.article-steptabs__pane p {
  line-height: 1.8;
}

@media (max-width: 640px) {
  /* 四种跑法这种并列选项：手机直接 2 列铺开，全部可见，不用横滑 */
  .article-steptabs__nav {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }

  .article-steptabs__tab {
    width: 100%;
    justify-content: flex-start;
    white-space: nowrap;
    min-height: 36px;
  }

  .article-steptabs__tab > span:last-child {
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
</style>
