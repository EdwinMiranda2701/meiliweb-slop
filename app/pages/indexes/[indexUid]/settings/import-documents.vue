<template>
  <form class="space-y-4" @submit.prevent="submit()">
    <h3 class="inline-flex w-full items-center justify-between text-xl font-semibold">Import documents</h3>

    <Alert v-if="error" dismissable theme="danger" @close="error = null">
      {{ error }}
    </Alert>

    <UniqueId as="section" v-slot="{ id }" class="space-y-1 *:block">
      <Label required :for="id">File to import</Label>
      <input :id="id" type="file" required class="form-input w-full" @change="selectFile" />
    </UniqueId>

    <UniqueId as="section" v-slot="{ id }" class="space-y-1 *:block">
      <Label required :for="id">Content type</Label>
      <Select :id="id" v-model="contentType" class="w-full">
        <option value="application/json">application/json</option>
        <option value="application/x-ndjson">application/x-ndjson</option>
        <option value="text/csv">text/csv</option>
      </Select>
    </UniqueId>

    <UniqueId as="section" v-slot="{ id }" class="space-y-1 *:block">
      <Label required :for="id">Import mode</Label>
      <Select :id="id" v-model="updateMode" class="w-full">
        <option value="replace">Replace (drops document if exists, replaces by the new one)</option>
        <option value="update">Update (adds document if not exists, only updates properties otherwise)</option>
      </Select>
    </UniqueId>

    <div class="grid gap-4 sm:grid-cols-2">
      <UniqueId as="section" v-slot="{ id }" class="space-y-1 *:block">
        <Label :for="id">Primary key (optional)</Label>
        <input :id v-model.trim="primaryKey" type="text" class="form-input w-full" placeholder="Infer from documents" />
      </UniqueId>

      <UniqueId v-if="contentType === 'text/csv'" as="section" v-slot="{ id }" class="space-y-1 *:block">
        <Label :for="id">CSV delimiter (optional)</Label>
        <input :id v-model="csvDelimiter" type="text" maxlength="1" class="form-input w-full" placeholder="," />
      </UniqueId>

      <UniqueId as="section" v-slot="{ id }" class="space-y-1 *:block">
        <Label :for="id">Task custom metadata (optional)</Label>
        <input :id v-model.trim="customMetadata" type="text" class="form-input w-full" placeholder="e.g. batch-2026" />
      </UniqueId>
    </div>

    <label class="inline-flex cursor-pointer items-center gap-2 text-sm text-gray-700">
      <input v-model="skipCreation" type="checkbox" class="form-checkbox" />
      <span>Skip document creation (only update/replace documents that already exist)</span>
    </label>

    <footer class="flex flex-col items-center justify-end sm:flex-row">
      <Buttons>
        <Button type="submit" :disabled="!file" :loading icon="tabler:database-import">Import</Button>
      </Buttons>
    </footer>
  </form>
</template>

<script setup lang="ts">
import Label from '~/components/layout/forms/Label.vue'
import Select from '~/components/layout/forms/Select.vue'
import { useFormSubmit, useMeiliClient } from '~/composables'
import { ref, type Ref } from 'vue'
import { type ContentType, type EnqueuedTask, type RawDocumentAdditionOptions } from 'meilisearch'
import match from 'match-operator'
import { readFileAsText } from '~/utils/read-file-as-text'
import Button from '~/components/layout/forms/Button.vue'
import Buttons from '~/components/layout/forms/Buttons.vue'
import { useToasts } from '~/stores/toasts'
import Alert from '~/components/layout/Alert.vue'
import { promiseTimeout } from '@vueuse/core'
import { useConfirmationDialog } from '~/stores'

type Props = {
  indexUid: string
}

const props = defineProps<Props>()
const client = useMeiliClient()
const { updateMode } = useIndexLocalSettings(props.indexUid)
const { loading, error, handle } = useFormSubmit()
const { createToast } = useToasts()
const { confirm } = useConfirmationDialog()

const self = reactive({
  file: ref(),
  error,
  updateMode,
  contentType: ref('application/json') as Ref<ContentType>,
  primaryKey: '',
  csvDelimiter: '',
  skipCreation: false,
  customMetadata: '',
})

const selectFile = (event: Event) => {
  self.file = (event.target as HTMLInputElement).files?.[0]
}

const submit = async () => {
  if (!(await confirm({ text: 'Do you want to import these documents?' }))) {
    return
  }
  const toast = createToast({
    title: 'Importing documents',
    text: 'Reading your file...',
    ttl: 0,
    icon: 'fluent:spinner-ios-16-filled',
    iconClasses: 'animate-spin',
  })
  await handle(async () => {
    const documents = await readFileAsText(self.file)
    toast.update({ text: 'Uploading documents...' })
    let enqueuedTask: EnqueuedTask
    const options: RawDocumentAdditionOptions = {}
    if (self.primaryKey) options.primaryKey = self.primaryKey
    if (self.contentType === 'text/csv' && self.csvDelimiter) options.csvDelimiter = self.csvDelimiter
    if (self.skipCreation) options.skipCreation = true
    if (self.customMetadata) options.customMetadata = self.customMetadata
    try {
      enqueuedTask = await match(self.updateMode, [
        ['replace', () => client.index(props.indexUid).addDocumentsFromString(documents, self.contentType, options)],
        ['update', () => client.index(props.indexUid).updateDocumentsFromString(documents, self.contentType, options)],
      ])
    } catch (e) {
      toast.destroy()
      throw e
    }

    const task = await client.tasks.waitForTask(enqueuedTask.taskUid, {
      timeout: 3600 * 1000,
    })
    toast.update({
      ttl: 5000,
      text: match(task.status, [
        ['succeeded', 'Done.'],
        ['canceled', 'Task was canceled.'],
        [match.default, 'Task failed.'],
      ]),
      icon: match(task.status, [
        ['succeeded', 'lets-icons:check-fill'],
        [match.default, 'clarity:error-solid'],
      ]),
      iconClasses: match(task.status, [
        ['succeeded', 'text-green-600'],
        [match.default, 'text-red-600'],
      ]),
    })

    if ('succeeded' === task.status) {
      await promiseTimeout(1000)
      navigateTo(`/indexes/${props.indexUid}/documents`)
    }

    if (task.error?.message) {
      self.error = new Error(task.error.message)
    }
  })
}

const { contentType, file, primaryKey, csvDelimiter, skipCreation, customMetadata } = toRefs(self)
useHead({
  title: `${'Import documents'} - ${props.indexUid}`,
})
</script>
