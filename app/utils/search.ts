import type { Embedder } from 'meilisearch'

export const SEARCH_RESULT_METADATA = new Set([
  '_rankingScore',
  '_rankingScoreDetails',
  '_formatted',
  '_matchesPosition',
  '_federation',
  '_geoDistance',
  '_vectors',
])

export const isSearchResultMetadata = (key: string) => SEARCH_RESULT_METADATA.has(key)

export const isTextSearchCapableEmbedder = (embedder: Embedder): boolean => {
  if (!embedder || 'userProvided' === embedder.source) return false
  if (['openAi', 'huggingFace', 'ollama'].includes(embedder.source)) return true
  if ('composite' === embedder.source) return isTextSearchCapableEmbedder(embedder.searchEmbedder)
  if ('rest' !== embedder.source) return false
  if (!embedder.searchFragments) return true
  return Object.values(embedder.searchFragments).some((fragment) => JSON.stringify(fragment).includes('{{q}}'))
}

export const contentKeys = (document: Record<string, unknown>) =>
  Object.keys(document).filter((key) => !isSearchResultMetadata(key))
