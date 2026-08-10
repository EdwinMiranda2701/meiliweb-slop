<template>
  <main class="@container space-y-6">
    <DocumentCard
      v-for="(document, rowIndex) of documents"
      :indexUid="indexUid"
      :document
      :primary-key="primaryKey"
      :key="document[primaryKey] ?? `${requestGeneration}-${rowIndex}`"
      class="w-full" />
  </main>
</template>

<script setup lang="ts">
import DocumentCard from './DocumentCard.vue'

type Props = {
  indexUid: string
  primaryKey: string
  documents: Array<any>
  requestGeneration: number
  showScore?: boolean
}

defineProps<Props>()
</script>
