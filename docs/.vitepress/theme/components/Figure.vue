<script setup lang="ts">
import { computed } from 'vue'
import { withBase } from 'vitepress'

const props = withDefaults(
  defineProps<{
    src: string
    alt?: string
    caption?: string
    wide?: boolean
  }>(),
  { alt: '', caption: '', wide: false }
)

const url = computed(() => withBase(props.src))
</script>

<template>
  <figure class="md-figure article-figure" :class="{ 'article-figure--wide': wide }">
    <img :src="url" :alt="alt" loading="lazy" decoding="async" />
    <figcaption v-if="caption">{{ caption }}</figcaption>
  </figure>
</template>
