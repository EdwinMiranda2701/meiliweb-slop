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

    <section class="mb-4 grid gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-xs sm:grid-cols-4">
      <UniqueId as="div" v-slot="{ id }" class="space-y-1">
        <Label :for="id">Status</Label>
        <Select :id v-model="filterStatus" class="w-full text-sm">
          <option value="">All statuses</option>
          <option value="enqueued">Enqueued</option>
          <option value="processing">Processing</option>
          <option value="succeeded">Succeeded</option>
          <option value="failed">Failed</option>
          <option value="canceled">Canceled</option>
        </Select>
      </UniqueId>

      <UniqueId as="div" v-slot="{ id }" class="space-y-1">
        <Label :for="id">Type</Label>
        <Select :id v-model="filterType" class="w-full text-sm">
          <option value="">All types</option>
          <option v-for="[value, label] of TASK_TYPE_OPTIONS" :key="value" :value="value">{{ label }}</option>
        </Select>
      </UniqueId>

      <UniqueId as="div" v-slot="{ id }" class="space-y-1">
        <Label :for="id">Index UID</Label>
        <input
          :id
          v-model.trim="filterIndexUid"
          type="text"
          class="form-input w-full text-sm"
          placeholder="All indexes" />
      </UniqueId>

      <div class="flex items-end">
        <Button type="button" theme="secondary" size="small" :disabled="!hasActiveFilters" @click="clearFilters()">
          Clear filters
        </Button>
      </div>
    </section>

    <Table
      v-if="tasks.results.length > 0"
      :items="tasks.results"
      :columns="['UID', 'Type', 'Status', 'Index', 'Summary', 'Date', 'Duration', '']"
      auto-layout>
      <template #default="{ index }">
        <td class="font-mono">{{ taskAt(index).uid }}</td>
        <td class="whitespace-nowrap">
          {{ stringifyTaskType(taskAt(index).type) }}
        </td>
        <td>
          <Badge :theme="statusTheme(taskAt(index).status)">
            {{ taskAt(index).status }}
          </Badge>
        </td>
        <td class="max-w-48 break-words whitespace-nowrap">
          <RouterLink
            v-if="taskAt(index).indexUid"
            :to="`/indexes/${taskAt(index).indexUid}/documents`"
            class="text-primary-800 hover:text-primary-700 font-semibold hover:underline">
            {{ taskAt(index).indexUid }}
          </RouterLink>
          <span v-else class="text-gray-400">—</span>
        </td>
        <td class="max-w-md text-xs text-gray-600">
          <span v-if="'failed' === taskAt(index).status" class="line-clamp-2 text-red-700">
            {{ taskAt(index).error?.message ?? 'Task failed' }}
          </span>
          <span v-else-if="'documentAdditionOrUpdate' === taskAt(index).type">
            {{
              formatMessage('Indexed {indexedDocuments}/{receivedDocuments}', {
                indexedDocuments: taskAt(index).details?.indexedDocuments ?? 0,
                receivedDocuments: taskAt(index).details?.receivedDocuments,
              })
            }}
          </span>
          <span v-else-if="taskAt(index).details?.dumpUid" class="font-mono break-all">
            {{ taskAt(index).details?.dumpUid }}
          </span>
          <span v-else-if="taskAt(index).customMetadata" class="line-clamp-1 font-mono">
            {{ taskAt(index).customMetadata }}
          </span>
          <span v-else class="line-clamp-1 text-gray-500">
            {{ summarizeDetails(taskAt(index)) }}
          </span>
        </td>
        <td class="whitespace-nowrap">
          {{ formatDate(taskDate(taskAt(index))) }}
        </td>
        <td class="text-right whitespace-nowrap tabular-nums">
          <template v-if="taskAt(index).duration">
            {{ formatDuration(taskAt(index).duration!) }}
          </template>
        </td>
        <td class="text-right whitespace-nowrap">
          <div class="inline-flex items-center gap-1.5">
            <Button type="button" theme="secondary" size="small" @click="inspectTask(taskAt(index))">Details</Button>
            <Button
              v-if="['enqueued', 'processing'].includes(taskAt(index).status)"
              theme="danger"
              size="small"
              icon="mdi:close"
              @click="cancelTask(taskAt(index))">
              Cancel
            </Button>
          </div>
        </td>
      </template>
    </Table>

    <EmptyState
      v-else
      icon="heroicons:queue-list"
      title="No tasks match the current filters"
      description="Try clearing your filters or run an indexing operation to see tasks here." />

    <div ref="loadMore" class="h-px" />

    <SlideOver v-model:open="inspectorOpen" :title="inspectedTask ? `Task #${inspectedTask.uid}` : 'Task details'">
      <div v-if="inspectedTask" class="space-y-4 text-sm">
        <dl class="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs">
          <dt class="text-gray-500">Status</dt>
          <dd>
            <Badge :theme="statusTheme(inspectedTask.status)">{{ inspectedTask.status }}</Badge>
          </dd>
          <dt class="text-gray-500">Type</dt>
          <dd class="font-medium text-gray-900">{{ stringifyTaskType(inspectedTask.type) }}</dd>
          <dt class="text-gray-500">Index</dt>
          <dd class="font-mono break-all text-gray-900">{{ inspectedTask.indexUid ?? '—' }}</dd>
          <dt class="text-gray-500">Batch UID</dt>
          <dd class="font-mono text-gray-900">{{ inspectedTask.batchUid ?? '—' }}</dd>
          <dt class="text-gray-500">Enqueued</dt>
          <dd>{{ formatDate(inspectedTask.enqueuedAt) }}</dd>
          <dt class="text-gray-500">Started</dt>
          <dd>{{ formatDate(inspectedTask.startedAt) }}</dd>
          <dt class="text-gray-500">Finished</dt>
          <dd>{{ formatDate(inspectedTask.finishedAt) }}</dd>
          <dt class="text-gray-500">Duration</dt>
          <dd>{{ inspectedTask.duration ? formatDuration(inspectedTask.duration) : '—' }}</dd>
          <template v-if="inspectedTask.customMetadata">
            <dt class="text-gray-500">Custom metadata</dt>
            <dd class="font-mono break-all text-gray-900">{{ inspectedTask.customMetadata }}</dd>
          </template>
        </dl>

        <div v-if="inspectedTask.error" class="space-y-1.5">
          <div class="flex items-center justify-between">
            <h4 class="font-semibold text-red-700">Error</h4>
            <DocumentationLink v-if="inspectedTask.error.link" :href="inspectedTask.error.link" />
          </div>
          <pre class="max-h-60 overflow-auto rounded-lg bg-red-50 p-3 font-mono text-xs text-red-900">{{
            stringify(inspectedTask.error)
          }}</pre>
        </div>

        <div v-if="inspectedTask.details" class="space-y-1.5">
          <h4 class="font-semibold text-gray-900">Details</h4>
          <pre class="max-h-96 overflow-auto rounded-lg bg-gray-50 p-3 font-mono text-xs text-gray-800">{{
            stringify(inspectedTask.details)
          }}</pre>
        </div>
      </div>
    </SlideOver>
  </Layout>
</template>

<script setup lang="ts">
import { useDebounceFn, useIntersectionObserver } from '@vueuse/core'
import match from 'match-operator'
import type { Task, TaskStatus, TaskType, TasksOrBatchesQuery } from 'meilisearch'
import { RouterLink } from 'vue-router'
import { stringify } from 'yaml'
import Badge from '~/components/layout/Badge.vue'
import DocumentationLink from '~/components/layout/DocumentationLink.vue'
import EmptyState from '~/components/layout/EmptyState.vue'
import PageTabs, { type PageTab } from '~/components/layout/PageTabs.vue'
import SlideOver from '~/components/layout/SlideOver.vue'
import Button from '~/components/layout/forms/Button.vue'
import Label from '~/components/layout/forms/Label.vue'
import Select from '~/components/layout/forms/Select.vue'
import Table from '~/components/layout/tables/Table.vue'
import UniqueId from '~/components/UniqueId.vue'
import { TOAST_PLEASEWAIT } from '~/stores'
import { tryOrThrow } from '~/utils'

useHead({ title: 'Tasks' })

const tabs: PageTab[] = [
  { label: 'Tasks', to: '/tasks' },
  { label: 'Batches', to: '/tasks/batches' },
]

const TASK_TYPE_OPTIONS: Array<[string, string]> = [
  ['indexCreation', 'Index creation'],
  ['indexUpdate', 'Index update'],
  ['indexDeletion', 'Index deletion'],
  ['indexSwap', 'Index swap'],
  ['indexCompaction', 'Index compaction'],
  ['documentAdditionOrUpdate', 'Document addition/update'],
  ['documentDeletion', 'Document deletion'],
  ['settingsUpdate', 'Settings update'],
  ['dumpCreation', 'Dump creation'],
  ['snapshotCreation', 'Snapshot creation'],
  ['taskCancelation', 'Task cancelation'],
  ['taskDeletion', 'Task deletion'],
  ['upgradeDatabase', 'Upgrade database'],
]

const meili = useMeiliClient()
const { confirm } = useConfirmationDialog()
const { createToast } = useToasts()
const { formatDate, formatDuration } = useDateFormatter()

const filterStatus = ref<TaskStatus | ''>('')
const filterType = ref<string>('')
const filterIndexUid = ref('')
const reloading = ref(false)
const inspectorOpen = ref(false)
const inspectedTask = ref<Task | null>(null)

const hasActiveFilters = computed(() => Boolean(filterStatus.value || filterType.value || filterIndexUid.value))

const buildQuery = (from?: number): TasksOrBatchesQuery | undefined => {
  const query: TasksOrBatchesQuery = {}
  if (from !== undefined) query.from = from
  if (filterStatus.value) query.statuses = [filterStatus.value]
  if (filterType.value) query.types = [filterType.value as TaskType]
  if (filterIndexUid.value) query.indexUids = [filterIndexUid.value]
  return Object.keys(query).length > 0 ? query : undefined
}

const self = reactive({
  tasks: await tryOrThrow(() => meili.tasks.getTasks()),
  pendingTasks: computed((): Task[] =>
    self.tasks.results.filter((task: Task) => ['enqueued', 'processing'].includes(task.status)),
  ),
})

const stringifyTaskType = (type: string) =>
  match(type, [...TASK_TYPE_OPTIONS, [match.default, type]] as Array<[string | symbol, string]>)

const statusTheme = (status: Task['status']) => {
  if ('succeeded' === status) return 'success'
  if ('failed' === status) return 'danger'
  if ('canceled' === status) return 'neutral'
  return 'primary'
}

const summarizeDetails = (task: Task) => {
  const entries = Object.entries(task.details ?? {}).filter(([, value]) => value !== null && value !== undefined)
  if (entries.length === 0) return '—'
  return entries
    .slice(0, 2)
    .map(([key, value]) => `${key}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
    .join(' · ')
}

const { tasks, pendingTasks } = toRefs(self)
const taskAt = (index: number) => self.tasks.results[index]!
const taskDate = (task: Task) => {
  if (['enqueued', 'canceled'].includes(task.status)) return task.enqueuedAt
  if ('processing' === task.status) return task.startedAt ?? null
  return task.finishedAt ?? null
}

const inspectTask = (task: Task) => {
  inspectedTask.value = task
  inspectorOpen.value = true
}

let loadGeneration = 0

const reload = async () => {
  const generation = ++loadGeneration
  reloading.value = true
  try {
    const query = buildQuery()
    const response = await tryOrThrow(() => (query ? meili.tasks.getTasks(query) : meili.tasks.getTasks()))
    if (generation !== loadGeneration) return
    self.tasks = response
  } finally {
    if (generation === loadGeneration) reloading.value = false
  }
}

const debouncedReload = useDebounceFn(reload, 200)
watch([filterStatus, filterType, filterIndexUid], () => void debouncedReload())

const clearFilters = () => {
  filterStatus.value = ''
  filterType.value = ''
  filterIndexUid.value = ''
}

const { pause, resume } = useIntersectionObserver(useTemplateRef('loadMore'), async ([entry]) => {
  const from = self.tasks.next
  if (!entry?.isIntersecting || null === from) return
  const generation = loadGeneration
  pause()
  const nextTasks = await tryOrThrow(() => meili.tasks.getTasks(buildQuery(from))).catch(showError)
  if (!nextTasks || generation !== loadGeneration) {
    resume()
    return
  }
  self.tasks.results.push(...nextTasks.results)
  self.tasks.next = nextTasks.next
  resume()
})

const cancelTask = async (task: Task) => {
  if (!(await confirm({ text: 'Are you sure you want to cancel this task?' }))) return
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    title: 'Cancelling task',
  })
  const cancelResponse = await meili.tasks.cancelTasks({ uids: [task.uid] })
  await meili.tasks.waitForTask(cancelResponse.taskUid)
  toast.destroy()
  task.status = 'canceled'
}

const activeTimers = new Set<ReturnType<typeof setInterval>>()
const activeControllers = new Set<AbortController>()
const watchedUids = new Set<number>()
let unmounted = false

watch(
  pendingTasks,
  (list: Task[]) => {
    for (const task of list) {
      if (watchedUids.has(task.uid)) continue
      watchedUids.add(task.uid)
      if (task.status === 'enqueued') {
        const interval = setInterval(async () => {
          if (unmounted) {
            clearInterval(interval)
            return
          }
          try {
            const updatedTask = await meili.tasks.getTask(task.uid)
            if (updatedTask.status !== 'enqueued') {
              clearInterval(interval)
              activeTimers.delete(interval)
              watchedUids.delete(task.uid)
              Object.assign(task, updatedTask)
            }
          } catch {
            clearInterval(interval)
            activeTimers.delete(interval)
            watchedUids.delete(task.uid)
          }
        }, 500)
        activeTimers.add(interval)
      } else {
        const controller = new AbortController()
        activeControllers.add(controller)
        void (async () => {
          try {
            while (!unmounted && !controller.signal.aborted) {
              const updatedTask = await meili.tasks.getTask(task.uid, { signal: controller.signal })
              Object.assign(task, updatedTask)
              if (!['enqueued', 'processing'].includes(updatedTask.status)) break
              await new Promise((resolve) => setTimeout(resolve, 500))
            }
          } catch {
            // Ignored on unmount or transient polling failure.
          } finally {
            activeControllers.delete(controller)
            watchedUids.delete(task.uid)
          }
        })()
      }
    }
  },
  { immediate: true, deep: true },
)

onBeforeUnmount(() => {
  unmounted = true
  for (const timer of activeTimers) clearInterval(timer)
  activeTimers.clear()
  for (const controller of activeControllers) controller.abort()
  activeControllers.clear()
})
</script>
