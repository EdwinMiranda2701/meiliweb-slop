<template>
  <section class="space-y-5">
    <div>
      <h3 class="text-xl font-semibold">Fields metadata</h3>
      <p class="mt-1 text-sm text-gray-600">
        Inspect how each field participates in index settings. This page is read-only.
      </p>
    </div>

    <div class="space-y-4 rounded-xl border border-gray-200 bg-white p-4 shadow-xs">
      <div>
        <Label for="field-pattern">Field name pattern</Label>
        <input id="field-pattern" v-model="pattern" class="form-input mt-1 w-full" placeholder="*description*" />
        <p class="mt-1 text-xs text-gray-500">
          Meilisearch glob syntax is used verbatim, for example
          <code>title</code>
          ,
          <code>product_*</code>
          , or
          <code>*description*</code>
          .
        </p>
      </div>
      <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <div v-for="filter of filters" :key="filter.key">
          <Label :for="`field-filter-${filter.key}`">{{ filter.label }}</Label>
          <Select :id="`field-filter-${filter.key}`" v-model="states[filter.key]" class="mt-1 w-full">
            <option value="any">Any</option>
            <option value="enabled">Enabled</option>
            <option value="disabled">Disabled</option>
          </Select>
        </div>
      </div>
    </div>

    <Alert v-if="state === 'forbidden'" theme="warning" title="Fields metadata is forbidden">
      This key needs
      <code>fields.post</code>
      to inspect field metadata.
    </Alert>
    <Alert v-else-if="state === 'unavailable'" theme="warning" title="Fields metadata is unavailable">
      This server does not expose the fields metadata endpoint.
    </Alert>
    <Alert v-else-if="error" dismissable theme="danger" title="Fields could not be loaded" @close="error = null">
      {{ error.message }}
    </Alert>
    <p v-if="loading" class="py-8 text-center text-sm text-gray-500" aria-live="polite">Loading fields…</p>
    <EmptyState
      v-else-if="state === 'ready' && fields.length === 0"
      icon="heroicons:magnifying-glass"
      title="No fields match these filters" />

    <Table v-else-if="state === 'ready'" :items="fields" :keys="columns" horizontal-scroll>
      <template #default="{ item }">
        <td class="font-medium text-gray-900">{{ item.name }}</td>
        <td>{{ capability(item.displayed) }}</td>
        <td>{{ capability(item.searchable) }}</td>
        <td>
          <template v-if="item.filterable">
            <div>{{ capability(item.filterable) }}</div>
            <dl v-if="item.filterable.enabled" class="mt-1 grid grid-cols-2 gap-x-2 text-xs text-gray-500">
              <dt>facetSearch</dt>
              <dd>{{ booleanLabel(item.filterable.facetSearch) }}</dd>
              <dt>equality</dt>
              <dd>{{ booleanLabel(item.filterable.equality) }}</dd>
              <dt>comparison</dt>
              <dd>{{ booleanLabel(item.filterable.comparison) }}</dd>
              <dt>sortBy</dt>
              <dd>{{ item.filterable.sortBy ?? '—' }}</dd>
            </dl>
          </template>
          <span v-else>—</span>
        </td>
        <td>{{ capability(item.sortable) }}</td>
        <td>{{ capability(item.distinct) }}</td>
        <td>
          {{ capability(item.rankingRule) }}
          <span v-if="item.rankingRule?.order">({{ item.rankingRule.order }})</span>
        </td>
        <td>{{ item.localized?.locales?.join(', ') || '—' }}</td>
      </template>
    </Table>

    <div v-if="state === 'ready'" class="flex flex-wrap items-center justify-between gap-4">
      <PageSize v-model="itemsPerPage" />
      <Pagination
        :current-page="currentPage"
        :last-page="lastPage"
        :previous-page="previousPage"
        :next-page="nextPage"
        @update:page="offset = getPageOffset($event)" />
    </div>
  </section>
</template>

<script setup lang="ts">
import type { FieldsQuery, FieldsResults, IndexField } from 'meilisearch'
import { useDebounceFn } from '@vueuse/core'
import { useMeiliClient, usePagination } from '~/composables'
import Label from '~/components/layout/forms/Label.vue'
import Select from '~/components/layout/forms/Select.vue'
import Alert from '~/components/layout/Alert.vue'
import EmptyState from '~/components/layout/EmptyState.vue'
import Table from '~/components/layout/tables/Table.vue'
import PageSize from '~/components/layout/pagination/PageSize.vue'
import Pagination from '~/components/layout/pagination/Pagination.vue'

const props = defineProps<{ indexUid: string }>()
type FilterKey = 'displayed' | 'searchable' | 'filterable' | 'sortable' | 'distinct' | 'rankingRule'
type TriState = 'any' | 'enabled' | 'disabled'
const filters: Array<{ key: FilterKey; label: string }> = [
  { key: 'displayed', label: 'Displayed' },
  { key: 'searchable', label: 'Searchable' },
  { key: 'filterable', label: 'Filterable' },
  { key: 'sortable', label: 'Sortable' },
  { key: 'distinct', label: 'Distinct' },
  { key: 'rankingRule', label: 'Ranking rule' },
]
const states = reactive<Record<FilterKey, TriState>>({
  displayed: 'any',
  searchable: 'any',
  filterable: 'any',
  sortable: 'any',
  distinct: 'any',
  rankingRule: 'any',
})
const columns = ['Name', 'Displayed', 'Searchable', 'Filterable', 'Sortable', 'Distinct', 'Ranking rule', 'Locales']
const pattern = ref('')
const itemsPerPage = ref(20)
const { offset, totalItems, currentPage, previousPage, nextPage, lastPage, getPageOffset } = usePagination(itemsPerPage)
const fields = ref<IndexField[]>([])
const loading = ref(false)
const error = ref<Error | null>(null)
const state = ref<'ready' | 'forbidden' | 'unavailable'>('ready')
const index = useMeiliClient().index(props.indexUid)
let generation = 0
let controller: AbortController | null = null

const buildQuery = (): FieldsQuery => {
  const filter: NonNullable<FieldsQuery['filter']> = {}
  const trimmedPattern = pattern.value.trim()
  if (trimmedPattern) filter.attributePatterns = [trimmedPattern]
  for (const { key } of filters) if ('any' !== states[key]) filter[key] = 'enabled' === states[key]
  const query: FieldsQuery = { offset: offset.value, limit: itemsPerPage.value }
  if (Object.keys(filter).length) query.filter = filter
  return query
}
const statusCode = (value: unknown) => {
  const candidate = value as { status?: number; response?: { status?: number }; cause?: { status?: number } }
  return candidate?.status ?? candidate?.response?.status ?? candidate?.cause?.status
}
const loadFields = async () => {
  const current = ++generation
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  try {
    const response: FieldsResults = await index.getFields(buildQuery(), { signal: controller.signal })
    if (current !== generation) return
    fields.value = response.results
    totalItems.value = response.total
    state.value = 'ready'
    error.value = null
  } catch (caught) {
    if (current !== generation || (caught instanceof Error && 'AbortError' === caught.name)) return
    const status = statusCode(caught)
    state.value = 403 === status ? 'forbidden' : 404 === status ? 'unavailable' : 'ready'
    fields.value = []
    totalItems.value = 0
    error.value = 403 === status || 404 === status ? null : caught instanceof Error ? caught : new Error(String(caught))
  } finally {
    if (current === generation) loading.value = false
  }
}
const debouncedLoad = useDebounceFn(loadFields, 150, { maxWait: 500 })
watch(
  [pattern, () => Object.values(states)],
  () => {
    offset.value = 0
    void debouncedLoad()
  },
  { deep: true },
)
watch(itemsPerPage, () => {
  offset.value = 0
  void debouncedLoad()
})
watch(offset, () => void debouncedLoad())
await loadFields()
onBeforeUnmount(() => controller?.abort())
const capability = (value?: { enabled: boolean }) => (value ? (value.enabled ? 'Enabled' : 'Disabled') : '—')
const booleanLabel = (value?: boolean) => (undefined === value ? '—' : value ? 'Yes' : 'No')
useHead({ title: `Fields metadata - ${props.indexUid}` })
</script>
