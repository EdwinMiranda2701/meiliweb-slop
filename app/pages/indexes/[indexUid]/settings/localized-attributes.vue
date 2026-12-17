<template>
  <form class="space-y-4" @reset.prevent="reset()" @submit.prevent="submit()">
    <h3 class="inline-flex w-full items-start justify-between">
      <span class="inline-flex flex-col gap-1">
        <span class="text-xl font-semibold">Localized attributes</span>
        <span class="text-sm text-gray-600">
          Specify ISO 639-3 locales for attribute patterns so Meilisearch uses the right tokenizer per language.
        </span>
      </span>
      <DocumentationLink href="https://www.meilisearch.com/docs/reference/api/settings/update-localized-attributes" />
    </h3>

    <Alert v-if="error" dismissable theme="danger" @close="error = null">
      {{ error }}
    </Alert>

    <div class="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xs">
      <table class="min-w-full divide-y divide-gray-200 text-sm">
        <thead class="bg-gray-50">
          <tr>
            <th class="py-2 pr-2 pl-4 text-left font-medium text-gray-700">Attribute patterns (comma-separated)</th>
            <th class="px-2 py-2 text-left font-medium text-gray-700">Locales (comma-separated)</th>
            <th class="py-2 pr-4 pl-2 text-right font-medium text-gray-700"></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 bg-white">
          <tr v-for="(row, i) in rows" :key="row.id">
            <td class="py-1.5 pr-2 pl-4">
              <input
                v-model="row.patterns"
                type="text"
                class="form-input w-full text-sm"
                placeholder="e.g. title_jp, description_*" />
            </td>
            <td class="px-2 py-1.5">
              <input v-model="row.locales" type="text" class="form-input w-full text-sm" placeholder="e.g. jpn, eng" />
            </td>
            <td class="py-1.5 pr-4 pl-2 text-right">
              <button
                type="button"
                aria-label="Remove localized attribute rule"
                class="text-gray-400 hover:text-red-600"
                @click="rows.splice(i, 1)">
                <Icon name="mdi:close" />
              </button>
            </td>
          </tr>
          <tr v-if="rows.length === 0">
            <td colspan="3" class="px-4 py-4 text-center text-sm text-gray-400 italic">
              No localized attribute rules configured (automatic language detection applies)
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <Button type="button" theme="secondary" icon="mdi:plus" size="small" @click="addRow()">Add rule</Button>

    <footer class="flex flex-col items-center justify-between gap-2 sm:flex-row">
      <Button type="button" theme="secondary" icon="mdi:bin" :disabled="loading" @click="resetToDefaults()">
        Reset to defaults
      </Button>
      <Buttons>
        <Button type="reset" :disabled="!modified || loading" />
        <Button type="submit" :disabled="!modified || loading" :loading="loading" />
      </Buttons>
    </footer>
  </form>
</template>

<script setup lang="ts">
import type { LocalizedAttribute, LocalizedAttributes, Task } from 'meilisearch'
import { ulid } from 'ulid'
import Alert from '~/components/layout/Alert.vue'
import DocumentationLink from '~/components/layout/DocumentationLink.vue'
import Button from '~/components/layout/forms/Button.vue'
import Buttons from '~/components/layout/forms/Buttons.vue'
import { TaskError, useFormSubmit, useMeiliClient, useTask } from '~/composables'
import { TOAST_FAILURE, TOAST_PLEASEWAIT, TOAST_SUCCESS, useConfirmationDialog, useToasts } from '~/stores'

type Props = { indexUid: string }
type LocalizedRow = { id: string; patterns: string; locales: string }

const props = defineProps<Props>()
const meili = useMeiliClient()
const index = meili.index(props.indexUid)
const processTask = useTask()
const { createToast } = useToasts()
const { confirm } = useConfirmationDialog()
const { loading, error, handle } = useFormSubmit({
  confirm: { text: 'Do you want to update localized attributes?' },
})

const splitCsv = (value: string) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)

const toRows = (rules: LocalizedAttributes): LocalizedRow[] =>
  (rules ?? []).map((rule) => ({
    id: ulid(),
    patterns: rule.attributePatterns.join(', '),
    locales: rule.locales.join(', '),
  }))

const parseRows = (items: LocalizedRow[]): LocalizedAttribute[] =>
  items.map((row) => ({
    attributePatterns: splitCsv(row.patterns),
    locales: splitCsv(row.locales),
  }))

const savedRules = ref<LocalizedAttribute[]>((await index.getLocalizedAttributes()) ?? [])
const rows = ref<LocalizedRow[]>(toRows(savedRules.value))

const modified = computed(() => JSON.stringify(parseRows(rows.value)) !== JSON.stringify(savedRules.value))
const addRow = () => rows.value.push({ id: ulid(), patterns: '', locales: '' })
const reset = () => {
  error.value = null
  rows.value = toRows(savedRules.value)
}

const syncFromServer = async () => {
  savedRules.value = (await index.getLocalizedAttributes()) ?? []
  reset()
}

const submit = async () => {
  error.value = null
  const parsed = parseRows(rows.value)
  if (parsed.some((rule) => rule.attributePatterns.length === 0 || rule.locales.length === 0)) {
    error.value = new Error('Every localized attribute rule must include both attribute patterns and locales.')
    return
  }

  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    immediate: false,
    title: 'Updating localized attributes...',
  })
  await handle(async () => {
    toast.spawn()
    await processTask(() => index.updateLocalizedAttributes(parsed.length > 0 ? parsed : null), {
      onSuccess: async () => {
        toast.update({ ...TOAST_SUCCESS() })
        await syncFromServer()
      },
      onCanceled: () => toast.update({ ...TOAST_FAILURE(), text: 'Task was canceled.' }),
      onFailure: (task: Task) => {
        toast.update({ ...TOAST_FAILURE(), text: 'Task failed.' })
        error.value = task.error as TaskError
      },
    })
  })
}

const resetToDefaults = async () => {
  if (!(await confirm({ text: 'Reset localized attributes to defaults?' }))) return
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    title: 'Resetting localized attributes...',
  })
  await processTask(() => index.resetLocalizedAttributes(), {
    onSuccess: async () => {
      toast.update({ ...TOAST_SUCCESS() })
      await syncFromServer()
    },
    onCanceled: () => toast.update({ ...TOAST_FAILURE(), text: 'Task was canceled.' }),
    onFailure: (task: Task) => {
      toast.update({ ...TOAST_FAILURE(), text: 'Task failed.' })
      error.value = task.error as TaskError
    },
  })
}

useHead({ title: `Localized attributes - ${props.indexUid}` })
</script>
