<template>
  <Table v-if="tasks.results.length > 0" :items="tasks.results" :columns="['Date', 'Status', uidLabel, 'Duration']">
    <template #default="{ index }">
      <td class="whitespace-nowrap">
        {{ formatDate(taskDate(taskAt(index))) }}
      </td>
      <td>
        <Badge :theme="statusTheme(taskAt(index).status)">
          {{ taskAt(index).status }}
        </Badge>
      </td>
      <td class="break-all">{{ taskUid(taskAt(index)) }}</td>
      <td class="text-right">
        <template v-if="taskAt(index).duration">
          {{ formatDuration(taskAt(index).duration!) }}
        </template>
      </td>
    </template>
  </Table>

  <div v-else class="flex flex-col items-center justify-center gap-6 py-20">
    <p class="text-5xl font-light text-gray-700">🗄️</p>
    <p class="text-2xl font-light text-gray-700">{{ emptyText }}</p>
  </div>
</template>

<script setup lang="ts">
import type { Task, TasksResults } from 'meilisearch'
import Badge from '~/components/layout/Badge.vue'
import Table from '~/components/layout/tables/Table.vue'
import { useDateFormatter } from '~/composables'

type Props = {
  tasks: TasksResults
  uidLabel: string
  uidSource: 'dump' | 'task'
  emptyText: string
}

const props = defineProps<Props>()
const { formatDate, formatDuration } = useDateFormatter()
const taskAt = (index: number) => props.tasks.results[index]!
const taskDate = (task: Task) => {
  if (['enqueued', 'canceled'].includes(task.status)) return task.enqueuedAt
  if ('processing' === task.status) return task.startedAt ?? null
  return task.finishedAt ?? null
}
const taskUid = (task: Task) => ('dump' === props.uidSource ? task.details?.dumpUid : task.uid)
const statusTheme = (status: Task['status']) => {
  if ('succeeded' === status) return 'success'
  if (['failed', 'canceled'].includes(status)) return 'danger'
  return 'neutral'
}
</script>
