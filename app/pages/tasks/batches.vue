<template>
  <Layout :title="'Tasks'">
    <template #actions>
      <Button
        type="button"
        theme="secondary"
        size="small"
        icon="heroicons:arrow-path"
        :loading="reloading"
        @click="reload()">
        Refresh
      </Button>
    </template>

    <PageTabs :items="tabs" />

    <Table
      v-if="batches.results.length > 0"
      :items="batches.results"
      :columns="['Batch UID', 'Tasks', 'Statuses', 'Strategy', 'Started', 'Duration', '']"
      auto-layout>
      <template #default="{ index }">
        <td class="font-mono">{{ batchAt(index).uid }}</td>
        <td class="tabular-nums">{{ batchAt(index).stats.totalNbTasks }}</td>
        <td>
          <div class="flex flex-wrap gap-1">
            <Badge v-for="[status, count] of statusEntries(batchAt(index))" :key="status" :theme="statusTheme(status)">
              {{ status }}: {{ count }}
            </Badge>
          </div>
        </td>
        <td class="text-xs text-gray-600">
          <template v-if="batchAt(index).progress">{{ Math.round(batchAt(index).progress!.percentage) }}%</template>
          <template v-else>
            {{ batchAt(index).batchStrategy ?? '—' }}
          </template>
        </td>
        <td class="whitespace-nowrap">{{ formatDate(batchAt(index).startedAt) }}</td>
        <td class="text-right whitespace-nowrap tabular-nums">
          {{ batchAt(index).duration ? formatDuration(batchAt(index).duration!) : '—' }}
        </td>
        <td class="text-right">
          <Button type="button" theme="secondary" size="small" @click="inspectBatch(batchAt(index))">Details</Button>
        </td>
      </template>
    </Table>

    <EmptyState v-else icon="heroicons:squares-2x2" title="No batches recorded yet" />

    <div ref="loadMore" class="h-px" />

    <SlideOver v-model:open="inspectorOpen" :title="inspectedBatch ? `Batch #${inspectedBatch.uid}` : 'Batch details'">
      <div v-if="inspectedBatch" class="space-y-4 text-sm">
        <dl class="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs">
          <dt class="text-gray-500">Total tasks</dt>
          <dd class="font-medium text-gray-900">{{ inspectedBatch.stats.totalNbTasks }}</dd>
          <dt class="text-gray-500">Started</dt>
          <dd>{{ formatDate(inspectedBatch.startedAt) }}</dd>
          <dt class="text-gray-500">Finished</dt>
          <dd>{{ formatDate(inspectedBatch.finishedAt) }}</dd>
          <dt class="text-gray-500">Duration</dt>
          <dd>{{ inspectedBatch.duration ? formatDuration(inspectedBatch.duration) : '—' }}</dd>
          <template v-if="inspectedBatch.batchStrategy">
            <dt class="text-gray-500">Batch strategy</dt>
            <dd class="break-words text-gray-900">{{ inspectedBatch.batchStrategy }}</dd>
          </template>
        </dl>

        <div class="space-y-1.5">
          <h4 class="font-semibold text-gray-900">Stats</h4>
          <pre class="max-h-72 overflow-auto rounded-lg bg-gray-50 p-3 font-mono text-xs text-gray-800">{{
            stringify(inspectedBatch.stats)
          }}</pre>
        </div>

        <div class="space-y-1.5">
          <h4 class="font-semibold text-gray-900">Details</h4>
          <pre class="max-h-72 overflow-auto rounded-lg bg-gray-50 p-3 font-mono text-xs text-gray-800">{{
            stringify(inspectedBatch.details)
          }}</pre>
        </div>
      </div>
    </SlideOver>
  </Layout>
</template>

<script setup lang="ts">
import { useIntersectionObserver } from '@vueuse/core'
import type { Batch } from 'meilisearch'
import { stringify } from 'yaml'
import Badge from '~/components/layout/Badge.vue'
import EmptyState from '~/components/layout/EmptyState.vue'
import PageTabs, { type PageTab } from '~/components/layout/PageTabs.vue'
import SlideOver from '~/components/layout/SlideOver.vue'
import Button from '~/components/layout/forms/Button.vue'
import Table from '~/components/layout/tables/Table.vue'
import { tryOrThrow } from '~/utils'

useHead({ title: 'Batches' })

const tabs: PageTab[] = [
  { label: 'Tasks', to: '/tasks' },
  { label: 'Batches', to: '/tasks/batches' },
]

const meili = useMeiliClient()
const { formatDate, formatDuration } = useDateFormatter()
const reloading = ref(false)
const inspectorOpen = ref(false)
const inspectedBatch = ref<Batch | null>(null)

const self = reactive({
  batches: await tryOrThrow(() => meili.batches.getBatches()),
})

const { batches } = toRefs(self)
const batchAt = (index: number) => self.batches.results[index]!

const statusEntries = (batch: Batch) => Object.entries(batch.stats.status ?? {}).filter(([, count]) => count > 0)

const statusTheme = (status: string) => {
  if ('succeeded' === status) return 'success'
  if ('failed' === status) return 'danger'
  if ('canceled' === status) return 'neutral'
  return 'primary'
}

const inspectBatch = (batch: Batch) => {
  inspectedBatch.value = batch
  inspectorOpen.value = true
}

const reload = async () => {
  reloading.value = true
  try {
    self.batches = await tryOrThrow(() => meili.batches.getBatches())
  } finally {
    reloading.value = false
  }
}

const { pause, resume } = useIntersectionObserver(useTemplateRef('loadMore'), async ([entry]) => {
  const from = self.batches.next
  if (!entry?.isIntersecting || null === from) return
  pause()
  const nextBatches = await tryOrThrow(() => meili.batches.getBatches({ from })).catch(showError)
  if (!nextBatches) return
  self.batches.results.push(...nextBatches.results)
  self.batches.next = nextBatches.next
  resume()
})
</script>
