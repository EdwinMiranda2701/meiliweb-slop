<template>
  <EmptyState
    :icon="requestHasFilters ? 'heroicons:magnifying-glass' : 'heroicons:document-magnifying-glass'"
    :title="requestHasFilters ? 'Your query produced no results.' : 'Your index is empty.'">
    <template v-if="!requestHasFilters" #actions>
      <Button
        :as="RouterLink"
        :to="`/indexes/${indexUid}/settings/import-documents`"
        theme="primary"
        icon="ph:upload-fill">
        Import documents
      </Button>
    </template>
  </EmptyState>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'
import Button from '~/components/layout/forms/Button.vue'
import EmptyState from '~/components/layout/EmptyState.vue'

type Props = {
  indexUid: string
  requestHasFilters: boolean
}

defineProps<Props>()
</script>
