<template>
  <UniqueId v-slot="{ id }" as="section" class="flex flex-col gap-1">
    <Label :for="id">URL</Label>
    <input v-model="embedder!.url" autocomplete="off" type="url" class="form-input w-full text-sm" />
  </UniqueId>

  <UniqueId v-slot="{ id }" as="section" class="flex flex-col gap-1">
    <Label :for="id">API Key</Label>
    <input v-model="embedder!.apiKey" autocomplete="off" type="password" class="form-input w-full text-sm" />
  </UniqueId>

  <UniqueId v-slot="{ id }" as="section" class="flex flex-col gap-1">
    <UniqueId v-slot="{ id: datalist }">
      <Label required :for="id">Model</Label>
      <input
        v-model="embedder!.model"
        required
        :list="datalist"
        autocomplete="off"
        type="text"
        class="form-input w-full text-sm" />
      <datalist :id="datalist">
        <option value="all-minilm" />
        <option value="nomic-embed-text" />
        <option value="mxbai-embed-large" />
      </datalist>
    </UniqueId>
  </UniqueId>

  <UniqueId v-slot="{ id }" as="section" class="flex flex-col gap-1">
    <Label :for="id">Dimensions</Label>
    <input
      :id
      v-model.number="embedder!.dimensions"
      autocomplete="off"
      type="number"
      min="1"
      class="form-input w-full text-sm" />
  </UniqueId>
</template>

<script setup lang="ts">
import type { OllamaEmbedder } from 'meilisearch'
import Label from '~/components/layout/forms/Label.vue'

const embedder = defineModel<OllamaEmbedder>()
</script>
