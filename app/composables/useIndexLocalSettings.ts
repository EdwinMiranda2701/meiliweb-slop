import { useLocalStorage } from '@vueuse/core'
import { useCredentials, type CredentialsRecord } from '~/stores'

export type ViewMode = 'table' | 'documents' | 'map'
export type UpdateMode = 'replace' | 'update'
export type SearchMode = 'keyword' | 'semantic' | 'hybrid'
export type MatchingStrategy = 'last' | 'all' | 'frequency'
export type IndexSearchFields = {
  searchable?: string[]
  displayed?: string[]
}
type UseIndexLocalSettings = {
  attributesAsDateTime: Array<string>
  attributesAsBadges: Array<string>
  facets: Array<string>
  appliedSort: Array<string>
  itemsPerPage: number
  viewMode: ViewMode
  updateMode: UpdateMode
  searchMode: SearchMode
  searchEmbedder: string | null
  semanticRatio: number
  matchingStrategy: MatchingStrategy
  attributesToSearchOn: string[]
  attributesToRetrieve: string[]
  showRankingScore: boolean
  showRankingScoreDetails: boolean
  showPerformanceDetails: boolean
}

const DEFAULT_ITEMS_PER_PAGE = 20
const DEFAULT_VIEW_MODE = 'documents'
const DEFAULT_UPDATE_MODE = 'replace'
const DEFAULT_SEARCH_MODE: SearchMode = 'keyword'
const DEFAULT_MATCHING_STRATEGY: MatchingStrategy = 'last'

const enumValue = <T extends string>(value: unknown, values: readonly T[], fallback: T): T =>
  'string' === typeof value && values.includes(value as T) ? (value as T) : fallback
const stringArray = (value: unknown): string[] =>
  Array.isArray(value) ? [...new Set(value.filter((item): item is string => 'string' === typeof item))] : []
const sameStringArray = (left: unknown, right: string[]) =>
  Array.isArray(left) && left.length === right.length && left.every((value, index) => value === right[index])
const booleanValue = (value: unknown) => ('boolean' === typeof value ? value : false)

export const useIndexLocalSettings = (indexUid: string, searchFields?: IndexSearchFields) => {
  const { credentials } = useCredentials()
  const storageKey = `${(credentials as CredentialsRecord).baseUri}-${indexUid}`
  const storage = useLocalStorage<UseIndexLocalSettings>(storageKey, {
    attributesAsDateTime: [],
    attributesAsBadges: [],
    facets: [],
    appliedSort: [],
    itemsPerPage: DEFAULT_ITEMS_PER_PAGE,
    viewMode: DEFAULT_VIEW_MODE,
    updateMode: DEFAULT_UPDATE_MODE,
    searchMode: DEFAULT_SEARCH_MODE,
    searchEmbedder: null,
    semanticRatio: 0.5,
    matchingStrategy: DEFAULT_MATCHING_STRATEGY,
    attributesToSearchOn: [],
    attributesToRetrieve: [],
    showRankingScore: false,
    showRankingScoreDetails: false,
    showPerformanceDetails: false,
  })

  storage.value.searchMode = enumValue(storage.value.searchMode, ['keyword', 'semantic', 'hybrid'], DEFAULT_SEARCH_MODE)
  storage.value.searchEmbedder = 'string' === typeof storage.value.searchEmbedder ? storage.value.searchEmbedder : null
  storage.value.semanticRatio = Number.isFinite(storage.value.semanticRatio)
    ? Math.min(0.99, Math.max(0.01, storage.value.semanticRatio))
    : 0.5
  storage.value.matchingStrategy = enumValue(
    storage.value.matchingStrategy,
    ['last', 'all', 'frequency'],
    DEFAULT_MATCHING_STRATEGY,
  )
  const normalizedAttributesToSearchOn = stringArray(storage.value.attributesToSearchOn).filter(
    (field) => !searchFields?.searchable || searchFields.searchable.includes(field),
  )
  if (!sameStringArray(storage.value.attributesToSearchOn, normalizedAttributesToSearchOn))
    storage.value.attributesToSearchOn = normalizedAttributesToSearchOn
  const normalizedAttributesToRetrieve = stringArray(storage.value.attributesToRetrieve).filter(
    (field) => !searchFields?.displayed || searchFields.displayed.includes(field),
  )
  if (!sameStringArray(storage.value.attributesToRetrieve, normalizedAttributesToRetrieve))
    storage.value.attributesToRetrieve = normalizedAttributesToRetrieve
  storage.value.showRankingScore = booleanValue(storage.value.showRankingScore)
  storage.value.showRankingScoreDetails = booleanValue(storage.value.showRankingScoreDetails)
  storage.value.showPerformanceDetails = booleanValue(storage.value.showPerformanceDetails)

  const self = reactive({ storage })

  return {
    attributesAsDateTime: computed({
      get: () => self.storage.attributesAsDateTime ?? [],
      set: (value: Array<string>) => (self.storage.attributesAsDateTime = value),
    }),
    attributesAsBadges: computed({
      get: () => self.storage.attributesAsBadges ?? [],
      set: (value: Array<string>) => (self.storage.attributesAsBadges = value),
    }),
    facets: computed({
      get: () => self.storage.facets ?? [],
      set: (value: Array<string>) => (self.storage.facets = value),
    }),
    appliedSort: computed({
      get: () => self.storage.appliedSort ?? [],
      set: (value: Array<string>) => (self.storage.appliedSort = value),
    }),
    itemsPerPage: computed({
      get: () => self.storage.itemsPerPage ?? DEFAULT_ITEMS_PER_PAGE,
      set: (value: number) => (self.storage.itemsPerPage = value),
    }),
    viewMode: computed({
      get: () => self.storage.viewMode ?? DEFAULT_VIEW_MODE,
      set: (value: ViewMode) => (self.storage.viewMode = value),
    }),
    updateMode: computed({
      get: () => self.storage.updateMode ?? DEFAULT_UPDATE_MODE,
      set: (value: UpdateMode) => (self.storage.updateMode = value),
    }),
    searchMode: computed({
      get: () => enumValue(self.storage.searchMode, ['keyword', 'semantic', 'hybrid'], DEFAULT_SEARCH_MODE),
      set: (value: SearchMode) => (self.storage.searchMode = value),
    }),
    searchEmbedder: computed({
      get: () => ('string' === typeof self.storage.searchEmbedder ? self.storage.searchEmbedder : null),
      set: (value: string | null) => (self.storage.searchEmbedder = value),
    }),
    semanticRatio: computed({
      get: () =>
        Number.isFinite(self.storage.semanticRatio) ? Math.min(0.99, Math.max(0.01, self.storage.semanticRatio)) : 0.5,
      set: (value: number) => (self.storage.semanticRatio = Math.min(0.99, Math.max(0.01, value))),
    }),
    matchingStrategy: computed({
      get: () => enumValue(self.storage.matchingStrategy, ['last', 'all', 'frequency'], DEFAULT_MATCHING_STRATEGY),
      set: (value: MatchingStrategy) => (self.storage.matchingStrategy = value),
    }),
    attributesToSearchOn: computed({
      get: () => {
        const values = stringArray(self.storage.attributesToSearchOn)
        return searchFields?.searchable ? values.filter((field) => searchFields.searchable?.includes(field)) : values
      },
      set: (value: string[]) => {
        const normalized = stringArray(value)
        if (!sameStringArray(self.storage.attributesToSearchOn, normalized))
          self.storage.attributesToSearchOn = normalized
      },
    }),
    attributesToRetrieve: computed({
      get: () => {
        const values = stringArray(self.storage.attributesToRetrieve)
        return searchFields?.displayed ? values.filter((field) => searchFields.displayed?.includes(field)) : values
      },
      set: (value: string[]) => {
        const normalized = stringArray(value)
        if (!sameStringArray(self.storage.attributesToRetrieve, normalized))
          self.storage.attributesToRetrieve = normalized
      },
    }),
    showRankingScore: computed({
      get: () => booleanValue(self.storage.showRankingScore),
      set: (value: boolean) => (self.storage.showRankingScore = value),
    }),
    showRankingScoreDetails: computed({
      get: () => booleanValue(self.storage.showRankingScoreDetails),
      set: (value: boolean) => (self.storage.showRankingScoreDetails = value),
    }),
    showPerformanceDetails: computed({
      get: () => booleanValue(self.storage.showPerformanceDetails),
      set: (value: boolean) => (self.storage.showPerformanceDetails = value),
    }),
  }
}
