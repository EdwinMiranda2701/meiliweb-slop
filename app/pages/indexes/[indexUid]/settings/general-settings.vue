<template>
  <section class="space-y-4">
    <h3 class="inline-flex w-full items-center justify-between text-xl font-semibold">General settings</h3>

    <Alert v-if="self.error" dismissable theme="danger" @close="self.error = null">
      <div class="flex items-start justify-between">
        <p class="grow">{{ self.error }}</p>
        <DocumentationLink v-if="self.error instanceof TaskError" :href="self.error.link" class="shrink-0 grow-0" />
      </div>
    </Alert>

    <PrimaryKeyEditor :index="index" @error="self.error = $event" />

    <div class="grid gap-4 md:grid-cols-2">
      <DistinctAttributeEditor :index="index" @error="self.error = $event" />

      <ProximityPrecisionEditor :index="index" @error="self.error = $event" />

      <MaxTotalHitsEditor :index="index" @error="self.error = $event" />

      <SearchCutoffEditor v-if="satisfiesVersion('^1.8')" :index="index" @error="self.error = $event" />

      <PrefixSearchEditor v-if="satisfiesVersion('^1.12')" :index="index" @error="self.error = $event" />

      <FacetSearchEditor v-if="satisfiesVersion('^1.12')" :index="index" @error="self.error = $event" />
    </div>

    <h3 class="inline-flex w-full items-center justify-between text-xl font-semibold">Rename index</h3>

    <IndexNameEditor :index-uid="indexUid" @error="self.error = $event" />

    <h3 class="inline-flex w-full items-center justify-between text-xl font-semibold">Duplicate index</h3>

    <DuplicateIndexEditor :index-uid="indexUid" @error="self.error = $event" />

    <h3 class="inline-flex w-full items-center justify-between text-xl font-semibold">Swap index</h3>

    <IndexSwapEditor :index-uid="indexUid" @error="self.error = $event" />

    <h3 class="inline-flex w-full items-center justify-between text-xl font-semibold">Danger Zone</h3>

    <div class="rounded-xl border border-amber-200 bg-amber-50 p-4">
      <h4 class="font-semibold text-amber-950">Index compaction</h4>
      <p class="mt-1 text-sm text-amber-900">
        Compaction reorganizes index storage and reclaims unused space. Search remains available, but new indexing
        writes queue until compaction completes. Temporary free disk approximately equal to the index size may be
        required. Documents and settings are preserved.
      </p>
      <Button class="mt-3" type="button" :disabled="compacting" @click="compactIndex">Compact index</Button>
    </div>

    <div class="flex items-center gap-2">
      <form @submit.prevent="dropIndex()">
        <Button type="submit" icon-on-right theme="primary" icon="oi:delete">Delete index</Button>
      </form>
      <form @submit.prevent="deleteAllDocuments()">
        <Button type="submit" icon-on-right theme="primary" icon="oi:delete">Delete all documents</Button>
      </form>
    </div>
  </section>
</template>

<script setup lang="ts">
import { TaskError, useFormSubmit, useMeiliClient, useTask } from '~/composables'
import { TOAST_FAILURE, TOAST_SUCCESS, useToasts } from '~/stores/toasts'
import Alert from '~/components/layout/Alert.vue'
import Button from '~/components/layout/forms/Button.vue'
import type { Task } from 'meilisearch'
import { promiseTimeout } from '@vueuse/core'
import DocumentationLink from '~/components/layout/DocumentationLink.vue'
import PrimaryKeyEditor from '~/components/settings/PrimaryKeyEditor.vue'
import DistinctAttributeEditor from '~/components/settings/DistinctAttributeEditor.vue'
import ProximityPrecisionEditor from '~/components/settings/ProximityPrecisionEditor.vue'
import IndexNameEditor from '~/components/settings/IndexNameEditor.vue'
import DuplicateIndexEditor from '~/components/settings/DuplicateIndexEditor.vue'
import IndexSwapEditor from '~/components/settings/IndexSwapEditor.vue'
import PrefixSearchEditor from '~/components/settings/PrefixSearchEditor.vue'
import FacetSearchEditor from '~/components/settings/FacetSearchEditor.vue'
import MaxTotalHitsEditor from '~/components/settings/MaxTotalHitsEditor.vue'
import SearchCutoffEditor from '~/components/settings/SearchCutoffEditor.vue'

type Props = {
  indexUid: string
}
const props = defineProps<Props>()
const meili = useMeiliClient()
const index = meili.index(props.indexUid)
const { satisfiesVersion } = useVersion()

const { handle: handleIndexDrop } = useFormSubmit({
  confirm: {
    title: formatMessage('Drop `{index}`?', { index: index.uid }),
    text: 'CAUTION: This action cannot be reversed!',
    acceptButtonText: 'Yes, delete forever',
  },
})
const { handle: handleDeleteAllDocuments } = useFormSubmit({
  confirm: {
    title: formatMessage('Delete all documents from `{index}`?', { index: index.uid }),
    text: 'CAUTION: This action cannot be reversed!',
    acceptButtonText: 'Yes, delete forever',
  },
})
const processTask = useTask()
const { createToast } = useToasts()
const self = reactive({
  error: null as Error | null,
})
const compacting = ref(false)
type IndexCompactionWireResponse = { taskUid: number; type: 'indexCompaction'; [key: string]: unknown }
const errorStatus = (value: unknown) => {
  const candidate = value as { status?: number; response?: { status?: number }; cause?: { status?: number } }
  return candidate?.status ?? candidate?.response?.status ?? candidate?.cause?.status
}

const compactIndex = async () => {
  const accepted = await useConfirmationDialog().confirm({
    title: formatMessage('Compact `{index}`?', { index: index.uid }),
    text: 'Search will remain available, but indexing writes will queue until compaction completes.',
    requiredText: index.uid,
    acceptButtonText: 'Compact index',
  })
  if (!accepted) return
  compacting.value = true
  self.error = null
  const toast = createToast({ ...TOAST_PLEASEWAIT(), title: 'Compacting index…' })
  try {
    await processTask<IndexCompactionWireResponse>(
      () =>
        meili.httpRequest.post<IndexCompactionWireResponse>({
          path: `/indexes/${encodeURIComponent(index.uid)}/compact`,
        }),
      {
        onSuccess: () => toast.update({ ...TOAST_SUCCESS(), title: 'Index compacted' }),
        onCanceled: () => toast.update({ ...TOAST_FAILURE(), text: 'Compaction was canceled.' }),
        onFailure: (task) => {
          toast.update({ ...TOAST_FAILURE(), text: 'Compaction failed.' })
          self.error = task.error as TaskError
        },
        onTimeout: (_error, enqueuedTask) =>
          toast.update({
            ...TOAST_FAILURE(),
            text: formatMessage('Compaction task {taskUid} did not finish before the monitoring timeout.', {
              taskUid: enqueuedTask.taskUid,
            }),
          }),
        onMonitorError: (error, enqueuedTask) =>
          toast.update({
            ...TOAST_FAILURE(),
            text: [401, 403].includes(errorStatus(error) ?? 0)
              ? formatMessage('Compaction was enqueued as task {taskUid}, but this key cannot monitor it.', {
                  taskUid: enqueuedTask.taskUid,
                })
              : formatMessage('Compaction was enqueued as task {taskUid}, but monitoring failed.', {
                  taskUid: enqueuedTask.taskUid,
                }),
          }),
      },
    )
  } catch (error) {
    toast.update({ ...TOAST_FAILURE(), text: error instanceof Error ? error.message : String(error) })
    self.error = error instanceof Error ? error : new Error(String(error))
  } finally {
    compacting.value = false
  }
}

const dropIndex = async () => {
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    immediate: false,
    title: 'Deleting index...',
  })
  await handleIndexDrop(async () => {
    toast.spawn()
    await processTask(() => meili.deleteIndex(index.uid), {
      onSuccess: async () => {
        toast.update({ ...TOAST_SUCCESS() })
        await promiseTimeout(500)
        navigateTo('/indexes', { replace: true })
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
        self.error = task.error as TaskError
      },
    })
  })
}

const deleteAllDocuments = async () => {
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    immediate: false,
    title: 'Deleting documents...',
  })
  await handleDeleteAllDocuments(async () => {
    toast.spawn()
    await processTask(() => meili.index(index.uid).deleteAllDocuments(), {
      onSuccess: async () => {
        toast.update({ ...TOAST_SUCCESS() })
        await promiseTimeout(500)
        navigateTo(`/indexes/${index.uid}/documents`, { replace: true })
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
        self.error = task.error as TaskError
      },
    })
  })
}

useHead({
  title: `${'General settings'} - ${props.indexUid}`,
})
</script>
