<template>
  <nav class="-mt-2 mb-4 border-b border-gray-200" aria-label="Page tabs">
    <ul class="flex gap-6">
      <li v-for="item in items" :key="item.to">
        <RouterLink
          :to="item.to"
          :class="[
            isCurrent(item)
              ? 'border-primary-600 text-primary-700'
              : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700',
            'inline-flex items-center gap-2 border-b-2 px-1 pb-3 text-sm font-medium',
          ]"
          :aria-current="isCurrent(item) ? 'page' : undefined">
          <Icon v-if="item.icon" :name="item.icon" class="size-4" />
          {{ item.label }}
          <Badge v-if="undefined !== item.badge" theme="neutral" class="text-xs">
            {{ item.badge }}
          </Badge>
        </RouterLink>
      </li>
    </ul>
  </nav>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'
import Badge from '~/components/layout/Badge.vue'

export type PageTab = {
  label: string
  to: string
  icon?: string
  badge?: string | number
  match?: string
}

type Props = {
  items: PageTab[]
}

const props = defineProps<Props>()
const route = useRoute()
const isCurrent = (item: PageTab) => (item.match ? route.path.startsWith(item.match) : route.path === item.to)
</script>
