<template>
  <Layout :title="humanizeString(index.uid)" :subtitle="subtitle">
    <SlideOver v-model:open="filterPanelOpen" no-padding title="Search options">
      <FilterPanel
        v-model:applied-sort="appliedSort"
        v-model:facets="facets"
        v-model:applied-filters="appliedFilters"
        v-model:search-mode="searchMode"
        v-model:search-embedder="searchEmbedder"
        v-model:semantic-ratio="semanticRatio"
        v-model:matching-strategy="matchingStrategy"
        v-model:attributes-to-search-on="attributesToSearchOn"
        v-model:attributes-to-retrieve="attributesToRetrieve"
        v-model:show-ranking-score="showRankingScore"
        v-model:show-ranking-score-details="showRankingScoreDetails"
        v-model:show-performance-details="showPerformanceDetails"
        v-model:raw-filter="rawFilter"
        v-model:ranking-score-threshold="rankingScoreThreshold"
        v-model:distinct-override="distinctOverride"
        :client="searchClient"
        :index-uid="index.uid"
        :sortable-attributes="sortableAttributes"
        :filterable-attributes="facetSearchableAttributes"
        :searchable-attributes="availableSearchableAttributes"
        :displayed-attributes="availableDisplayedAttributes"
        :compatible-embedders="compatibleEmbedders"
        :all-embedder-names="allEmbedderNames"
        :embedder-inspection-failed="embedderInspectionFailed"
        :embedder-inspection-pending="embedderInspectionPending"
        :schema-inspection-failed="schemaInspectionFailed" />
    </SlideOver>

    <template #actions>
      <div
        v-if="tenant.tenantToken"
        class="inline-flex items-center gap-1 rounded-lg border-0 border-gray-200 px-4 py-2">
        <span class="font-medium text-gray-600">Tenant preview</span>
        <Button v-tippy="'Clear tenant token'" no-padding no-border no-rounded @click="tenant.clearTenantToken()">
          <Icon name="uil:times" class="text-primary-600 size-6" />
        </Button>
      </div>
      <SearchInput v-model="searchTerms" class="grow lg:w-80" />
      <span v-if="refreshing" class="text-xs text-gray-500" aria-live="polite">Refreshing…</span>
      <button v-tippy="'View as documents'" aria-label="View as documents" @click="viewMode = 'documents'">
        <Icon
          name="fa-solid:id-card"
          :class="['documents' === viewMode ? 'text-primary-700' : 'text-gray-600 hover:text-gray-800', 'size-6']" />
      </button>
      <button v-tippy="'View as data table'" aria-label="View as data table" type="button" @click="viewMode = 'table'">
        <Icon
          name="nimbus:list"
          :class="['table' === viewMode ? 'text-primary-700' : 'text-gray-600 hover:text-gray-800', 'size-6']" />
      </button>
      <button
        v-if="hasGeoDocuments"
        v-tippy="'View as map'"
        aria-label="View as map"
        type="button"
        @click="viewMode = 'map'">
        <Icon
          name="gis:poi-map"
          :class="['map' === viewMode ? 'text-primary-700' : 'text-gray-600 hover:text-gray-800', 'size-6']" />
      </button>
      <button v-tippy="'Open search options'" aria-label="Open search options" @click="filterPanelOpen = true">
        <Icon
          name="ph:funnel-fill"
          class="size-6"
          :class="hasCustomOptions ? 'text-primary-600 hover:text-primary-800' : 'text-gray-600 hover:text-gray-800'" />
      </button>
    </template>
    <template #title-actions>
      <RouterLink :to="`/indexes/${index.uid}/settings`" v-tippy="'Go to Index Settings'">
        <Icon name="heroicons-outline:cog" />
      </RouterLink>
    </template>

    <Alert v-if="searchError" dismissable theme="danger" title="Search failed" class="mb-4" @close="searchError = null">
      {{ searchError.message }}
    </Alert>
    <Alert
      v-if="primaryKey && !availableDisplayedAttributes.includes(primaryKey)"
      theme="warning"
      class="mb-4"
      title="Primary key is hidden">
      Custom retrieval cannot expose the hidden primary key. Stable row fallbacks will be used.
    </Alert>

    <DocumentsEmptyState
      v-if="!refreshing && 0 === estimatedTotalHits"
      :index-uid="index.uid"
      :request-has-filters="requestHasFilters" />
    <MainComponent
      v-else-if="hits.length > 0"
      :index-uid="index.uid"
      :documents="hits"
      :primary-key="primaryKey"
      :applied-filters="appliedFilters"
      :can-filter-geo-documents="canFilterGeoDocuments"
      :fields="visibleFields"
      :request-generation="acceptedGeneration"
      :show-score="showRankingScore" />

    <template #footer>
      <DocumentsFooter
        v-model:offset="offset"
        v-model:items-per-page="itemsPerPage"
        :current-page="currentPage"
        :last-page="lastPage"
        :previous-page="previousPage"
        :next-page="nextPage"
        :nb-total-items="estimatedTotalHits"
        :processing-time-ms="processingTimeMs"
        :performance-details="performanceDetails" />
    </template>
  </Layout>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { useDebounceFn } from '@vueuse/core'
import humanizeString from 'humanize-string'
import type { Component } from 'vue'
import type { Embedders, SearchParams, SearchResponse } from 'meilisearch'
import { useIndexLocalSettings, useMeiliClient, useMultiTenancy, usePagination } from '~/composables'
import {
  contentKeys,
  formatMessage,
  getFacetSearchableAttributePatterns,
  getFilterableAttributePatterns,
  isTextSearchCapableEmbedder,
  tryOrThrow,
} from '~/utils'
import SlideOver from '~/components/layout/SlideOver.vue'
import FilterPanel from '~/components/documents/FilterPanel.vue'
import { AppliedFilters } from '~/utils/applied-filters'
import SearchInput from '~/components/layout/forms/SearchInput.vue'
import DocumentsAsCards from '~/components/documents/DocumentsAsCards.vue'
import DocumentsAsTable from '~/components/documents/DocumentsAsTable.vue'
import DocumentsAsMap from '~/components/documents/DocumentsAsMap.vue'
import Button from '~/components/layout/forms/Button.vue'
import Alert from '~/components/layout/Alert.vue'

const route = useRoute()
const indexUid = route.params.indexUid as string
const meili = useMeiliClient()
const tenant = useMultiTenancy()
const searchClient = computed(() => (tenant.tenantToken ? useMeiliClient(tenant.tenantToken as string) : meili))
const { formatDate } = useDateFormatter()
const index = await tryOrThrow(() => meili.getIndex(indexUid))
const [primaryKeyResult, filterableResult, sortableResult, stats] = await Promise.all([
  index.fetchPrimaryKey(),
  index.getFilterableAttributes(),
  index.getSortableAttributes(),
  index.getStats(),
])
const primaryKey = primaryKeyResult ?? ''
const filterableAttributes = getFilterableAttributePatterns(filterableResult)
const facetSearchableAttributes = getFacetSearchableAttributePatterns(filterableResult)
const sortableAttributes = sortableResult ?? []
const allFields = Object.keys(stats.fieldDistribution ?? {})

const embeddersRequest = index.getEmbedders().then(
  (value) => ({ status: 'fulfilled' as const, value }),
  (reason: unknown) => ({ status: 'rejected' as const, reason }),
)
const [searchableSettled, displayedSettled] = await Promise.allSettled([
  index.getSearchableAttributes(),
  index.getDisplayedAttributes(),
])
const resolveAttributes = (result: PromiseSettledResult<string[] | null>) =>
  'fulfilled' === result.status ? ((result.value ?? ['*']).includes('*') ? allFields : (result.value ?? [])) : []
const availableSearchableAttributes = resolveAttributes(searchableSettled)
const availableDisplayedAttributes = resolveAttributes(displayedSettled)
const schemaInspectionFailed = 'rejected' === searchableSettled.status || 'rejected' === displayedSettled.status
const embedderInspectionFailed = ref(false)
const embedderInspectionPending = ref(true)
const compatibleEmbedders = ref<string[]>([])
const allEmbedderNames = ref<string[]>([])

const local = useIndexLocalSettings(index.uid, {
  searchable: 'fulfilled' === searchableSettled.status ? availableSearchableAttributes : undefined,
  displayed: 'fulfilled' === displayedSettled.status ? availableDisplayedAttributes : undefined,
})
const {
  appliedSort,
  facets,
  itemsPerPage,
  viewMode,
  searchMode,
  searchEmbedder,
  semanticRatio,
  matchingStrategy,
  attributesToSearchOn,
  attributesToRetrieve,
  showRankingScore,
  showRankingScoreDetails,
  showPerformanceDetails,
} = local
if (showRankingScoreDetails.value) showRankingScore.value = true
if (
  primaryKey &&
  availableDisplayedAttributes.includes(primaryKey) &&
  attributesToRetrieve.value.length &&
  !attributesToRetrieve.value.includes(primaryKey)
)
  attributesToRetrieve.value = [primaryKey, ...attributesToRetrieve.value]

const filterPanelOpen = ref(false)
const appliedFilters = reactive(new AppliedFilters()) as AppliedFilters
const rawFilter = ref('')
const rankingScoreThreshold = ref<number | null>(null)
const distinctOverride = ref('')
const searchTerms = ref('')
const { offset, totalItems, currentPage, previousPage, nextPage, lastPage } = usePagination(itemsPerPage)
const hits = ref<Array<Record<string, unknown>>>([])
const estimatedTotalHits = ref(0)
const processingTimeMs = ref(0)
const performanceDetails = ref<Record<string, unknown> | undefined>()
const searchError = ref<Error | null>(null)
const refreshing = ref(false)
const acceptedGeneration = ref(0)
let requestGeneration = 0
let abortController: AbortController | null = null
let searchReady = false

const buildSearchParams = (): SearchParams => {
  const params: SearchParams = { limit: itemsPerPage.value, offset: offset.value }
  if (appliedSort.value.length) params.sort = [...appliedSort.value]
  const facetFilter = `${appliedFilters}`.trim()
  const manualFilter = rawFilter.value.trim()
  if (facetFilter && manualFilter) params.filter = `(${facetFilter}) AND (${manualFilter})`
  else if (facetFilter || manualFilter) params.filter = facetFilter || manualFilter
  if (facets.value.length) params.facets = [...facets.value]
  if ('last' !== matchingStrategy.value) params.matchingStrategy = matchingStrategy.value
  if (attributesToSearchOn.value.length) params.attributesToSearchOn = [...attributesToSearchOn.value]
  if (attributesToRetrieve.value.length) params.attributesToRetrieve = [...attributesToRetrieve.value]
  if (rankingScoreThreshold.value !== null) params.rankingScoreThreshold = rankingScoreThreshold.value
  if (distinctOverride.value.trim()) params.distinct = distinctOverride.value.trim()
  if (showRankingScore.value) params.showRankingScore = true
  if (showRankingScoreDetails.value) params.showRankingScoreDetails = true
  if (showPerformanceDetails.value) params.showPerformanceDetails = true
  if (
    'keyword' !== searchMode.value &&
    searchEmbedder.value &&
    compatibleEmbedders.value.includes(searchEmbedder.value)
  )
    params.hybrid = {
      embedder: searchEmbedder.value,
      semanticRatio: 'semantic' === searchMode.value ? 1 : semanticRatio.value,
    }
  return params
}

const runSearch = async () => {
  const generation = ++requestGeneration
  abortController?.abort()
  abortController = new AbortController()
  refreshing.value = true
  try {
    const response: SearchResponse<Record<string, unknown>> = await searchClient.value
      .index(index.uid)
      .search(searchTerms.value || null, buildSearchParams(), { signal: abortController.signal })
    if (generation !== requestGeneration) return
    hits.value = response.hits
    estimatedTotalHits.value = response.estimatedTotalHits ?? response.totalHits ?? 0
    totalItems.value = estimatedTotalHits.value
    processingTimeMs.value = response.processingTimeMs
    performanceDetails.value = response.performanceDetails
    acceptedGeneration.value = generation
    searchError.value = null
  } catch (error) {
    if (
      generation !== requestGeneration ||
      (error instanceof DOMException && 'AbortError' === error.name) ||
      (error instanceof Error && 'AbortError' === error.name)
    )
      return
    searchError.value = error instanceof Error ? error : new Error(String(error))
    if (0 === acceptedGeneration.value) {
      hits.value = []
      estimatedTotalHits.value = 0
      totalItems.value = 0
      performanceDetails.value = undefined
    }
  } finally {
    if (generation === requestGeneration) refreshing.value = false
  }
}
const debouncedSearch = useDebounceFn(runSearch, 150, { maxWait: 500 })
const resetAndSearch = () => {
  if (!searchReady) return
  offset.value = 0
  void debouncedSearch()
}
watch(
  [
    searchTerms,
    appliedSort,
    facets,
    matchingStrategy,
    attributesToSearchOn,
    attributesToRetrieve,
    showRankingScore,
    showRankingScoreDetails,
    showPerformanceDetails,
    rawFilter,
    rankingScoreThreshold,
    distinctOverride,
    searchMode,
  ],
  resetAndSearch,
  { deep: true },
)
watch(searchEmbedder, () => {
  if ('keyword' !== searchMode.value) resetAndSearch()
})
watch(semanticRatio, () => {
  if ('hybrid' === searchMode.value) resetAndSearch()
})
watch(appliedFilters, resetAndSearch, { deep: true })
watch(itemsPerPage, resetAndSearch)
watch(offset, () => void debouncedSearch())
watch(searchClient, resetAndSearch)
watch(showRankingScoreDetails, (enabled) => {
  if (enabled) showRankingScore.value = true
})
watch(showRankingScore, (enabled) => {
  if (!enabled) showRankingScoreDetails.value = false
})
watch(
  attributesToRetrieve,
  (attributes) => {
    if (
      primaryKey &&
      availableDisplayedAttributes.includes(primaryKey) &&
      attributes.length &&
      !attributes.includes(primaryKey)
    )
      attributesToRetrieve.value = [primaryKey, ...attributes]
  },
  { deep: true },
)
const inspectEmbedders = async () => {
  try {
    const result = await embeddersRequest
    if ('rejected' === result.status) throw result.reason
    const embedders: Embedders = result.value
    allEmbedderNames.value = Object.entries(embedders ?? {})
      .filter(([, value]) => value !== null)
      .map(([name]) => name)
      .sort((a, b) => a.localeCompare(b))
    compatibleEmbedders.value = Object.entries(embedders ?? {})
      .filter(([, value]) => isTextSearchCapableEmbedder(value))
      .map(([name]) => name)
      .sort((a, b) => a.localeCompare(b))
    if (!searchEmbedder.value || !compatibleEmbedders.value.includes(searchEmbedder.value))
      searchEmbedder.value = compatibleEmbedders.value[0] ?? null
    if (0 === compatibleEmbedders.value.length) searchMode.value = 'keyword'
  } catch {
    embedderInspectionFailed.value = true
    searchMode.value = 'keyword'
    searchEmbedder.value = null
  } finally {
    embedderInspectionPending.value = false
  }
}
if ('keyword' === searchMode.value) {
  searchReady = true
  await runSearch()
  void inspectEmbedders()
} else {
  await inspectEmbedders()
  searchReady = true
  await runSearch()
}
onBeforeUnmount(() => abortController?.abort())

const actualContentKeys = computed(() => [...new Set(hits.value.flatMap(contentKeys))])
const visibleFields = computed(() =>
  attributesToRetrieve.value.length
    ? attributesToRetrieve.value.filter((field) => actualContentKeys.value.includes(field))
    : actualContentKeys.value,
)
const hasGeoDocuments = computed(() => allFields.includes('_geo'))
const canFilterGeoDocuments = computed(() => filterableAttributes.includes('_geo'))
const documentViews: Record<'documents' | 'table' | 'map', Component> = {
  documents: DocumentsAsCards,
  table: DocumentsAsTable,
  map: DocumentsAsMap,
}
const MainComponent = computed(() => documentViews[viewMode.value])
const requestHasFilters = computed(() => Boolean(searchTerms.value || `${appliedFilters}` || rawFilter.value.trim()))
const hasCustomOptions = computed(() =>
  Boolean(
    appliedFilters.length ||
    rawFilter.value.trim() ||
    rankingScoreThreshold.value !== null ||
    distinctOverride.value.trim() ||
    appliedSort.value.length ||
    facets.value.length ||
    'keyword' !== searchMode.value ||
    'last' !== matchingStrategy.value ||
    attributesToSearchOn.value.length ||
    attributesToRetrieve.value.length ||
    showRankingScore.value ||
    showPerformanceDetails.value,
  ),
)
const subtitle = computed(
  () =>
    `${stats.numberOfDocuments} ${1 === stats.numberOfDocuments ? 'document' : 'documents'} - ${formatMessage('Last updated: {updatedAt}', { updatedAt: formatDate(index.updatedAt ?? null, { displayTimeZone: true }) })}`,
)
useHead({ title: `Documents - ${index.uid}` })
</script>
