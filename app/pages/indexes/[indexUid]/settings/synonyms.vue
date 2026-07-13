<template>
  <form class="space-y-4" @reset.prevent="reset()" @submit.prevent="submit()">
    <h3 class="inline-flex w-full items-start justify-between">
      <span class="inline-flex flex-col gap-1">
        <span class="text-xl font-semibold">Synonyms</span>
        <span class="text-sm text-gray-600 italic">
          A synonym in Meilisearch is considered equal to its associated word for the purposes of calculating search
          results.
        </span>
      </span>
      <DocumentationLink href="https://www.meilisearch.com/docs/reference/api/settings#synonyms" />
    </h3>

    <template v-for="synonym of synonyms">
      <SynonymEntry :synonym="synonym" />
    </template>

    <div class="flex justify-end">
      <Button size="small" theme="primary" type="button" icon="mdi:plus" @click="addSynonym()">Add entry</Button>
    </div>

    <footer class="flex flex-col items-center justify-between sm:flex-row">
      <Button
        type="button"
        theme="primary"
        icon="mdi:bin"
        :disabled="loading || 0 === synonyms.length"
        @click="resetToInitialValue()">
        Clear All Synonyms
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
import SynonymEntry from '~/components/settings/SynonymEntry.vue'
import Button from '~/components/layout/forms/Button.vue'
import Buttons from '~/components/layout/forms/Buttons.vue'
import type { Task } from 'meilisearch'
import { watchImmediate } from '@vueuse/core'
import DocumentationLink from '~/components/layout/DocumentationLink.vue'

const emit = defineEmits<{
  (e: 'error', error: TaskError): void
}>()
type Props = {
  indexUid: string
}
const props = defineProps<Props>()
const meili = useMeiliClient()
const index = meili.index(props.indexUid)
const { loading, error, handle } = useFormSubmit({
  confirm: { text: 'Submit changes?' },
})
const processTask = useTask()
const { createToast } = useToasts()
const { confirm } = useConfirmationDialog()
const { value: synonyms, reset, modified } = resettableRef(Object.entries(await index.getSynonyms()))
const self = reactive({ synonyms })
const addSynonym = () => {
  self.synonyms.push(['', ['']])
}

const submit = async () => {
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    immediate: false,
    title: 'Updating Synonyms...',
  })
  await handle(async () => {
    toast.spawn()
    const synonymEntries = toRaw(self.synonyms).filter(
      ([mainWord, [firstSynonym]]) => mainWord.trim().length > 0 && firstSynonym?.trim()?.length > 0,
    )
    const synonymsObject: any = Object.fromEntries(synonymEntries)
    await processTask(() => index.updateSynonyms(synonymsObject), {
      onSuccess: async () => {
        toast.update({ ...TOAST_SUCCESS() })
        reset(synonymEntries)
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
    reset(synonymEntries)
  })
}
const resetToInitialValue = async () => {
  if (!(await confirm({ text: 'Clear all synonyms?' }))) {
    return
  }
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    immediate: false,
    title: 'Resetting Synonyms...',
  })
  toast.spawn()
  await processTask(() => index.resetSynonyms(), {
    onSuccess: async () => {
      toast.update({ ...TOAST_SUCCESS() })
      reset([])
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
  reset([])
}

watchImmediate(synonyms, (synonyms) => {
  if (0 === synonyms.length) {
    addSynonym()
  }
})
</script>
