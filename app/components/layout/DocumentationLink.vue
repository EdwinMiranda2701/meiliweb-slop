<template>
  <a
    v-tippy="'Jump to Meilisearch documentation'"
    target="meilidocs"
    :href
    :aria-label="'Jump to Meilisearch documentation'"
    class="text-gray-600 hover:text-gray-700">
    <slot :icon="icon">
      <Icon :name="icon" />
    </slot>
  </a>
</template>

<script setup lang="ts">
type Props = {
  href: string
}
defineProps<Props>()
const icon = 'material-symbols:help'
</script>
