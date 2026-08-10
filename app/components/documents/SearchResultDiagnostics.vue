<template>
  <div v-if="score !== undefined || details" class="flex flex-wrap items-center gap-2 text-xs">
    <Badge v-if="score !== undefined" theme="neutral">Score {{ formatScore(score) }}</Badge>
    <details v-if="details" class="max-w-full">
      <summary class="text-primary-700 cursor-pointer font-medium">Ranking details</summary>
      <pre class="mt-2 max-h-80 max-w-full overflow-auto rounded-lg bg-gray-50 p-3 text-xs text-gray-700">{{
        structuredDetails
      }}</pre>
    </details>
  </div>
</template>

<script setup lang="ts">
import { stringify } from 'yaml'
import Badge from '~/components/layout/Badge.vue'

const props = defineProps<{ score?: number; details?: Record<string, unknown> }>()
const formatScore = (score: number) => new Intl.NumberFormat('en', { maximumFractionDigits: 4 }).format(score)
const structuredDetails = computed(() => stringify(props.details))
</script>
