<template>
  <div class="space-y-6">
    <form class="space-y-4" @reset.prevent="reset()" @submit.prevent="submit()">
      <h3 class="inline-flex w-full items-start justify-between">
        <span class="inline-flex flex-col gap-1">
          <span class="text-xl font-semibold">Embedders</span>
          <span class="text-sm text-gray-600">
            Configure vector embedders for semantic and hybrid search on this index.
          </span>
        </span>
        <DocumentationLink href="https://www.meilisearch.com/docs/reference/api/settings#embedders" />
      </h3>

      <Alert v-if="error" dismissable theme="danger" @close="error = null">
        {{ error }}
      </Alert>

      <div v-if="embedders.length > 0" class="space-y-4">
        <EmbedderEntry
          v-for="(entry, i) in embedders"
          :key="entry.id"
          :embedder="entry.pair"
          :binary-quantized-locked="isBinaryQuantizedLocked(entry.originalName)"
          @remove="removeEmbedder(i)" />
      </div>

      <EmptyState
        v-else
        icon="heroicons:cpu-chip"
        title="No embedders configured"
        description="Add an embedder to generate vectors and enable semantic or hybrid search.">
        <template #actions>
          <Button size="small" theme="primary" type="button" icon="mdi:plus" @click="addEmbedder()">
            Add embedder
          </Button>
        </template>
      </EmptyState>

      <div v-if="embedders.length > 0" class="flex justify-end">
        <Button size="small" theme="secondary" type="button" icon="mdi:plus" @click="addEmbedder()">
          Add embedder
        </Button>
      </div>

      <footer class="flex flex-col items-center justify-between gap-2 sm:flex-row">
        <Button
          type="button"
          theme="danger"
          icon="mdi:bin"
          :disabled="loading || savedNames.length === 0"
          @click="resetToInitialValue()">
          Clear All Embedders
        </Button>
        <Buttons>
          <Button type="reset" :disabled="!modified || loading" />
          <Button type="submit" :disabled="!modified || loading" :loading="loading" />
        </Buttons>
      </footer>
    </form>

    <TemplateRendererCard
      v-if="satisfiesVersion('^1.60')"
      :index-uid="indexUid"
      :saved-embedder-names="savedTemplateEmbedderNames" />
  </div>
</template>

<script setup lang="ts">
import type { CompositeEmbedder, Embedder, Embedders, RestEmbedder, Task } from 'meilisearch'
import { ulid } from 'ulid'
import Alert from '~/components/layout/Alert.vue'
import DocumentationLink from '~/components/layout/DocumentationLink.vue'
import EmptyState from '~/components/layout/EmptyState.vue'
import Button from '~/components/layout/forms/Button.vue'
import Buttons from '~/components/layout/forms/Buttons.vue'
import EmbedderEntry, { type EditableEmbedder } from '~/components/settings/EmbedderEntry.vue'
import TemplateRendererCard from '~/components/settings/embedder/TemplateRendererCard.vue'
import { TaskError, useFormSubmit, useMeiliClient, useTask } from '~/composables'
import { TOAST_FAILURE, TOAST_PLEASEWAIT, TOAST_SUCCESS, useConfirmationDialog, useToasts, useVersion } from '~/stores'

type Props = {
  indexUid: string
}
type EmbedderRow = {
  id: string
  originalName: string | null
  initialApiKey: string | undefined
  pair: [string, EditableEmbedder]
}

const props = defineProps<Props>()
const meili = useMeiliClient()
const index = meili.index(props.indexUid)
const { satisfiesVersion } = useVersion()
const { loading, error, handle } = useFormSubmit({
  confirm: { text: 'Submit embedder changes?' },
})
const processTask = useTask()
const { createToast } = useToasts()
const { confirm } = useConfirmationDialog()

type StableEmbedder = Exclude<NonNullable<Embedder>, CompositeEmbedder>
const STABLE_SOURCES = new Set(['openAi', 'huggingFace', 'ollama', 'rest', 'userProvided'])
const isStableEmbedder = (value: Embedder | undefined): value is StableEmbedder =>
  value != null && STABLE_SOURCES.has(value.source)

const parseEmbedders = (raw: Embedders): EmbedderRow[] =>
  Object.entries(raw ?? {})
    .filter((entry): entry is [string, StableEmbedder] => isStableEmbedder(entry[1]))
    .map(([name, embedder]) => {
      const rest = embedder as Partial<RestEmbedder>
      const editable: EditableEmbedder = {
        source: embedder.source as EditableEmbedder['source'],
        url: 'url' in embedder ? embedder.url : undefined,
        apiKey: 'apiKey' in embedder ? embedder.apiKey : undefined,
        model: 'model' in embedder ? embedder.model : undefined,
        revision: 'revision' in embedder ? embedder.revision : undefined,
        pooling: 'pooling' in embedder ? embedder.pooling : undefined,
        dimensions: 'dimensions' in embedder ? embedder.dimensions : undefined,
        documentTemplate: 'documentTemplate' in embedder ? embedder.documentTemplate : undefined,
        documentTemplateMaxBytes:
          'documentTemplateMaxBytes' in embedder ? embedder.documentTemplateMaxBytes : undefined,
        request: rest.request ? JSON.stringify(rest.request, null, 2) : '{}',
        response: rest.response ? JSON.stringify(rest.response, null, 2) : '{}',
        headers: rest.headers ? JSON.stringify(rest.headers, null, 2) : '{}',
        distributionMean: embedder.distribution?.mean,
        distributionSigma: embedder.distribution?.sigma,
        binaryQuantized: embedder.binaryQuantized ?? false,
      }
      const initialApiKey = 'apiKey' in embedder ? embedder.apiKey : undefined
      return { id: ulid(), originalName: name, initialApiKey, pair: [name, editable] }
    })

const parsePositiveNumber = (value: number | undefined): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined

const parseOptionalNumber = (value: number | undefined): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined

const buildEmbedderPayload = (rows: EmbedderRow[], previousNames: string[]): Embedders => {
  const payload: Record<string, Embedder> = {}
  const activeNames = new Set<string>()

  for (const row of rows) {
    const name = row.pair[0].trim()
    if (!name) throw new Error('Every embedder must have a name.')
    if (activeNames.has(name)) throw new Error(`Duplicate embedder name "${name}".`)
    activeNames.add(name)

    const src = row.pair[1]
    const base: Record<string, unknown> = { source: src.source }

    const mean = parseOptionalNumber(src.distributionMean)
    const sigma = parseOptionalNumber(src.distributionSigma)
    if (mean !== undefined || sigma !== undefined) {
      if (mean === undefined || sigma === undefined) {
        throw new Error(`Embedder "${name}" requires both distribution mean and sigma.`)
      }
      base.distribution = { mean, sigma }
    }

    if (src.binaryQuantized) base.binaryQuantized = true

    if (src.source === 'userProvided') {
      const dimensions = parsePositiveNumber(src.dimensions)
      if (!dimensions) throw new Error(`User Provided embedder "${name}" requires dimensions.`)
      base.dimensions = dimensions
    } else {
      if (src.documentTemplate?.trim()) base.documentTemplate = src.documentTemplate
      const maxBytes = parsePositiveNumber(src.documentTemplateMaxBytes)
      if (maxBytes) base.documentTemplateMaxBytes = maxBytes

      const hasStoredApiKey =
        row.originalName !== null && Boolean(row.initialApiKey) && src.apiKey === row.initialApiKey
      if (hasStoredApiKey && row.originalName !== name && ['openAi', 'ollama', 'rest'].includes(src.source)) {
        throw new Error(
          `Embedder "${name}" was renamed from "${row.originalName}". Re-enter its API key or clear it before saving.`,
        )
      }
      const isUnchangedMaskedKey = hasStoredApiKey && row.originalName === name

      if (src.source === 'openAi') {
        if (src.url?.trim()) base.url = src.url.trim()
        if (src.apiKey?.trim() && !isUnchangedMaskedKey) base.apiKey = src.apiKey
        if (src.model?.trim()) base.model = src.model.trim()
        const dimensions = parsePositiveNumber(src.dimensions)
        if (dimensions) base.dimensions = dimensions
      } else if (src.source === 'ollama') {
        if (src.url?.trim()) base.url = src.url.trim()
        if (src.apiKey?.trim() && !isUnchangedMaskedKey) base.apiKey = src.apiKey
        if (src.model?.trim()) base.model = src.model.trim()
        const dimensions = parsePositiveNumber(src.dimensions)
        if (dimensions) base.dimensions = dimensions
      } else if (src.source === 'huggingFace') {
        if (src.model?.trim()) base.model = src.model.trim()
        if (src.revision?.trim()) base.revision = src.revision.trim()
        if (src.pooling) base.pooling = src.pooling
      } else if (src.source === 'rest') {
        if (!src.url?.trim()) throw new Error(`REST embedder "${name}" requires a URL.`)
        base.url = src.url.trim()
        if (src.apiKey?.trim() && !isUnchangedMaskedKey) base.apiKey = src.apiKey
        const dimensions = parsePositiveNumber(src.dimensions)
        if (dimensions) base.dimensions = dimensions
        try {
          base.request = JSON.parse(src.request || '{}')
          base.response = JSON.parse(src.response || '{}')
          const headers = JSON.parse(src.headers || '{}')
          if (headers && Object.keys(headers).length > 0) base.headers = headers
        } catch {
          throw new Error(`REST embedder "${name}" contains invalid JSON in request, response, or headers.`)
        }
      }
    }

    payload[name] = base as Embedder
  }

  for (const prev of previousNames) {
    if (!activeNames.has(prev)) payload[prev] = null
  }

  return payload
}

const savedRaw = ref<Embedders>(await index.getEmbedders())
const embedders = ref<EmbedderRow[]>(parseEmbedders(savedRaw.value))

const savedNames = computed(() =>
  Object.entries(savedRaw.value ?? {})
    .filter(([, value]) => value !== null && STABLE_SOURCES.has(value.source))
    .map(([name]) => name),
)
const savedTemplateEmbedderNames = computed(() =>
  Object.entries(savedRaw.value ?? {})
    .filter(([, value]) => value !== null && STABLE_SOURCES.has(value.source) && value.source !== 'userProvided')
    .map(([name]) => name),
)

const isBinaryQuantizedLocked = (originalName: string | null) => {
  const saved = originalName ? savedRaw.value?.[originalName] : undefined
  return isStableEmbedder(saved) && Boolean(saved.binaryQuantized)
}

const serializeRows = (rows: EmbedderRow[]) => JSON.stringify(rows.map((r) => r.pair))
const savedSnapshot = ref(serializeRows(embedders.value))
const modified = computed(() => serializeRows(embedders.value) !== savedSnapshot.value)

const reset = () => {
  embedders.value = parseEmbedders(savedRaw.value)
  savedSnapshot.value = serializeRows(embedders.value)
}

const syncFromServer = async () => {
  savedRaw.value = await index.getEmbedders()
  reset()
}

const nextDefaultName = () => {
  const existing = new Set(embedders.value.map((e) => e.pair[0]))
  if (!existing.has('default')) return 'default'
  let n = 2
  while (existing.has(`embedder-${n}`)) n++
  return `embedder-${n}`
}

const addEmbedder = () => {
  embedders.value.push({
    id: ulid(),
    originalName: null,
    initialApiKey: undefined,
    pair: [
      nextDefaultName(),
      {
        source: 'openAi',
        url: '',
        apiKey: '',
        model: '',
        documentTemplate: '',
        documentTemplateMaxBytes: undefined,
        dimensions: undefined,
        request: '{}',
        response: '{}',
        headers: '{}',
        binaryQuantized: false,
      },
    ],
  })
}

const removeEmbedder = (idx: number) => {
  embedders.value.splice(idx, 1)
}

const submit = async () => {
  error.value = null
  let payload: Embedders
  try {
    payload = buildEmbedderPayload(embedders.value, savedNames.value)
  } catch (validationError) {
    error.value = validationError instanceof Error ? validationError : new Error(String(validationError))
    return
  }

  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    immediate: false,
    title: 'Updating Embedders...',
  })
  await handle(async () => {
    toast.spawn()
    await processTask(() => index.updateEmbedders(payload), {
      onSuccess: async () => {
        toast.update({ ...TOAST_SUCCESS() })
        await syncFromServer()
      },
      onCanceled: () =>
        toast.update({
          ...TOAST_FAILURE(),
          text: 'Task was canceled.',
        }),
      onFailure: (task: Task) => {
        toast.update({
          ...TOAST_FAILURE(),
          text: 'Task failed.',
        })
        error.value = task.error as TaskError
      },
    })
  })
}

const resetToInitialValue = async () => {
  if (!(await confirm({ text: 'Clear all embedders?' }))) return
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    title: 'Resetting Embedders...',
  })
  await processTask(() => index.resetEmbedders(), {
    onSuccess: async () => {
      toast.update({ ...TOAST_SUCCESS() })
      await syncFromServer()
    },
    onCanceled: () =>
      toast.update({
        ...TOAST_FAILURE(),
        text: 'Task was canceled.',
      }),
    onFailure: (task: Task) => {
      toast.update({
        ...TOAST_FAILURE(),
        text: 'Task failed.',
      })
      error.value = task.error as TaskError
    },
  })
}

useHead({ title: `Embedders - ${props.indexUid}` })
</script>
