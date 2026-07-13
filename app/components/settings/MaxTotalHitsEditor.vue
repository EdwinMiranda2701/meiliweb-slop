<template>
  <form class="space-y-4" @reset.prevent="reset()" @submit.prevent="submitMaxTotalHits()">
    <UniqueId as="section" v-slot="{ id }" class="flex flex-col gap-2">
      <Label :for="id" class="flex items-center gap-2">
        <span>Max total hits</span>
        <DocumentationLink href="https://www.meilisearch.com/docs/reference/api/settings#pagination" />
      </Label>
      <input v-model="maxTotalHits" autofocus autocomplete="off" type="number" min="0" class="form-input" />
    </UniqueId>

    <footer class="flex flex-col items-center justify-between sm:flex-row">
      <Button size="small" type="button" :disabled="loading" @click="resetToInitialValue()">Reset</Button>
      <Buttons>
        <Button size="small" type="reset" :disabled="!modified || loading" />
        <Button size="small" type="submit" :disabled="!modified || loading" :loading="loading" />
      </Buttons>
    </footer>
  </form>
</template>

<script setup lang="ts">
import Button from '~/components/layout/forms/Button.vue'
import Label from '~/components/layout/forms/Label.vue'
import Buttons from '~/components/layout/forms/Buttons.vue'
import { resettableRef } from '~/utils'
import { TaskError, useFormSubmit, useTask } from '~/composables'
import { TOAST_FAILURE, TOAST_SUCCESS, useToasts } from '~/stores'
import type { Index, Task } from 'meilisearch'
import DocumentationLink from '~/components/layout/DocumentationLink.vue'

const emit = defineEmits<{
  (e: 'error', error: TaskError): void
}>()
type Props = {
  index: Index
}
const props = defineProps<Props>()
const processTask = useTask()
const { createToast } = useToasts()

const initialPagination = await props.index.getPagination()
const { value: maxTotalHits, reset, modified } = resettableRef(initialPagination.maxTotalHits as number)
const { loading, handle } = useFormSubmit({
  confirm: { text: 'Do you want to update your settings?' },
})

const self = reactive({
  maxTotalHits,
})

const submitMaxTotalHits = async () => {
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    immediate: false,
    title: 'Updating pagination settings...',
  })
  await handle(async () => {
    toast.spawn()
    await processTask(() => props.index.updatePagination({ maxTotalHits: self.maxTotalHits }), {
      onSuccess: async () => {
        toast.update({ ...TOAST_SUCCESS() })
        reset(self.maxTotalHits)
      },
      onCanceled: () =>
        toast.update({
          ...TOAST_FAILURE(),
          text: 'Task was canceled.',
        }),
      onFailure: (task: Task) => {
        toast.update({
          ...TOAST_FAILURE(),
          text: 'Task failed.',
        })
        emit('error', task.error as TaskError)
      },
    })
  })
}

const resetToInitialValue = async () => {
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    immediate: false,
    title: 'Updating pagination settings...',
  })
  await handle(async () => {
    toast.spawn()
    await processTask(() => props.index.resetPagination(), {
      onSuccess: async () => {
        toast.update({ ...TOAST_SUCCESS() })
        reset(self.maxTotalHits)
      },
      onCanceled: () =>
        toast.update({
          ...TOAST_FAILURE(),
          text: 'Task was canceled.',
        }),
      onFailure: (task: Task) => {
        toast.update({
          ...TOAST_FAILURE(),
          text: 'Task failed.',
        })
        emit('error', task.error as TaskError)
      },
    })
  })
}
</script>
