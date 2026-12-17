<template>
  <Layout :title="'Indexes'">
    <template #actions>
      <Button v-if="indexes.length > 0" :as="RouterLink" to="/indexes/create" theme="primary" icon="pajamas:doc-new">
        Create
      </Button>
    </template>
    <template v-if="indexes.length > 0">
      <Table
        :items="indexes"
        :keys="['uid', 'primaryKey', 'createdAt', 'updatedAt', 'numberOfDocuments', 'indexSize']"
        auto-layout>
        <template #columns>
          <th scope="col">Index</th>
          <th scope="col">Primary Key</th>
          <th scope="col">Created At</th>
          <th scope="col">Updated At</th>
          <th scope="col">
            <div class="text-right">Nb. docs</div>
          </th>
          <th scope="col">
            <div class="text-right">Size</div>
          </th>
          <th />
        </template>
        <template #default="{ item }">
          <td class="font-medium">
            <span class="flex min-w-0 items-start gap-2">
              <RouterLink
                :to="`/indexes/${item.uid}/documents`"
                class="hover:text-primary-700 font-semibold break-all hover:underline">
                {{ item.uid }}
              </RouterLink>
              <Badge v-if="item.isIndexing" class="text-xs uppercase">Indexing</Badge>
            </span>
          </td>
          <td>
            <Badge v-if="item.primaryKey" theme="neutral">{{ item.primaryKey }}</Badge>
            <span v-else class="text-xs text-gray-400 italic">None</span>
          </td>
          <td>{{ formatDate(item.createdAt) }}</td>
          <td>{{ formatDate(item.updatedAt) }}</td>
          <td class="text-right tabular-nums">
            {{ item.numberOfDocuments ?? '—' }}
          </td>
          <td class="text-right whitespace-nowrap tabular-nums">
            <template v-if="typeof item.indexSize === 'number'">
              <span>{{ filesize(item.indexSize).human() }}</span>
              <span v-if="typeof item.usedIndexSize === 'number'" class="block text-xs text-gray-500">
                {{ formatMessage('{used} used', { used: filesize(item.usedIndexSize).human() }) }}
              </span>
            </template>
            <span v-else class="text-gray-400">—</span>
          </td>
          <td class="text-right">
            <ContextualMenu>
              <DropdownMenuItem as-child>
                <RouterLink
                  :to="`/indexes/${item.uid}/settings`"
                  class="flex w-full items-center justify-start gap-2 p-2 data-highlighted:bg-gray-50">
                  <Icon name="heroicons-outline:cog" class="size-5 opacity-70" />
                  <span>Settings</span>
                </RouterLink>
              </DropdownMenuItem>
              <DropdownMenuItem as-child>
                <button
                  type="button"
                  class="flex w-full items-center justify-start gap-2 p-2 data-highlighted:bg-gray-50"
                  @click="renameIndex(item.uid)">
                  <Icon name="heroicons:pencil" class="size-5 opacity-70" />
                  <span>Rename</span>
                </button>
              </DropdownMenuItem>
              <DropdownMenuItem as-child>
                <button
                  type="button"
                  class="flex w-full items-center justify-start gap-2 p-2 data-highlighted:bg-gray-50"
                  @click="duplicateIndex(item.uid)">
                  <Icon name="heroicons:document-duplicate" class="size-5 opacity-70" />
                  <span>Duplicate</span>
                </button>
              </DropdownMenuItem>
              <DropdownMenuItem as-child>
                <button
                  type="button"
                  class="flex w-full items-center justify-start gap-2 p-2 data-highlighted:bg-gray-50"
                  @click="swapIndex(item.uid)">
                  <Icon name="heroicons:arrows-right-left" class="size-5 opacity-70" />
                  <span>Swap with…</span>
                </button>
              </DropdownMenuItem>
            </ContextualMenu>
          </td>
        </template>
      </Table>

      <div class="mt-4 flex items-center justify-between">
        <PageSize v-model="itemsPerPage" />
        <Pagination
          :current-page="currentPage"
          :last-page="lastPage"
          :previous-page="previousPage"
          :next-page="nextPage"
          @update:page="handlePageChange" />
      </div>

      <ServerStats class="mt-6" />
    </template>

    <EmptyState v-else icon="heroicons:circle-stack" :title="'Your Meilisearch instance has no index yet.'">
      <template #actions>
        <Button :as="RouterLink" :to="`/indexes/create`" theme="primary" icon="pajamas:doc-new">Create an index</Button>
      </template>
    </EmptyState>
  </Layout>
</template>

<script setup lang="ts">
import { tryOrThrow } from '~/utils'
import { useDateFormatter, useIndexOperations, useMeiliClient, usePagination } from '~/composables'
import { DismissedDialog } from '~/stores'
import { RouterLink } from 'vue-router'
import ServerStats from '~/components/settings/ServerStats.vue'
import Table from '~/components/layout/tables/Table.vue'
import Badge from '~/components/layout/Badge.vue'
import Button from '~/components/layout/forms/Button.vue'
import ContextualMenu from '~/components/layout/ContextualMenu.vue'
import EmptyState from '~/components/layout/EmptyState.vue'
import { DropdownMenuItem } from 'reka-ui'
import type { IndexObject, IndexStats } from 'meilisearch'
import filesize from 'file-size'
import { promiseTimeout } from '@vueuse/core'
import Pagination from '~/components/layout/pagination/Pagination.vue'
import PageSize from '~/components/layout/pagination/PageSize.vue'
useHead({
  title: 'Indexes',
})

type IndexRow = IndexObject & Partial<IndexStats>

const meili = useMeiliClient()
const { formatDate } = useDateFormatter()
const itemsPerPage = ref(20)
const { offset, totalItems, currentPage, previousPage, nextPage, lastPage } = usePagination(itemsPerPage)
const self = reactive({
  indexes: [] as IndexRow[],
  totalItems,
  currentPage,
  previousPage,
  nextPage,
  lastPage,
  itemsPerPage,
  offset,
})

const fetchIndexes = async (offset = self.offset, limit = self.itemsPerPage): Promise<IndexRow[]> =>
  tryOrThrow(async () => {
    const [indexes, statsResult] = await Promise.all([
      meili.getRawIndexes({ offset, limit }),
      meili.getStats().catch(() => null),
    ])
    self.totalItems = indexes.total
    return indexes.results.map((index) => ({
      ...index,
      ...statsResult?.indexes?.[index.uid],
    }))
  })

const { duplicateIndex: doDuplicateIndex, renameIndex: doRenameIndex, swapIndex: doSwapIndex } = useIndexOperations()
const openNewIndex = async (newIndexUid: Promise<string>) => {
  try {
    const uid = await newIndexUid
    await promiseTimeout(1000)
    await navigateTo(`/indexes/${uid}/documents`)
  } catch (error) {
    if (!(error instanceof DismissedDialog)) throw error
  }
}
const duplicateIndex = (indexUid: string) => openNewIndex(doDuplicateIndex(indexUid))
const renameIndex = (indexUid: string) => openNewIndex(doRenameIndex(indexUid))
const swapIndex = async (indexUid: string) => {
  try {
    await doSwapIndex(indexUid)
    self.indexes = await fetchIndexes()
  } catch (error) {
    if (!(error instanceof DismissedDialog)) throw error
  }
}
const { indexes } = toRefs(self)
watch(offset, async (offset) => {
  self.indexes = []
  self.indexes = await fetchIndexes(offset)
})
watch(itemsPerPage, async (itemsPerPage) => {
  self.indexes = []
  self.indexes = await fetchIndexes(0, itemsPerPage)
})
const handlePageChange = (page: number) => (self.offset = (page - 1) * self.itemsPerPage)
self.indexes = await fetchIndexes()
</script>
