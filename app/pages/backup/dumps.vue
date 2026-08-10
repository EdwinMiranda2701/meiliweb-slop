<template>
  <Layout title="Backup">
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

    <PageTabs :items="tabs" />

    <Alert v-if="error" dismissable theme="danger" @close="error = null">
      {{ error }}
    </Alert>

    <BackupTasksTable :tasks="tasks" uid-label="Dump UID" uid-source="dump" empty-text="No dumps yet." />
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
const fetchTasks = () => tryOrThrow(() => meili.tasks.getTasks({ types: ['dumpCreation'] }))
const { createToast } = useToasts()
const processTask = useTask()
const { loading, error, handle } = useFormSubmit({
  confirm: {
    title: 'Create a dump now?',
    text: 'Dump tasks take priority over all other tasks in the queue. This means that a newly created dump task will be processed as soon as the current task is finished.',
  },
})
const tabs: PageTab[] = [
  { label: 'Dumps', to: '/backup/dumps' },
  { label: 'Snapshots', to: '/backup/snapshots' },
]
const self = reactive({ tasks: await fetchTasks() })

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
      onCanceled: () => toast.update({ ...TOAST_FAILURE(), text: 'Task was canceled.' }),
      onFailure: () => toast.update({ ...TOAST_FAILURE(), text: 'Task failed.' }),
    })
  })
}

useHead({ title: 'Dumps' })
const { tasks } = toRefs(self)
</script>
