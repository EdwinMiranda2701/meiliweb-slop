<template>
  <form class="space-y-4" @reset.prevent="reset()" @submit.prevent="submit()">
    <h3 class="inline-flex w-full items-center justify-between text-xl font-semibold">
      Sortable attributes
      <DocumentationLink href="https://www.meilisearch.com/docs/reference/api/settings#sortable-attributes" />
    </h3>

    <Alert v-if="error" dismissable theme="danger" @close="error = null">
      {{ error }}
    </Alert>

    <Alert theme="warning" :title="'Caution'">
      Updating sortable attributes will re-index all documents in the index, which can take some time. We recommend
      updating your index settings first and then adding documents as this reduces RAM consumption.
    </Alert>

    <UniqueId as="div" v-slot="{ id }" class="space-y-1 *:block">
      <Label :for="id">Sortable attributes, separated by new lines</Label>
      <Textarea class="h-72 w-full" v-model="editableSortableAttributes" />
    </UniqueId>
    <footer class="flex flex-col items-center justify-end sm:flex-row">
      <Buttons>
        <Button type="reset" :disabled="!modified || loading" />
        <Button type="submit" :disabled="!modified || loading" :loading />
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
import { useFormSubmit, useTask } from '~/composables'
import { TOAST_FAILURE, TOAST_SUCCESS, useToasts } from '~/stores/toasts'
import Alert from '~/components/layout/Alert.vue'

type Props = {
  indexUid: string
}
const props = defineProps<Props>()
const meili = useMeiliClient()
const index = meili.index(props.indexUid)
const { value: sortableAttributes, reset, modified } = resettableRef(await index.getSortableAttributes())
const { loading, error, handle } = useFormSubmit({
  confirm: { text: 'Do you want to update your settings?' },
})
const processTask = useTask()
const { createToast } = useToasts()
const self = reactive({ sortableAttributes })
const editableSortableAttributes = computed({
  get: () => self.sortableAttributes.join('\n'),
  set: (value) =>
    (self.sortableAttributes = value
      .split('\n')
      .map((value: string) => value.trim())
      .filter((value: string) => value.length > 0)),
})

const submit = async () => {
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    immediate: false,
    title: 'Updating sortable attributes',
    text: 'Please wait...',
  })
  await handle(async () => {
    toast.spawn()
    await processTask(() => index.updateSortableAttributes(self.sortableAttributes), {
      onSuccess: async () => {
        toast.update({ ...TOAST_SUCCESS() })
        reset(self.sortableAttributes)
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
  title: `${'Sortable attributes'} - ${index.uid}`,
})
</script>
