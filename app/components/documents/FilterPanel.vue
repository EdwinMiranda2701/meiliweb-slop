<template>
  <div class="divide-y divide-gray-200">
    <section class="space-y-4 px-4 pb-6 sm:px-6">
      <h3 class="text-md font-medium">Search mode</h3>
      <div class="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Search mode">
        <label
          v-for="mode of searchModes"
          :key="mode.value"
          class="cursor-pointer rounded-lg border p-2 text-center text-sm"
          :class="searchMode === mode.value ? 'border-primary-500 bg-primary-50 text-primary-800' : 'border-gray-200'">
          <input
            v-model="searchMode"
            type="radio"
            class="sr-only"
            :value="mode.value"
            :disabled="mode.value !== 'keyword' && compatibleEmbedders.length === 0" />
          {{ mode.label }}
        </label>
      </div>
      <template v-if="compatibleEmbedders.length > 0">
        <Label for="search-embedder">Configured embedder</Label>
        <Select id="search-embedder" v-model="searchEmbedder" class="w-full" :disabled="searchMode === 'keyword'">
          <option v-for="embedder of compatibleEmbedders" :key="embedder" :value="embedder">{{ embedder }}</option>
        </Select>
        <div v-if="searchMode === 'hybrid'" class="space-y-3">
          <div class="flex justify-between text-sm">
            <Label for="semantic-ratio">Semantic ratio</Label>
            <output>{{ semanticRatio.toFixed(2) }}</output>
          </div>
          <input
            id="semantic-ratio"
            v-model.number="semanticRatio"
            class="accent-primary-600 w-full"
            type="range"
            min="0.01"
            max="0.99"
            step="0.01" />
        </div>
      </template>
      <p v-else-if="embedderInspectionPending" class="text-sm text-gray-500">Inspecting configured embedders…</p>
      <Alert v-else-if="embedderInspectionFailed" theme="warning" title="Embedder settings unavailable">
        This key cannot inspect embedder settings, or this server does not support them. Keyword search remains
        available.
      </Alert>
      <p v-else class="text-sm text-gray-600">
        No text-capable embedders are configured.
        <RouterLink :to="`/indexes/${indexUid}/settings/embedders`" class="text-primary-600">
          Configure embedders
        </RouterLink>
        .
      </p>
    </section>

    <section class="space-y-4 px-4 py-6 sm:px-6">
      <h3 class="text-md font-medium">Advanced search</h3>
      <div class="space-y-1">
        <Label for="matching-strategy">Matching strategy</Label>
        <Select id="matching-strategy" v-model="matchingStrategy" class="w-full">
          <option value="last">Last</option>
          <option value="all">All</option>
          <option value="frequency">Frequency</option>
        </Select>
      </div>
      <div class="space-y-1">
        <MultiCombobox
          v-model="attributesToSearchOn"
          label="Attributes to search"
          :items="searchableAttributes"
          :input-attrs="{ placeholder: attributesToSearchOn.length ? '' : 'Server default' }" />
      </div>
      <div class="space-y-1">
        <MultiCombobox
          v-model="attributesToRetrieve"
          label="Attributes to retrieve"
          :items="displayedAttributes"
          :input-attrs="{ placeholder: attributesToRetrieve.length ? '' : 'Server default' }" />
      </div>
      <p v-if="schemaInspectionFailed" class="text-sm text-amber-700">
        Some attribute settings could not be inspected. Available controls use only settings this key can read.
      </p>
      <div class="space-y-1">
        <Label for="ranking-score-threshold">Ranking score threshold</Label>
        <input
          id="ranking-score-threshold"
          v-model="rankingScoreThresholdInput"
          type="number"
          min="0"
          max="1"
          step="0.05"
          placeholder="None"
          class="form-input w-full text-sm" />
      </div>
      <div class="space-y-1">
        <Label for="distinct-override">Distinct attribute override</Label>
        <input
          id="distinct-override"
          v-model.trim="distinctOverride"
          type="text"
          placeholder="Index default"
          class="form-input w-full text-sm" />
      </div>
      <Toggle v-model="showRankingScore" label="Show ranking score" />
      <Toggle v-model="showRankingScoreDetails" label="Show ranking-score details" />
      <Toggle v-model="showPerformanceDetails" label="Show performance details" />
    </section>

    <section class="space-y-3 px-4 py-6 sm:px-6">
      <h3 class="text-md font-medium">Filter expression</h3>
      <div class="space-y-1">
        <Label for="raw-filter-expression">Meilisearch filter</Label>
        <Textarea
          id="raw-filter-expression"
          v-model="rawFilter"
          rows="2"
          class="w-full font-mono text-xs"
          placeholder="e.g. price > 10 AND _vectors EXISTS" />
      </div>
      <div v-if="vectorFilterPresets.length > 0" class="space-y-1.5">
        <p class="text-xs font-medium text-gray-500">Vector diagnostics (v1.60+)</p>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="preset of vectorFilterPresets"
            :key="preset.expression"
            type="button"
            class="rounded-md border border-gray-200 bg-gray-50 px-2 py-1 font-mono text-[11px] text-gray-700 hover:border-gray-300 hover:bg-gray-100"
            @click="applyVectorPreset(preset.expression)">
            {{ preset.label }}
          </button>
        </div>
      </div>
    </section>

    <section class="space-y-2 px-4 pb-6 sm:px-6">
      <h3 class="text-md font-medium">Sort documents</h3>
      <UniqueId v-if="sortableAttributes.length > 0" v-slot="{ id }">
        <div class="flex items-center justify-between gap-1 text-sm">
          <Label :for="id" class="text-gray-400">Sort by:</Label>
          <Select :id="id" v-model="appliedSort">
            <option :value="[]">Default</option>
            <template v-for="attribute of sortableAttributes">
              <option :value="[`${attribute}:asc`]">{{ humanizeString(attribute) }} ⬆</option>
              <option :value="[`${attribute}:desc`]">{{ humanizeString(attribute) }} ⬇</option>
            </template>
          </Select>
        </div>
      </UniqueId>
      <p v-else class="text-sm font-light text-gray-600 italic">
        Sorting is not enabled on this index. Go to
        <RouterLink :to="`/indexes/${indexUid}/settings/sortable-attributes`" class="text-primary-600">
          Settings &gt; Sortable attributes
        </RouterLink>
        to configure it.
      </p>
    </section>

    <section class="space-y-2 px-4 pt-6 pb-6 sm:px-6">
      <h3 class="text-md font-medium">Facets</h3>
      <UniqueId v-if="filterableAttributes.length > 0" v-slot="{ id }">
        <div class="space-y-1 text-sm">
          <MultiCombobox
            v-model="facets"
            :items="filterableAttributes.filter((a) => '_geo' !== a)"
            :stringify="humanizeString"
            class="block w-full"
            :input-attrs="{
              class: 'text-xs',
              placeholder: (facets?.length ?? 0) > 0 ? '' : 'Enable facets...',
            }" />
        </div>
      </UniqueId>
      <p v-else class="text-sm font-light text-gray-600 italic">
        Filtering is not enabled on this index. Go to
        <RouterLink :to="`/indexes/${indexUid}/settings/filterable-attributes`" class="text-primary-600">
          Settings &gt; Filterable attributes
        </RouterLink>
        to configure it.
      </p>
    </section>

    <section v-if="(facets as NonNullable<string[]>).length > 0" class="space-y-4 pt-6 pb-6">
      <h3 class="text-md px-4 font-medium sm:px-6">Filters</h3>
      <template v-for="facet of facets" :key="facet">
        <StringFacet
          v-if="FACET_TYPE_STRING === facetsTypeMap.get(facet)"
          :client
          :index-uid="indexUid"
          :facet
          :applied-filters="appliedFilters" />
        <RangeFacet
          v-else-if="FACET_TYPE_RANGE === facetsTypeMap.get(facet) && facetStats[facet]"
          :index-uid="indexUid"
          :facet
          :min="facetStats[facet].min"
          :max="facetStats[facet].max"
          :applied-filters="appliedFilters" />
      </template>
    </section>
  </div>
</template>

<script setup lang="ts">
import MultiCombobox from '~/components/layout/forms/MultiCombobox.vue'
import StringFacet from '~/components/documents/StringFacet.vue'
import type { AppliedFilters } from '~/utils/applied-filters'
import { type FacetDistribution, type FacetStats, type Meilisearch } from 'meilisearch'
import RangeFacet from '~/components/documents/RangeFacet.vue'
import Select from '~/components/layout/forms/Select.vue'
import Label from '~/components/layout/forms/Label.vue'
import humanizeString from 'humanize-string'
import Toggle from '~/components/layout/forms/Toggle.vue'
import Textarea from '~/components/layout/forms/Textarea.vue'
import Alert from '~/components/layout/Alert.vue'
import type { MatchingStrategy, SearchMode } from '~/composables'

type Props = {
  client: Meilisearch
  indexUid: string
  sortableAttributes: string[]
  filterableAttributes: string[]
  searchableAttributes: string[]
  displayedAttributes: string[]
  compatibleEmbedders: string[]
  allEmbedderNames: string[]
  embedderInspectionFailed: boolean
  embedderInspectionPending: boolean
  schemaInspectionFailed: boolean
}
const props = defineProps<Props>()
const appliedSort = defineModel<string[]>('appliedSort')
const appliedFilters = defineModel<AppliedFilters>('appliedFilters') as unknown as AppliedFilters
const facets = defineModel<string[]>('facets')
const searchMode = defineModel<SearchMode>('searchMode', { required: true })
const searchEmbedder = defineModel<string | null>('searchEmbedder', { required: true })
const semanticRatio = defineModel<number>('semanticRatio', { required: true })
const matchingStrategy = defineModel<MatchingStrategy>('matchingStrategy', { required: true })
const attributesToSearchOn = defineModel<string[]>('attributesToSearchOn', { required: true })
const attributesToRetrieve = defineModel<string[]>('attributesToRetrieve', { required: true })
const showRankingScore = defineModel<boolean>('showRankingScore', { required: true })
const showRankingScoreDetails = defineModel<boolean>('showRankingScoreDetails', { required: true })
const showPerformanceDetails = defineModel<boolean>('showPerformanceDetails', { required: true })
const rawFilter = defineModel<string>('rawFilter', { default: '' })
const rankingScoreThreshold = defineModel<number | null>('rankingScoreThreshold', { default: null })
const distinctOverride = defineModel<string>('distinctOverride', { default: '' })

const rankingScoreThresholdInput = computed({
  get: () => (rankingScoreThreshold.value === null ? '' : String(rankingScoreThreshold.value)),
  set: (value: string) => {
    if (value === '') {
      rankingScoreThreshold.value = null
      return
    }
    const parsed = Number(value)
    rankingScoreThreshold.value = Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : null
  },
})

const vectorFilterPresets = computed(() => {
  if (props.allEmbedderNames.length === 0) return []
  const target = searchEmbedder.value || props.allEmbedderNames[0]
  return [
    { label: '_vectors EXISTS', expression: '_vectors EXISTS' },
    { label: `${target}: missing`, expression: `_vectors.${target} NOT EXISTS` },
    { label: `${target}: render error`, expression: `_vectors.${target}.renderingError EXISTS` },
    { label: `${target}: embed error`, expression: `_vectors.${target}.embeddingError EXISTS` },
  ]
})

const applyVectorPreset = (expression: string) => {
  rawFilter.value = expression
}
const searchModes: Array<{ value: SearchMode; label: string }> = [
  { value: 'keyword', label: 'Keyword' },
  { value: 'semantic', label: 'Semantic' },
  { value: 'hybrid', label: 'Hybrid' },
]
const FACET_TYPE_STRING = Symbol()
const FACET_TYPE_RANGE = Symbol()
const FACET_TYPE_GEO = Symbol()
const self = reactive({
  facets,
  appliedStringFilters: appliedFilters,
  facetsTypeMap: new Map(),
  facetStats: {} as FacetStats,
})
let facetGeneration = 0
let facetAbortController: AbortController | null = null

const isProbablyRangeFacet = (
  attribute: string,
  numericFacets: string[],
  stringFacets: string[],
  facetDistribution: FacetDistribution,
  facetStats: FacetStats,
) => {
  if (!numericFacets.includes(attribute)) return false

  const stats = facetStats[attribute]
  // Degenerate ranges (booleans with a single value, constants) are better as chips.
  if (!stats || stats.min === stats.max) return false

  const keys = Object.keys(facetDistribution[attribute] ?? {})
  // Low-cardinality numerics (0/1 flags, small enums) work better as discrete chips.
  if (keys.length > 0 && keys.length <= 10) return false

  return !stringFacets.includes(attribute) || keys.every((key) => !isNaN(Number(key)))
}

const hydrateFacetsTypes = async (facets: string[]) => {
  const generation = ++facetGeneration
  facetAbortController?.abort()
  facetAbortController = new AbortController()
  if (!facets?.length) {
    self.facetsTypeMap.clear()
    self.facetStats = {}
    return
  }

  try {
    const search = await props.client.index(props.indexUid).search(
      null,
      {
        limit: 0,
        facets,
      },
      { signal: facetAbortController.signal },
    )
    if (generation !== facetGeneration) return
    const facetDistribution = (search.facetDistribution ?? {}) as FacetDistribution
    const facetStats = (search.facetStats ?? {}) as FacetStats
    const stringFacets = Object.keys(facetDistribution)
    const numericFacets = Object.keys(facetStats)

    self.facetsTypeMap.clear()
    for (const attribute of facets) {
      if ('_geo' === attribute) {
        self.facetsTypeMap.set(attribute, FACET_TYPE_GEO)
      } else if (isProbablyRangeFacet(attribute, numericFacets, stringFacets, facetDistribution, facetStats)) {
        self.facetsTypeMap.set(attribute, FACET_TYPE_RANGE)
      } else if (stringFacets.includes(attribute)) {
        self.facetsTypeMap.set(attribute, FACET_TYPE_STRING)
      }
    }

    self.facetStats = facetStats
  } catch (error) {
    if (generation !== facetGeneration || (error instanceof DOMException && 'AbortError' === error.name)) return
    self.facetsTypeMap.clear()
    self.facetStats = {}
  }
}

watch([facets as unknown as string[], () => props.client], ([nextFacets]) => hydrateFacetsTypes(nextFacets as string[]))
const { facetsTypeMap, facetStats } = toRefs(self)
await hydrateFacetsTypes(self.facets as unknown as string[])
onBeforeUnmount(() => facetAbortController?.abort())
</script>
