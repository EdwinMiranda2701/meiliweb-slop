<template>
  <main>
    <Table :items="documents" :keys="tableFields" horizontal-scroll>
      <template #columns>
        <th v-if="showScore">Score</th>
        <th v-for="field of fields" :key="field" class="whitespace-nowrap">{{ field }}</th>
      </template>
      <template #default="{ index: rowIndex }">
        <td v-if="showScore">
          <SearchResultDiagnostics
            :score="documents[rowIndex]._rankingScore"
            :details="documents[rowIndex]._rankingScoreDetails" />
        </td>
        <td v-for="field of fields">
          <a v-if="looksLikeAPictureUrl(documents[rowIndex][field])" :href="documents[rowIndex][field]" target="_blank">
            <img :src="documents[rowIndex][field]" :alt="documents[rowIndex][field]" class="max-h-48 rounded-lg" />
          </a>
          <ValueRenderer v-else :index-uid="indexUid" :field="field" :value="documents[rowIndex][field]" :level="0" />
        </td>
      </template>
    </Table>
  </main>
</template>

<script setup lang="ts">
import { looksLikeAPictureUrl } from '~/utils'
import Table from '~/components/layout/tables/Table.vue'
import ValueRenderer from '~/components/documents/ValueRenderer.vue'
import SearchResultDiagnostics from './SearchResultDiagnostics.vue'

type Props = {
  documents: Array<any>
  fields: Array<string>
  indexUid: string
  showScore?: boolean
  requestGeneration: number
}

const props = defineProps<Props>()
const tableFields = computed(() => (props.showScore ? ['Score', ...props.fields] : props.fields))
</script>
