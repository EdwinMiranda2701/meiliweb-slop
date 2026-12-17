<template>
  <UniqueId v-slot="{ id }" as="section" class="flex flex-col gap-1">
    <Label required :for="id">Dimensions</Label>
    <input
      :id
      v-model.number="embedder!.dimensions"
      required
      autocomplete="off"
      type="number"
      min="1"
      class="form-input w-full text-sm" />
  </UniqueId>
</template>

<script setup lang="ts">
import type { UserProvidedEmbedder } from 'meilisearch'
import Label from '~/components/layout/forms/Label.vue'

const embedder = defineModel<UserProvidedEmbedder>()
</script>
