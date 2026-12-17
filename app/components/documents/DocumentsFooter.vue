<template>
  <footer
    class="flex items-center justify-between gap-6 rounded-t-xl border border-gray-100 bg-gray-50 px-8 py-2 text-xs text-gray-600 shadow-2xl">
    <dl class="flex items-center gap-1">
      <dt>Nb. estimated hits:</dt>
      <dd>{{ nbTotalItems }}</dd>
    </dl>
    <dl class="hidden items-center gap-1 lg:flex">
      <dt>Processing time:</dt>
      <dd>{{ processingTimeMs }}ms</dd>
    </dl>
    <details v-if="performanceDetails" class="max-w-xs">
      <summary class="text-primary-700 cursor-pointer">Performance details</summary>
      <pre
        class="absolute right-4 bottom-12 z-10 max-h-80 max-w-xl overflow-auto rounded-lg border border-gray-200 bg-white p-3 shadow-xl"
        >{{ structuredPerformanceDetails }}</pre>
    </details>
    <UniqueId as="div" v-slot="{ id }" class="inline-flex items-center gap-1.5">
      <select
        :id="id"
        v-model="itemsPerPage"
        class="focus:border-primary-400 focus:ring-primary-500/20 rounded-md border border-gray-300 bg-white px-2 py-0.5 text-xs text-gray-800 shadow-xs focus:ring-2 focus:outline-none">
        <option :value="1">1</option>
        <option :value="10">10</option>
        <option :value="20">20</option>
        <option :value="50">50</option>
        <option :value="100">100</option>
        <option :value="500">500</option>
      </select>
      <label :for="id" class="hidden md:inline">items per page</label>
    </UniqueId>
    <span>{{ formatMessage('Page {currentPage} / {lastPage}', { currentPage, lastPage }) }}</span>
    <nav>
      <button
        type="button"
        :disabled="currentPage === 1"
        @click="offset = getPageOffset(previousPage)"
        class="enabled:text-gray-600 enabled:hover:text-gray-800 disabled:cursor-default disabled:text-gray-300">
        Previous
      </button>
      /
      <button
        type="button"
        :disabled="currentPage === lastPage"
        @click="offset = getPageOffset(nextPage)"
        class="enabled:text-gray-600 enabled:hover:text-gray-800 disabled:cursor-default disabled:text-gray-300">
        Next
      </button>
    </nav>
  </footer>
</template>

<script setup lang="ts">
import { usePagination } from '~/composables'
import type { Ref } from 'vue'
import { stringify } from 'yaml'

type Props = {
  nbTotalItems: number
  processingTimeMs: number
  currentPage: number
  lastPage: number
  previousPage: number
  nextPage: number
  performanceDetails?: Record<string, unknown>
}

const props = defineProps<Props>()
const structuredPerformanceDetails = computed(() => stringify(props.performanceDetails))
const offset = defineModel('offset')
const itemsPerPage = defineModel('itemsPerPage') as unknown as Ref<number>
const { getPageOffset } = usePagination(itemsPerPage)
</script>
