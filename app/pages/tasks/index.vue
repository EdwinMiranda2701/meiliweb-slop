<template>
  <Layout :title="'Tasks'">
    <DefineTreeRendering v-slot="{ value }">
      <div v-if="'object' === typeof value && null !== value" class="table">
        <div v-for="[_key, _value] of Object.entries(value)" class="table-row">
          <dt class="table-cell">{{ _key }}</dt>
          <dd class="table-cell p-1 text-xs">
            <DocumentationLink v-if="'link' === _key" :href="_value as string">
              {{ _value }}
            </DocumentationLink>
            <UseTreeRendering v-else :value="_value" />
          </dd>
        </div>
      </div>
      <span v-else>{{ value }}</span>
    </DefineTreeRendering>
    <Table :items="tasks.results" :columns="['UID', 'Type', 'Status', 'Index', 'Details', 'Date', 'Duration', '']">
      <template #default="{ index }">
        <td class="font-mono">{{ taskAt(index).uid }}</td>
        <td class="whitespace-nowrap">
          {{ stringifyTaskType(taskAt(index).type) }}
        </td>
        <td>
          <Badge :theme="'succeeded' === taskAt(index).status ? 'success' : 'danger'">
            {{ taskAt(index).status }}
          </Badge>
        </td>
        <td class="break-all">
          <RouterLink
            v-if="taskAt(index).indexUid"
            :to="`/indexes/${taskAt(index).indexUid}/documents`"
            class="text-primary-800 hover:text-primary-700 font-semibold hover:underline">
            {{ taskAt(index).indexUid }}
          </RouterLink>
        </td>
        <td class="max-w-xl break-all">
          <UseTreeRendering v-if="'failed' === taskAt(index).status" :value="taskAt(index).error" />
          <span v-else-if="'documentAdditionOrUpdate' === taskAt(index).type">
            {{
              formatMessage('Indexed {indexedDocuments}/{receivedDocuments}', {
                indexedDocuments: taskAt(index).details?.indexedDocuments ?? 0,
                receivedDocuments: taskAt(index).details?.receivedDocuments,
              })
            }}
          </span>
          <UseTreeRendering v-else :value="taskAt(index).details" />
        </td>
        <td class="whitespace-nowrap">
          {{ formatDate(taskDate(taskAt(index))) }}
        </td>
        <td class="text-right">
          <template v-if="taskAt(index).duration">
            {{ formatDuration(taskAt(index).duration!) }}
          </template>
        </td>
        <td class="text-right">
          <template v-if="['enqueued', 'processing'].includes(taskAt(index).status)">
            <Button
              theme="primary"
              size="small"
              icon="mdi:close"
              @click="cancelTask(taskAt(index))"
              class="w-full flex-row-reverse">
              Cancel
            </Button>
          </template>
        </td>
      </template>
    </Table>
    <div ref="loadMore" class="h-px" />
  </Layout>
</template>

<script setup lang="ts">
import { tryOrThrow } from '~/utils'
import match from 'match-operator'
import { RouterLink } from 'vue-router'
import Table from '~/components/layout/tables/Table.vue'
import Badge from '~/components/layout/Badge.vue'
import { type Task } from 'meilisearch'
import Button from '~/components/layout/forms/Button.vue'
import DocumentationLink from '~/components/layout/DocumentationLink.vue'
import { createReusableTemplate, useIntersectionObserver } from '@vueuse/core'
useHead({
  title: 'Tasks',
})

const meili = useMeiliClient()
const { confirm } = useConfirmationDialog()
const { createToast } = useToasts()
const [DefineTreeRendering, UseTreeRendering] = createReusableTemplate()
const self = reactive({
  tasks: await tryOrThrow(() => meili.tasks.getTasks()),
  pendingTasks: computed((): Task[] =>
    self.tasks.results.filter((task: Task) => ['enqueued', 'processing'].includes(task.status)),
  ),
})
const { formatDate, formatDuration } = useDateFormatter()
const stringifyTaskType = (type: string) =>
  match(type, [
    ['indexCreation', 'Index creation'],
    ['indexUpdate', 'Index update'],
    ['indexDeletion', 'Index deletion'],
    ['indexSwap', 'Index swap'],
    ['indexCompaction', 'Index compaction'],
    ['documentAdditionOrUpdate', 'Document addition/update'],
    ['documentDeletion', 'Document deletion'],
    ['settingsUpdate', 'Settings update'],
    ['dumpCreation', 'Dump creation'],
    ['taskCancelation', 'Task cancelation'],
    ['taskDeletion', 'Task deletion'],
    ['snapshotCreation', 'Snapshot creation'],
    [match.default, type],
  ])

const { tasks, pendingTasks } = toRefs(self)
const taskAt = (index: number) => self.tasks.results[index]!
const taskDate = (task: Task) => {
  if (['enqueued', 'canceled'].includes(task.status)) return task.enqueuedAt
  if ('processing' === task.status) return task.startedAt ?? null
  return task.finishedAt ?? null
}
const { pause, resume } = useIntersectionObserver(useTemplateRef('loadMore'), async ([entry]) => {
  const from = self.tasks.next
  if (!entry?.isIntersecting || null === from) return
  pause()
  const nextTasks = await tryOrThrow(() => meili.tasks.getTasks({ from })).catch(showError)
  if (!nextTasks) return
  self.tasks.results.push(...nextTasks.results)
  self.tasks.next = nextTasks.next
  resume()
})
const cancelTask = async (task: Task) => {
  if (!(await confirm({ text: 'Are you sure you want to cancel this task?' }))) {
    return
  }
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    title: 'Cancelling task',
  })
  const cancelTask = await meili.tasks.cancelTasks({ uids: [task.uid] })
  await meili.tasks.waitForTask(cancelTask.taskUid)
  toast.destroy()
  task.status = 'canceled'
}

const watchers = new WeakMap()
watch(
  pendingTasks,
  (tasks: Task[]) => {
    tasks.forEach(async (task) => {
      if (watchers.has(task)) {
        return
      }
      watchers.set(task, this)
      if (task.status === 'enqueued') {
        const interval = setInterval(async () => {
          let updatedTask = await meili.tasks.getTask(task.uid)
          if (updatedTask.status !== 'enqueued') {
            clearInterval(interval)
            watchers.delete(task)
            Object.assign(task, updatedTask)
          }
        }, 500)
      } else {
        const updatedTask = await meili.tasks.waitForTask(task.uid, {
          timeout: 1000 * 3600 * 24,
          interval: 500,
        })
        Object.assign(task, updatedTask)
      }
    })
  },
  { immediate: true, deep: true },
)
</script>
