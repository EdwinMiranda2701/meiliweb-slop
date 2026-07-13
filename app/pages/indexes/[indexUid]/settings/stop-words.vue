<template>
  <form class="space-y-4" @reset.prevent="reset()" @submit.prevent="submit()">
    <h3 class="inline-flex w-full items-start justify-between">
      <span class="inline-flex flex-col gap-1">
        <span class="text-xl font-semibold">Stop Words</span>
        <span class="text-sm text-gray-600 italic">
          Words added to the Stop Words list are ignored in future search queries.
        </span>
      </span>
      <DocumentationLink href="https://www.meilisearch.com/docs/reference/api/settings#stop-words" />
    </h3>

    <Alert v-if="error" dismissable theme="danger" @close="error = null">
      {{ error }}
    </Alert>

    <Alert theme="warning" :title="'Caution'">
      Updating stop words will re-index all documents in the index, which can take some time. We recommend updating your
      index settings first and then adding documents as this reduces RAM consumption.
    </Alert>

    <UniqueId as="div" v-slot="{ id }" class="space-y-1 *:block">
      <Label :for="id">Stop Words, separated by new lines</Label>
      <Textarea class="h-72 w-full" v-model="editableStopWords" />
    </UniqueId>
    <footer class="flex flex-col items-center justify-between sm:flex-row">
      <Button type="button" :disabled="loading" @click="clearStopWords()">Reset</Button>
      <Buttons>
        <Button type="reset" :disabled="!modified || loading" />
        <Button type="submit" :disabled="!modified || loading" :loading="loading" />
      </Buttons>
    </footer>
  </form>
</template>

<script setup lang="ts">
import Label from '~/components/layout/forms/Label.vue'
import Textarea from '~/components/layout/forms/Textarea.vue'
import UniqueId from '~/components/UniqueId.vue'
import Button from '~/components/layout/forms/Button.vue'
import { resettableRef } from '~/utils'
import Buttons from '~/components/layout/forms/Buttons.vue'
import DocumentationLink from '~/components/layout/DocumentationLink.vue'
import { TOAST_FAILURE, TOAST_SUCCESS, useToasts } from '~/stores/toasts'
import { useFormSubmit, useTask } from '~/composables'
import Alert from '~/components/layout/Alert.vue'

type Props = {
  indexUid: string
}
const props = defineProps<Props>()
const meili = useMeiliClient()
const index = meili.index(props.indexUid)
const { loading, error, handle } = useFormSubmit({
  confirm: { text: 'Do you want to update your Stop Words?' },
})
const processTask = useTask()
const { createToast } = useToasts()
const { value: stopWords, reset, modified } = resettableRef(await index.getStopWords())
const self = reactive({ stopWords })
const editableStopWords = computed({
  get: () => self.stopWords.join('\n'),
  set: (value) =>
    (self.stopWords = value
      .split('\n')
      .map((value: string) => value.trim())
      .filter((value: string) => value.length > 0)),
})

const submit = async () => {
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    immediate: false,
    title: 'Updating Stop Words',
    text: 'Please wait...',
  })
  await handle(async () => {
    toast.spawn()
    await processTask(() => index.updateStopWords(self.stopWords), {
      onSuccess: async () => {
        toast.update({ ...TOAST_SUCCESS() })
        reset(self.stopWords)
      },
      onCanceled: () =>
        toast.update({
          ...TOAST_FAILURE(),
          text: 'Task was canceled.',
        }),
      onFailure: () =>
        toast.update({
          ...TOAST_FAILURE(),
          text: 'Task failed.',
        }),
    })
  })
}

const clearStopWords = async () => {
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    immediate: false,
    title: 'Updating Stop Words',
    text: 'Please wait...',
  })
  await handle(async () => {
    toast.spawn()
    await processTask(() => index.resetStopWords(), {
      onSuccess: async () => {
        toast.update({ ...TOAST_SUCCESS() })
        reset([])
      },
      onCanceled: () =>
        toast.update({
          ...TOAST_FAILURE(),
          text: 'Task was canceled.',
        }),
      onFailure: () =>
        toast.update({
          ...TOAST_FAILURE(),
          text: 'Task failed.',
        }),
    })
  })
}

useHead({
  title: `${'Stop Words'} - ${index.uid}`,
})
</script>
