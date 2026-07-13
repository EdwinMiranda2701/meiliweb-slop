<template>
  <Layout :title="'Dumps'">
    <template #title-actions>
      <DocumentationLink
        href="https://www.meilisearch.com/docs/learn/advanced/snapshots_vs_dumps#dumps"
        v-slot="{ icon }">
        <Icon :name="icon" class="size-5" />
      </DocumentationLink>
    </template>

    <template #actions>
      <Button type="button" theme="primary" icon="clarity:backup-solid" :disabled="loading" @click="createDump()">
        Create dump
      </Button>
    </template>

    <Alert v-if="error" dismissable theme="danger" @close="error = null">
      {{ error }}
    </Alert>

    <Table :items="tasks.results" :columns="['Dump Uid', 'Status', 'Date', 'Duration']">
      <template #default="{ index }">
        <td>{{ taskAt(index).details?.dumpUid }}</td>
        <td>
          <Badge :theme="'succeeded' === taskAt(index).status ? 'success' : 'danger'">
            {{ taskAt(index).status }}
          </Badge>
        </td>
        <td class="whitespace-nowrap">
          {{ formatDate(taskDate(taskAt(index))) }}
        </td>
        <td class="text-right">
          <template v-if="taskAt(index).duration">
            {{ formatDuration(taskAt(index).duration!) }}
          </template>
        </td>
      </template>
    </Table>
  </Layout>
</template>

<script setup lang="ts">
import { TOAST_FAILURE, TOAST_PLEASEWAIT, TOAST_SUCCESS } from '~/stores/toasts'
import { useFormSubmit, useTask } from '~/composables'
import Alert from '~/components/layout/Alert.vue'
import Table from '~/components/layout/tables/Table.vue'
import Badge from '~/components/layout/Badge.vue'
import DocumentationLink from '~/components/layout/DocumentationLink.vue'
import Button from '~/components/layout/forms/Button.vue'
import type { Task } from 'meilisearch'
const meili = useMeiliClient()
const fetchTasks = () => tryOrThrow(() => meili.tasks.getTasks({ types: ['dumpCreation'] }))
const { formatDate, formatDuration } = useDateFormatter()
const { createToast } = useToasts()
const processTask = useTask()
const { loading, error, handle } = useFormSubmit({
  confirm: {
    title: 'Create a dump now?',
    text: 'Dump tasks take priority over all other tasks in the queue. This means that a newly created dump task will be processed as soon as the current task is finished.',
  },
})
const self = reactive({
  tasks: await fetchTasks(),
})
const taskAt = (index: number) => self.tasks.results[index]!
const taskDate = (task: Task) => {
  if (['enqueued', 'canceled'].includes(task.status)) return task.enqueuedAt
  if ('processing' === task.status) return task.startedAt ?? null
  return task.finishedAt ?? null
}
const createDump = async () => {
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    title: 'Creating dump...',
    immediate: false,
  })

  await handle(async () => {
    toast.spawn()
    await processTask(() => meili.createDump(), {
      onSuccess: async () => {
        toast.update({ ...TOAST_SUCCESS() })
        self.tasks = await fetchTasks()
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
  title: 'Dumps',
})
const { tasks } = toRefs(self)
</script>
