<template>
  <section class="space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-xs">
    <header class="flex flex-wrap items-end justify-between gap-4 border-b border-gray-100 pb-4">
      <div class="grid flex-1 gap-3 sm:grid-cols-2">
        <UniqueId v-slot="{ id }" as="div" class="flex flex-col gap-1">
          <Label required :for="id">Embedder name</Label>
          <input
            :id
            v-model="embedder[0]"
            required
            autocomplete="off"
            type="text"
            placeholder="e.g. default"
            class="form-input w-full text-sm" />
        </UniqueId>

        <UniqueId v-slot="{ id }" as="div" class="flex flex-col gap-1">
          <Label required :for="id">Source</Label>
          <Select :id v-model="config.source" required class="w-full text-sm">
            <option value="openAi">OpenAI</option>
            <option value="huggingFace">HuggingFace</option>
            <option value="ollama">Ollama</option>
            <option value="rest">REST</option>
            <option value="userProvided">User Provided</option>
          </Select>
        </UniqueId>
      </div>

      <Button type="button" size="small" theme="danger" icon="mdi:bin" @click="$emit('remove')">Remove</Button>
    </header>

    <div class="space-y-3">
      <RestEmbedderForm v-if="'rest' === config.source" v-model="restModel" />
      <OllamaEmbedderForm v-else-if="'ollama' === config.source" v-model="ollamaModel" />
      <OpenAIEmbedderForm v-else-if="'openAi' === config.source" v-model="openAiModel" />
      <HuggingFaceEmbedderForm v-else-if="'huggingFace' === config.source" v-model="huggingFaceModel" />
      <UserProvidedEmbedderForm v-else-if="'userProvided' === config.source" v-model="userProvidedModel" />

      <template v-if="'userProvided' !== config.source">
        <UniqueId v-slot="{ id }" as="section" class="flex flex-col gap-1">
          <Label :for="id">Document template</Label>
          <Textarea
            :id
            v-model="config.documentTemplate"
            class="w-full font-mono text-xs"
            rows="4"
            placeholder="A movie titled '{{doc.title}}'..." />
        </UniqueId>

        <UniqueId v-slot="{ id }" as="section" class="flex flex-col gap-1">
          <Label :for="id">Document template max bytes</Label>
          <input
            :id
            v-model.number="config.documentTemplateMaxBytes"
            autocomplete="off"
            type="number"
            min="1"
            placeholder="400"
            class="form-input w-full max-w-xs text-sm" />
        </UniqueId>
      </template>

      <div class="grid gap-3 border-t border-gray-100 pt-3 sm:grid-cols-2">
        <UniqueId v-slot="{ id }" as="section" class="flex flex-col gap-1">
          <Label :for="id">Distribution mean (optional)</Label>
          <input
            :id
            v-model.number="config.distributionMean"
            type="number"
            min="0"
            max="1"
            step="0.01"
            placeholder="e.g. 0.7"
            class="form-input w-full text-sm" />
        </UniqueId>

        <UniqueId v-slot="{ id }" as="section" class="flex flex-col gap-1">
          <Label :for="id">Distribution sigma (optional)</Label>
          <input
            :id
            v-model.number="config.distributionSigma"
            type="number"
            min="0.01"
            max="1"
            step="0.01"
            placeholder="e.g. 0.3"
            class="form-input w-full text-sm" />
        </UniqueId>
      </div>

      <div class="border-t border-gray-100 pt-3">
        <label class="inline-flex cursor-pointer items-center gap-2 text-sm text-gray-700">
          <input
            v-model="config.binaryQuantized"
            type="checkbox"
            class="form-checkbox"
            :disabled="binaryQuantizedLocked" />
          <span>Binary quantization</span>
        </label>
        <p class="mt-1 text-xs text-gray-500">
          <template v-if="binaryQuantizedLocked">
            Binary quantization is enabled on this embedder and cannot be disabled once activated.
          </template>
          <template v-else>
            Reduces vector memory footprint with minimal recall trade-off. Once enabled on an embedder, it cannot be
            turned off.
          </template>
        </p>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import type {
  HuggingFaceEmbedder,
  OllamaEmbedder,
  OpenAiEmbedder,
  RestEmbedder,
  UserProvidedEmbedder,
} from 'meilisearch'
import Label from '~/components/layout/forms/Label.vue'
import Button from '~/components/layout/forms/Button.vue'
import Select from '~/components/layout/forms/Select.vue'
import Textarea from '~/components/layout/forms/Textarea.vue'
import RestEmbedderForm from '~/components/settings/embedder/RestEmbedderForm.vue'
import OllamaEmbedderForm from '~/components/settings/embedder/OllamaEmbedderForm.vue'
import OpenAIEmbedderForm from '~/components/settings/embedder/OpenAIEmbedderForm.vue'
import HuggingFaceEmbedderForm from '~/components/settings/embedder/HuggingFaceEmbedderForm.vue'
import UserProvidedEmbedderForm from '~/components/settings/embedder/UserProvidedEmbedderForm.vue'

export type EditableEmbedder = {
  source: 'openAi' | 'huggingFace' | 'ollama' | 'rest' | 'userProvided'
  url?: string
  apiKey?: string
  model?: string
  revision?: string
  pooling?: 'useModel' | 'forceMean' | 'forceCls'
  dimensions?: number
  documentTemplate?: string
  documentTemplateMaxBytes?: number
  request?: string
  response?: string
  headers?: string
  distributionMean?: number
  distributionSigma?: number
  binaryQuantized?: boolean
}

type Props = {
  embedder: [string, EditableEmbedder]
  binaryQuantizedLocked?: boolean
}

const props = defineProps<Props>()
defineEmits<{ remove: [] }>()

const config = computed(() => props.embedder[1])
const restModel = computed({
  get: () => props.embedder[1] as unknown as RestEmbedder,
  set: (value) => Object.assign(props.embedder[1], value),
})
const ollamaModel = computed({
  get: () => props.embedder[1] as unknown as OllamaEmbedder,
  set: (value) => Object.assign(props.embedder[1], value),
})
const openAiModel = computed({
  get: () => props.embedder[1] as unknown as OpenAiEmbedder,
  set: (value) => Object.assign(props.embedder[1], value),
})
const huggingFaceModel = computed({
  get: () => props.embedder[1] as unknown as HuggingFaceEmbedder,
  set: (value) => Object.assign(props.embedder[1], value),
})
const userProvidedModel = computed({
  get: () => props.embedder[1] as unknown as UserProvidedEmbedder,
  set: (value) => Object.assign(props.embedder[1], value),
})
</script>
