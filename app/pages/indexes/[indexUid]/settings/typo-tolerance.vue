<template>
  <form class="space-y-4" @reset.prevent="reset()" @submit.prevent="submit()">
    <h3 class="inline-flex w-full items-start justify-between">
      <span class="inline-flex flex-col gap-1">
        <span class="text-xl font-semibold">Typo Tolerance</span>
        <span class="text-sm text-gray-600 italic">
          Typo tolerance helps users find relevant results even when their search queries contain spelling mistakes or
          typos. This setting allows you to configure the minimum word size for typos and disable typo tolerance for
          specific words or attributes.
        </span>
      </span>
      <DocumentationLink href="https://www.meilisearch.com/docs/reference/api/settings#typo-tolerance" />
    </h3>

    <UniqueId as="section" v-slot="{ id }" class="flex items-center justify-between gap-2">
      <Label :for="id" class="flex items-center gap-2">
        <span>Enable Typo Tolerance</span>
      </Label>
      <input :id v-model="typoTolerance!.enabled" autocomplete="off" type="checkbox" class="form-checkbox" />
    </UniqueId>

    <UniqueId as="section" v-slot="{ id }" class="flex items-center justify-between gap-2">
      <Label :for="id" class="flex items-center gap-2">
        <span>Minimum word size for one typo</span>
      </Label>
      <input
        :disabled="!typoTolerance!.enabled"
        v-model="typoTolerance!.minWordSizeForTypos!.oneTypo"
        autocomplete="off"
        type="number"
        class="form-input"
        min="0" />
    </UniqueId>

    <UniqueId as="section" v-slot="{ id }" class="flex items-center justify-between gap-2">
      <Label :for="id" class="flex items-center gap-2">
        <span>Minimum word size for two typos</span>
      </Label>
      <input
        :disabled="!typoTolerance!.enabled"
        v-model="typoTolerance!.minWordSizeForTypos!.twoTypos"
        autocomplete="off"
        type="number"
        class="form-input"
        min="0" />
    </UniqueId>

    <UniqueId v-slot="{ id }" as="div" class="col-span-8">
      <Label :for="id">Disable on words</Label>
      <SplitLinesTextarea v-model="typoTolerance!.disableOnWords!" class="h-20 w-full text-sm" />
    </UniqueId>

    <UniqueId v-slot="{ id }" as="div" class="col-span-8">
      <Label :for="id">Disable on attributes</Label>
      <SplitLinesTextarea v-model="typoTolerance!.disableOnAttributes!" class="h-20 w-full text-sm" />
    </UniqueId>

    <UniqueId v-if="satisfiesVersion('^1.15')" v-slot="{ id }" as="div" class="col-span-8">
      <Label :for="id">Disable on numbers</Label>
      <input :id v-model="typoTolerance!.disableOnNumbers" autocomplete="off" type="checkbox" class="form-checkbox" />
    </UniqueId>

    <footer class="flex flex-col items-center justify-between sm:flex-row">
      <Button type="button" theme="primary" icon="mdi:bin" :disabled="loading" @click="resetToInitialValue()">
        Reset settings
      </Button>
      <Buttons>
        <Button type="reset" :disabled="!modified || loading" />
        <Button type="submit" :disabled="!modified || loading" :loading="loading" />
      </Buttons>
    </footer>
  </form>
</template>

<script setup lang="ts">
import { TaskError, useFormSubmit, useTask } from '~/composables'
import { TOAST_FAILURE, TOAST_SUCCESS, useToasts } from '~/stores'
import { resettableRef } from '~/utils'
import Button from '~/components/layout/forms/Button.vue'
import Buttons from '~/components/layout/forms/Buttons.vue'
import type { Task } from 'meilisearch'
import DocumentationLink from '~/components/layout/DocumentationLink.vue'
import Label from '~/components/layout/forms/Label.vue'
import SplitLinesTextarea from '~/components/layout/forms/SplitLinesTextarea.vue'

const emit = defineEmits<{
  (e: 'error', error: TaskError): void
}>()
type Props = {
  indexUid: string
}
const props = defineProps<Props>()
const meili = useMeiliClient()
const index = meili.index(props.indexUid)
const { loading, handle } = useFormSubmit({
  confirm: { text: 'Submit changes?' },
})
const { satisfiesVersion } = useVersion()
const processTask = useTask()
const { createToast } = useToasts()
const { confirm } = useConfirmationDialog()
const { value: typoTolerance, reset, modified } = resettableRef(await index.getTypoTolerance())
const self = reactive({ typoTolerance })

const submit = async () => {
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    immediate: false,
    title: 'Updating Typo Tolerance settings...',
  })
  await handle(async () => {
    toast.spawn()
    await processTask(() => index.updateTypoTolerance(self.typoTolerance), {
      onSuccess: async () => {
        toast.update({ ...TOAST_SUCCESS() })
        reset(await index.getTypoTolerance())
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
  if (!(await confirm({ text: 'Reset Typo Tolerance settings?' }))) {
    return
  }
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    immediate: false,
    title: 'Resetting Typo Tolerance settings...',
  })
  toast.spawn()
  await processTask(() => index.resetTypoTolerance(), {
    onSuccess: async () => {
      toast.update({ ...TOAST_SUCCESS() })
      reset(await index.getTypoTolerance())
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
}
</script>
