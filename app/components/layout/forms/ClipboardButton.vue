<template>
  <button
    v-tippy="{
      hideOnClick: false,
      content: copied ? (copiedText ?? 'Copied!') : (copyText ?? 'Copy to clipboard'),
    }"
    type="button"
    :aria-label="copied ? (copiedText ?? 'Copied!') : (copyText ?? 'Copy to clipboard')"
    :class="[copied ? 'scale-125 rotate-12 skew-y-6' : 'text-gray-500 hover:text-gray-700']"
    @click="copy()">
    <Icon name="mingcute:copy-line" class="size-full" />
  </button>
</template>

<script setup lang="ts">
import { useClipboard } from '@vueuse/core'

type Props = {
  source: string
  copyText?: string
  copiedText?: string
}

const props = defineProps<Props>()
const { source } = toRefs(props)
const { copied, copy } = useClipboard({ source })
</script>
