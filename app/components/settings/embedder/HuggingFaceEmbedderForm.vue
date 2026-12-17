<template>
  <UniqueId v-slot="{ id }" as="section" class="flex flex-col gap-1">
    <UniqueId v-slot="{ id: datalist }">
      <Label :for="id">Model</Label>
      <input
        :id
        v-model="embedder!.model"
        :list="datalist"
        autocomplete="off"
        type="text"
        class="form-input w-full text-sm" />
      <datalist :id="datalist">
        <option value="BAAI/bge-base-en-v1.5" />
      </datalist>
    </UniqueId>
  </UniqueId>

  <div class="grid gap-3 sm:grid-cols-2">
    <UniqueId v-slot="{ id }" as="section" class="flex flex-col gap-1">
      <Label :for="id">Revision</Label>
      <input
        :id
        v-model="embedder!.revision"
        autocomplete="off"
        type="text"
        placeholder="Default model revision"
        class="form-input w-full text-sm" />
    </UniqueId>

    <UniqueId v-slot="{ id }" as="section" class="flex flex-col gap-1">
      <Label :for="id">Pooling</Label>
      <Select :id v-model="embedder!.pooling" class="w-full text-sm">
        <option :value="undefined">Model default (useModel)</option>
        <option value="useModel">useModel</option>
        <option value="forceMean">forceMean</option>
        <option value="forceCls">forceCls</option>
      </Select>
    </UniqueId>
  </div>
</template>

<script setup lang="ts">
import type { HuggingFaceEmbedder } from 'meilisearch'
import Label from '~/components/layout/forms/Label.vue'
import Select from '~/components/layout/forms/Select.vue'

const embedder = defineModel<HuggingFaceEmbedder>()
</script>
