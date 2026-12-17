<template>
  <form class="space-y-5" @reset.prevent="reset()" @submit.prevent="submit()">
    <h3 class="inline-flex w-full items-start justify-between">
      <span class="inline-flex flex-col gap-1">
        <span class="text-xl font-semibold">Faceting</span>
        <span class="text-sm text-gray-600">
          Configure the maximum number of values returned per facet and how facet values are sorted.
        </span>
      </span>
      <DocumentationLink href="https://www.meilisearch.com/docs/reference/api/settings/update-faceting" />
    </h3>

    <Alert v-if="error" dismissable theme="danger" @close="error = null">
      {{ error }}
    </Alert>

    <UniqueId as="section" v-slot="{ id }" class="space-y-1.5 rounded-xl border border-gray-200 bg-white p-4 shadow-xs">
      <Label :for="id">Max values per facet</Label>
      <input :id v-model.number="maxValuesPerFacet" type="number" min="1" class="form-input w-full max-w-xs text-sm" />
      <p class="text-xs text-gray-500">Default is 100. Higher values increase facet computation cost.</p>
    </UniqueId>

    <section class="space-y-3 rounded-xl border border-gray-200 bg-white p-4 shadow-xs">
      <div>
        <h4 class="font-medium text-gray-900">Sort facet values by</h4>
        <p class="mt-0.5 text-xs text-gray-500">
          Use
          <code>*</code>
          as the fallback for all facets, or target specific attributes.
          <code>sampledCount</code>
          (Meilisearch v1.56+) samples values for faster top-facet sorting on large indexes.
        </p>
      </div>

      <div class="overflow-hidden rounded-lg border border-gray-200">
        <table class="min-w-full divide-y divide-gray-200 text-sm">
          <thead class="bg-gray-50">
            <tr>
              <th class="py-2 pr-2 pl-4 text-left font-medium text-gray-700">Attribute</th>
              <th class="px-2 py-2 text-left font-medium text-gray-700">Sort order</th>
              <th class="py-2 pr-4 pl-2 text-right font-medium text-gray-700"></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100 bg-white">
            <tr v-for="(row, i) in sortRows" :key="row.id" class="group">
              <td class="py-1.5 pr-2 pl-4">
                <input
                  v-model="row.attribute"
                  type="text"
                  class="form-input w-full text-sm"
                  placeholder="* or attribute name" />
              </td>
              <td class="px-2 py-1.5">
                <Select v-model="row.order" class="w-full text-sm">
                  <option value="alpha">alpha (alphabetical)</option>
                  <option value="count">count (exact document count)</option>
                  <option v-if="satisfiesVersion('^1.56') || row.order === 'sampledCount'" value="sampledCount">
                    sampledCount (sampled count, faster)
                  </option>
                </Select>
              </td>
              <td class="py-1.5 pr-4 pl-2 text-right">
                <button
                  type="button"
                  aria-label="Remove facet sort rule"
                  class="text-gray-400 hover:text-red-600"
                  @click="sortRows.splice(i, 1)">
                  <Icon name="mdi:close" />
                </button>
              </td>
            </tr>
            <tr v-if="sortRows.length === 0">
              <td colspan="3" class="px-4 py-4 text-center text-sm text-gray-400 italic">
                Using Meilisearch default sorting
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <Button type="button" theme="secondary" icon="mdi:plus" size="small" @click="addSortRow()">Add sort rule</Button>
    </section>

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
import type { FacetOrder, Faceting, Task } from 'meilisearch'
import { ulid } from 'ulid'
import Alert from '~/components/layout/Alert.vue'
import DocumentationLink from '~/components/layout/DocumentationLink.vue'
import Button from '~/components/layout/forms/Button.vue'
import Buttons from '~/components/layout/forms/Buttons.vue'
import Label from '~/components/layout/forms/Label.vue'
import Select from '~/components/layout/forms/Select.vue'
import UniqueId from '~/components/UniqueId.vue'
import { TaskError, useFormSubmit, useMeiliClient, useTask } from '~/composables'
import { TOAST_FAILURE, TOAST_PLEASEWAIT, TOAST_SUCCESS, useConfirmationDialog, useToasts, useVersion } from '~/stores'

type Props = { indexUid: string }
type SortRow = { id: string; attribute: string; order: FacetOrder }

const props = defineProps<Props>()
const meili = useMeiliClient()
const index = meili.index(props.indexUid)
const { satisfiesVersion } = useVersion()
const processTask = useTask()
const { createToast } = useToasts()
const { confirm } = useConfirmationDialog()
const { loading, error, handle } = useFormSubmit({
  confirm: { text: 'Do you want to update faceting settings?' },
})

const toRows = (map: Record<string, FacetOrder> | null | undefined): SortRow[] =>
  Object.entries(map ?? {}).map(([attribute, order]) => ({ id: ulid(), attribute, order }))

const buildPayload = (max: number | null, rows: SortRow[]): Faceting => ({
  maxValuesPerFacet: Number.isFinite(max) && max !== null && max > 0 ? max : null,
  sortFacetValuesBy: Object.fromEntries(
    rows.map((row) => [row.attribute.trim(), row.order] as const).filter(([attribute]) => attribute.length > 0),
  ),
})

const initial = await index.getFaceting()
const savedMax = ref<number | null>(initial.maxValuesPerFacet ?? 100)
const savedSort = ref<Record<string, FacetOrder>>(initial.sortFacetValuesBy ?? { '*': 'alpha' })

const maxValuesPerFacet = ref<number | null>(savedMax.value)
const sortRows = ref<SortRow[]>(toRows(savedSort.value))

const serialized = (max: number | null, rows: SortRow[]) =>
  JSON.stringify({
    maxValuesPerFacet: Number.isFinite(max) && max !== null && max > 0 ? max : null,
    sortRows: rows.map((row) => [row.attribute.trim(), row.order]),
  })
const modified = computed(
  () => serialized(maxValuesPerFacet.value, sortRows.value) !== serialized(savedMax.value, toRows(savedSort.value)),
)

const addSortRow = () => sortRows.value.push({ id: ulid(), attribute: '', order: 'alpha' })

const reset = () => {
  error.value = null
  maxValuesPerFacet.value = savedMax.value
  sortRows.value = toRows(savedSort.value)
}

const syncFromServer = async () => {
  const fresh = await index.getFaceting()
  savedMax.value = fresh.maxValuesPerFacet ?? 100
  savedSort.value = fresh.sortFacetValuesBy ?? { '*': 'alpha' }
  reset()
}

const submit = async () => {
  error.value = null
  const seenAttributes = new Set<string>()
  for (const row of sortRows.value) {
    const attribute = row.attribute.trim()
    if (!attribute) {
      error.value = new Error('Every facet sort rule must specify an attribute name or "*".')
      return
    }
    if (seenAttributes.has(attribute)) {
      error.value = new Error(`Duplicate facet sort rule for "${attribute}".`)
      return
    }
    seenAttributes.add(attribute)
  }

  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    immediate: false,
    title: 'Updating faceting settings...',
  })
  await handle(async () => {
    toast.spawn()
    const payload = buildPayload(maxValuesPerFacet.value, sortRows.value)
    await processTask(() => index.updateFaceting(payload), {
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
  if (!(await confirm({ text: 'Reset faceting settings to Meilisearch defaults?' }))) return
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    title: 'Resetting faceting settings...',
  })
  await processTask(() => index.resetFaceting(), {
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

useHead({ title: `Faceting - ${props.indexUid}` })
</script>
