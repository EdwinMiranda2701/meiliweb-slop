<template>
  <section class="space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-xs">
    <header class="flex items-start justify-between gap-4">
      <div>
        <h4 class="text-base font-semibold text-gray-900">Template renderer</h4>
        <p class="mt-0.5 text-sm text-gray-500">
          Preview how Meilisearch renders a Liquid document template against an index document or sample JSON without
          re-indexing.
        </p>
      </div>
      <DocumentationLink href="https://www.meilisearch.com/docs/reference/api/template/render-documents-with-post" />
    </header>

    <Alert v-if="renderError" dismissable theme="danger" @close="renderError = null">
      {{ renderError }}
    </Alert>

    <div class="grid gap-4 sm:grid-cols-2">
      <UniqueId v-slot="{ id }" as="div" class="flex flex-col gap-1">
        <Label :for="id">Template source</Label>
        <Select :id v-model="templateMode" class="w-full text-sm">
          <option value="inline">Inline template</option>
          <option v-if="savedEmbedderNames.length > 0" value="saved">Saved embedder template</option>
        </Select>
      </UniqueId>

      <UniqueId v-if="templateMode === 'saved'" v-slot="{ id }" as="div" class="flex flex-col gap-1">
        <Label :for="id">Saved embedder</Label>
        <Select :id v-model="selectedEmbedder" class="w-full text-sm">
          <option v-for="name in savedEmbedderNames" :key="name" :value="name">{{ name }}</option>
        </Select>
      </UniqueId>

      <UniqueId v-slot="{ id }" as="div" class="flex flex-col gap-1">
        <Label :for="id">Input document</Label>
        <Select :id v-model="inputMode" class="w-full text-sm">
          <option value="inline">Inline JSON document</option>
          <option value="index">Existing document ID</option>
        </Select>
      </UniqueId>

      <UniqueId v-if="inputMode === 'index'" v-slot="{ id }" as="div" class="flex flex-col gap-1">
        <Label :for="id">Document ID</Label>
        <input :id v-model.trim="documentId" type="text" class="form-input w-full text-sm" placeholder="e.g. 1" />
      </UniqueId>
    </div>

    <UniqueId v-if="templateMode === 'inline'" v-slot="{ id }" as="div" class="flex flex-col gap-1">
      <Label :for="id">Liquid template</Label>
      <Textarea
        :id
        v-model="inlineTemplate"
        rows="3"
        class="w-full font-mono text-xs"
        placeholder="A document titled '{{doc.title}}'" />
    </UniqueId>

    <UniqueId v-if="inputMode === 'inline'" v-slot="{ id }" as="div" class="flex flex-col gap-1">
      <Label :for="id">Sample document (JSON)</Label>
      <Textarea :id v-model="inlineDocumentJson" rows="4" class="w-full font-mono text-xs" />
    </UniqueId>

    <div class="flex items-center justify-end">
      <Button type="button" theme="secondary" size="small" :loading="rendering" @click="runRender">
        Render template
      </Button>
    </div>

    <div v-if="renderedOutput !== null" class="space-y-1.5 border-t border-gray-100 pt-3">
      <h5 class="text-xs font-semibold tracking-wide text-gray-500 uppercase">Rendered output</h5>
      <pre
        class="max-h-60 overflow-auto rounded-lg bg-gray-50 p-3 font-mono text-xs whitespace-pre-wrap text-gray-800"
        >{{ renderedOutput }}</pre>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { RenderTemplateSource } from 'meilisearch'
import Alert from '~/components/layout/Alert.vue'
import DocumentationLink from '~/components/layout/DocumentationLink.vue'
import Button from '~/components/layout/forms/Button.vue'
import Label from '~/components/layout/forms/Label.vue'
import Select from '~/components/layout/forms/Select.vue'
import Textarea from '~/components/layout/forms/Textarea.vue'
import UniqueId from '~/components/UniqueId.vue'
import { useMeiliClient } from '~/composables'

type Props = {
  indexUid: string
  savedEmbedderNames: string[]
}

const props = defineProps<Props>()
const meili = useMeiliClient()

const templateMode = ref<'inline' | 'saved'>('inline')
const selectedEmbedder = ref(props.savedEmbedderNames[0] ?? '')
const inlineTemplate = ref("Document '{{doc.title}}'")
const inputMode = ref<'inline' | 'index'>('inline')
const documentId = ref('')
const inlineDocumentJson = ref('{\n  "title": "Example"\n}')

const rendering = ref(false)
const renderError = ref<string | null>(null)
const renderedOutput = ref<string | null>(null)

watch(
  () => props.savedEmbedderNames,
  (names) => {
    if (!names.includes(selectedEmbedder.value)) selectedEmbedder.value = names[0] ?? ''
    if (names.length === 0 && templateMode.value === 'saved') templateMode.value = 'inline'
  },
)

const runRender = async () => {
  renderError.value = null
  renderedOutput.value = null
  rendering.value = true
  try {
    const template: RenderTemplateSource =
      templateMode.value === 'saved'
        ? { kind: 'documentTemplate', indexUid: props.indexUid, embedder: selectedEmbedder.value }
        : { kind: 'inlineDocumentTemplate', inline: inlineTemplate.value }

    let input: RenderTemplateSource
    if (inputMode.value === 'index') {
      if (!documentId.value) throw new Error('Enter a document ID to render.')
      input = { kind: 'indexDocument', indexUid: props.indexUid, id: documentId.value }
    } else {
      let parsed: unknown
      try {
        parsed = JSON.parse(inlineDocumentJson.value)
      } catch {
        throw new Error('Sample document must be valid JSON.')
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Sample document must be a JSON object.')
      }
      input = { kind: 'inlineDocument', inline: parsed }
    }

    const result = await meili.renderTemplate({ template, input })
    renderedOutput.value =
      typeof result.rendered === 'string' ? result.rendered : JSON.stringify(result.rendered, null, 2)
  } catch (caught) {
    renderError.value = caught instanceof Error ? caught.message : String(caught)
  } finally {
    rendering.value = false
  }
}
</script>
