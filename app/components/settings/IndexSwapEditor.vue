<template>
  <form class="space-y-4" @submit.prevent="swapIndex()">
    <p class="text-xs text-gray-600 italic">
      Exchange this index's documents, settings, and primary key with another index. Both indexes keep their current
      names, and the swap runs immediately.
    </p>

    <div class="flex justify-end">
      <Button type="submit" :loading="isSwapping" icon-on-right theme="primary" icon="heroicons:arrows-right-left">
        Swap with another index
      </Button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { promiseTimeout } from '@vueuse/core'
import Button from '~/components/layout/forms/Button.vue'
import { useIndexOperations } from '~/composables'
import { DismissedDialog } from '~/stores'

const emit = defineEmits<{
  error: [error: Error]
}>()
type Props = {
  indexUid: string
}

const props = defineProps<Props>()
const isSwapping = ref(false)
const { swapIndex: doSwapIndex } = useIndexOperations()

const swapIndex = async () => {
  try {
    await doSwapIndex(props.indexUid, {
      onStart: () => (isSwapping.value = true),
    })
    await promiseTimeout(1000)
    await navigateTo(`/indexes/${props.indexUid}/documents`)
  } catch (error) {
    if (error instanceof DismissedDialog) return
    emit('error', error instanceof Error ? error : new Error(String(error)))
  } finally {
    isSwapping.value = false
  }
}
</script>
