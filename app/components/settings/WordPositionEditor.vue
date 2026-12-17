<template>
  <form class="space-y-4" @reset.prevent="reset()" @submit.prevent="submit()">
    <UniqueId as="section" v-slot="{ id }" class="flex flex-col gap-2">
      <Label :for="id" class="flex items-center gap-2">
        <span>Word Position</span>
        <DocumentationLink href="https://www.meilisearch.com/docs/reference/api/settings/get-wordposition" />
      </Label>
      <Select :id v-model="self.enabled">
        <option :value="true">Enabled</option>
        <option :value="false">Disabled</option>
      </Select>
      <p class="text-xs text-gray-500">
        Disabling word position indexing speeds up indexing for long documents but disables the
        <code>wordPosition</code>
        ranking rule.
      </p>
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
import Select from '~/components/layout/forms/Select.vue'
import DocumentationLink from '~/components/layout/DocumentationLink.vue'
import Buttons from '~/components/layout/forms/Buttons.vue'
import { TaskError, useFormSubmit, useTask } from '~/composables'
import type { Index, Task } from 'meilisearch'
import { TOAST_FAILURE, TOAST_PLEASEWAIT, TOAST_SUCCESS, useToasts } from '~/stores'
import { resettableRef } from '~/utils'

const emit = defineEmits<{
  (e: 'error', error: TaskError): void
}>()
type Props = {
  index: Index
}
const props = defineProps<Props>()
const processTask = useTask()
const { createToast } = useToasts()

const initialWordPosition = await props.index.getWordPosition()
const { value: enabled, reset, modified } = resettableRef(initialWordPosition.enabled ?? true)
const { loading, handle } = useFormSubmit({
  confirm: { text: 'Do you want to update your settings?' },
})

const self = reactive({
  enabled,
})

const submit = async () => {
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    immediate: false,
    title: 'Updating word position...',
  })
  await handle(async () => {
    toast.spawn()
    await processTask(() => props.index.updateWordPosition({ enabled: self.enabled }), {
      onSuccess: async () => {
        toast.update({ ...TOAST_SUCCESS() })
        reset(self.enabled)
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
    title: 'Resetting word position...',
  })
  await handle(async () => {
    toast.spawn()
    await processTask(() => props.index.resetWordPosition(), {
      onSuccess: async () => {
        toast.update({ ...TOAST_SUCCESS() })
        const fresh = await props.index.getWordPosition()
        reset(fresh.enabled ?? true)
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
