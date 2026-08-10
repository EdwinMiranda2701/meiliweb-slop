<template>
  <Layout title="Backup">
    <template #title-actions>
      <DocumentationLink
        href="https://www.meilisearch.com/docs/learn/advanced/snapshots_vs_dumps#snapshots"
        v-slot="{ icon }">
        <Icon :name="icon" class="size-5" />
      </DocumentationLink>
    </template>

    <template #actions>
      <Button type="button" theme="primary" icon="clarity:backup-solid" :disabled="loading" @click="createSnapshot()">
        Create snapshot
      </Button>
    </template>

    <PageTabs :items="tabs" />

    <Alert v-if="error" dismissable theme="danger" @close="error = null">
      {{ error }}
    </Alert>

    <BackupTasksTable :tasks="tasks" uid-label="Task UID" uid-source="task" empty-text="No snapshots yet." />
  </Layout>
</template>

<script setup lang="ts">
import BackupTasksTable from '~/components/backup/BackupTasksTable.vue'
import Alert from '~/components/layout/Alert.vue'
import DocumentationLink from '~/components/layout/DocumentationLink.vue'
import PageTabs, { type PageTab } from '~/components/layout/PageTabs.vue'
import Button from '~/components/layout/forms/Button.vue'
import { useFormSubmit, useMeiliClient, useTask } from '~/composables'
import { TOAST_FAILURE, TOAST_PLEASEWAIT, TOAST_SUCCESS, useToasts } from '~/stores'
import { tryOrThrow } from '~/utils'

const meili = useMeiliClient()
const fetchTasks = () => tryOrThrow(() => meili.tasks.getTasks({ types: ['snapshotCreation'] }))
const { createToast } = useToasts()
const processTask = useTask()
const { loading, error, handle } = useFormSubmit({
  confirm: {
    title: 'Create a snapshot now?',
    text: 'Snapshot tasks take priority over all other tasks in the queue. This means that a newly created snapshot task will be processed as soon as the current task is finished.',
  },
})
const tabs: PageTab[] = [
  { label: 'Dumps', to: '/backup/dumps' },
  { label: 'Snapshots', to: '/backup/snapshots' },
]
const self = reactive({ tasks: await fetchTasks() })

const createSnapshot = async () => {
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    title: 'Creating snapshot...',
    immediate: false,
  })

  await handle(async () => {
    toast.spawn()
    await processTask(() => meili.createSnapshot(), {
      onSuccess: async () => {
        toast.update({ ...TOAST_SUCCESS() })
        self.tasks = await fetchTasks()
      },
      onCanceled: () => toast.update({ ...TOAST_FAILURE(), text: 'Task was canceled.' }),
      onFailure: () => toast.update({ ...TOAST_FAILURE(), text: 'Task failed.' }),
    })
  })
}

useHead({ title: 'Snapshots' })
const { tasks } = toRefs(self)
</script>
