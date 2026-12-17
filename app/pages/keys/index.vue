<template>
  <Layout :title="'Access Keys'" :subtitle="'Control how applications and team members access this instance.'">
    <template #actions>
      <Button :as="RouterLink" to="/keys/tenant-token" theme="secondary" icon="heroicons:key">
        Generate tenant token
      </Button>
      <Button :as="RouterLink" to="/keys/create" theme="primary" icon="pajamas:doc-new">Create API key</Button>
    </template>
    <template v-if="keys.length > 0">
      <Table :items="keys" auto-layout>
        <template #columns>
          <th scope="col">Key</th>
          <th scope="col" class="w-40">Scope</th>
          <th scope="col" class="w-60">Permissions</th>
          <th scope="col" class="w-44">Expires</th>
          <th class="w-14">
            <span class="sr-only">Actions</span>
          </th>
        </template>
        <template #default="{ item }">
          <td>
            <div class="space-y-1">
              <div class="font-semibold text-gray-900">{{ item.name || 'Unnamed key' }}</div>
              <p v-if="item.description" class="text-sm text-gray-600">
                {{ item.description }}
              </p>
              <div class="flex items-center gap-1.5 font-mono text-xs text-gray-500">
                <span class="break-all">{{ item.uid }}</span>
                <ClipboardButton :source="item.uid" :copy-text="'Copy UID'" class="size-3.5 shrink-0" />
              </div>
              <div class="text-xs text-gray-500">
                {{ formatMessage('Created {date}', { date: formatDate(item.createdAt) }) }}
              </div>
            </div>
          </td>
          <td>
            <Badge theme="neutral">{{ scopeLabel(item) }}</Badge>
            <details v-if="!item.indexes.includes('*')" class="mt-2 text-xs">
              <summary class="cursor-pointer text-gray-500 hover:text-gray-700">View indexes</summary>
              <ul class="mt-1 space-y-0.5 font-mono text-gray-600">
                <li v-for="index of item.indexes" :key="index" class="break-all">{{ index }}</li>
              </ul>
            </details>
          </td>
          <td>
            <div class="flex max-w-xs flex-wrap gap-1.5">
              <Badge v-for="permission of visiblePermissions(item)" :key="permission" theme="neutral">
                {{ permission }}
              </Badge>
              <Badge v-if="hiddenPermissionCount(item) > 0" theme="neutral">
                {{ formatMessage('+{count} more', { count: hiddenPermissionCount(item) }) }}
              </Badge>
            </div>
            <details v-if="!item.actions.includes('*')" class="mt-2 text-xs">
              <summary class="cursor-pointer text-gray-500 hover:text-gray-700">View exact actions</summary>
              <ul class="mt-1 space-y-0.5 font-mono text-gray-600">
                <li v-for="action of item.actions" :key="action" class="break-all">{{ action }}</li>
              </ul>
            </details>
          </td>
          <td class="whitespace-nowrap">
            <Badge v-if="expirationState(item).status === 'expired'" theme="danger">Expired</Badge>
            <Badge v-else-if="expirationState(item).status === 'soon'">Expiring soon</Badge>
            <span v-else-if="expirationState(item).status === 'never'" class="text-gray-500">Never</span>
            <span v-else>{{ formatDate(item.expiresAt) }}</span>
          </td>
          <td class="text-right">
            <ContextualMenu>
              <DropdownMenuItem as-child>
                <button
                  type="button"
                  class="flex w-full items-center gap-2 p-2 text-left data-highlighted:bg-gray-50"
                  @click="copyKey(item)">
                  <Icon name="mingcute:copy-line" class="size-5 opacity-70" />
                  <span>Copy key</span>
                </button>
              </DropdownMenuItem>
              <DropdownMenuItem as-child>
                <button
                  type="button"
                  class="flex w-full items-center gap-2 p-2 text-left data-highlighted:bg-gray-50"
                  @click="openEditModal(item)">
                  <Icon name="heroicons:pencil-square" class="size-5 opacity-70" />
                  <span>Edit details</span>
                </button>
              </DropdownMenuItem>
              <DropdownMenuItem as-child>
                <button
                  type="button"
                  class="flex w-full items-center gap-2 p-2 text-left text-red-700 data-highlighted:bg-red-50"
                  @click="deleteKey(item)">
                  <Icon name="wpf:full-trash" class="size-5 opacity-70" />
                  <span>Revoke key</span>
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
    </template>

    <EmptyState
      v-else
      icon="heroicons:key"
      :title="'No API keys found'"
      :description="'Create a key to give an application or team member scoped access to this instance.'">
      <template #actions>
        <Button :as="RouterLink" to="/keys/create" theme="primary" icon="pajamas:doc-new">Create API key</Button>
      </template>
    </EmptyState>

    <Modal v-model:open="editModalOpen">
      <form class="space-y-4 p-1" @submit.prevent="saveKeyDetails">
        <div>
          <h2 class="text-lg font-semibold text-gray-900">Edit API key details</h2>
          <p class="mt-0.5 text-sm text-gray-500">Only name and description can be updated after key creation.</p>
        </div>
        <UniqueId as="div" v-slot="{ id }" class="space-y-1">
          <Label :for="id">Name</Label>
          <input :id v-model="editForm.name" type="text" class="form-input w-full" />
        </UniqueId>
        <UniqueId as="div" v-slot="{ id }" class="space-y-1">
          <Label :for="id">Description</Label>
          <Textarea :id v-model="editForm.description" class="w-full" />
        </UniqueId>
        <footer class="flex justify-end gap-2 pt-2">
          <Button type="button" theme="secondary" :disabled="savingEdit" @click="editModalOpen = false">Cancel</Button>
          <Button type="submit" theme="primary" :loading="savingEdit">Save</Button>
        </footer>
      </form>
    </Modal>
  </Layout>
</template>

<script setup lang="ts">
import { tryOrThrow } from '~/utils'
import { TOAST_FAILURE, TOAST_PLEASEWAIT, TOAST_SUCCESS, useConfirmationDialog, useToasts } from '~/stores'
import { useClipboard } from '@vueuse/core'
import type { Key } from 'meilisearch'
import { RouterLink } from 'vue-router'
import Table from '~/components/layout/tables/Table.vue'
import ClipboardButton from '~/components/layout/forms/ClipboardButton.vue'
import Button from '~/components/layout/forms/Button.vue'
import Badge from '~/components/layout/Badge.vue'
import ContextualMenu from '~/components/layout/ContextualMenu.vue'
import EmptyState from '~/components/layout/EmptyState.vue'
import Pagination from '~/components/layout/pagination/Pagination.vue'
import PageSize from '~/components/layout/pagination/PageSize.vue'
import Modal from '~/components/layout/Modal.vue'
import Label from '~/components/layout/forms/Label.vue'
import Textarea from '~/components/layout/forms/Textarea.vue'
import UniqueId from '~/components/UniqueId.vue'
import { DropdownMenuItem } from 'reka-ui'

const client = useMeiliClient()
const { formatDate } = useDateFormatter()
const { confirm } = useConfirmationDialog()
const { createToast } = useToasts()
const { copy } = useClipboard()
useHead({
  title: 'Access Keys',
})

const itemsPerPage = ref(20)
const { offset, totalItems, currentPage, previousPage, nextPage, lastPage } = usePagination(itemsPerPage)
const keys = ref<Key[]>([])

const fetchKeys = async (currentOffset = offset.value, limit = itemsPerPage.value) =>
  tryOrThrow(async () => {
    const response = await client.getKeys({ offset: currentOffset, limit })
    totalItems.value = response.total
    keys.value = response.results
  })

const permissionLabels: Record<string, string> = {
  search: 'Search',
  documents: 'Documents',
  indexes: 'Indexes',
  tasks: 'Tasks',
  keys: 'Keys',
  webhooks: 'Webhooks',
  settings: 'Settings',
  fields: 'Metadata',
  version: 'System',
  stats: 'System',
  dumps: 'System',
  snapshots: 'System',
}
const permissions = (key: Key) => {
  if (key.actions.includes('*')) return ['Full access']
  return [...new Set(key.actions.map((action) => permissionLabels[action.split('.')[0]] ?? action))]
}
const visiblePermissions = (key: Key) => permissions(key).slice(0, 2)
const hiddenPermissionCount = (key: Key) => Math.max(0, permissions(key).length - 2)
const scopeLabel = (key: Key) =>
  key.indexes.includes('*') ? 'All indexes' : `${key.indexes.length} ${key.indexes.length === 1 ? 'index' : 'indexes'}`
const expirationState = (key: Key) => {
  if (!key.expiresAt) return { status: 'never' as const }
  const milliseconds = new Date(key.expiresAt).getTime() - Date.now()
  if (milliseconds <= 0) return { status: 'expired' as const }
  if (milliseconds <= 7 * 24 * 60 * 60 * 1000) return { status: 'soon' as const }
  return { status: 'active' as const }
}

const copyKey = async (key: Key) => {
  await copy(key.key)
  createToast({ ...TOAST_SUCCESS(), title: 'Key copied' })
}
const editModalOpen = ref(false)
const editingKey = ref<Key | null>(null)
const savingEdit = ref(false)
const editForm = reactive({ name: '', description: '' })
const openEditModal = (key: Key) => {
  editingKey.value = key
  editForm.name = key.name ?? ''
  editForm.description = key.description ?? ''
  editModalOpen.value = true
}
const saveKeyDetails = async () => {
  if (!editingKey.value) return
  savingEdit.value = true
  const toast = createToast({ ...TOAST_PLEASEWAIT(), title: 'Updating key...' })
  try {
    const updated = await client.updateKey(editingKey.value.uid, {
      name: editForm.name,
      description: editForm.description,
    })
    keys.value = keys.value.map((k) => (k.uid === updated.uid ? updated : k))
    toast.update({ ...TOAST_SUCCESS(), title: 'Key updated' })
    editModalOpen.value = false
  } catch {
    toast.update({ ...TOAST_FAILURE(), text: 'Could not update key details.' })
  } finally {
    savingEdit.value = false
  }
}
const deleteKey = async (key: Key) => {
  if (
    !(await confirm({
      text: formatMessage('Revoke “{name}”? Applications using this key will immediately lose access.', {
        name: key.name || key.uid,
      }),
    }))
  )
    return
  const toast = createToast({ ...TOAST_PLEASEWAIT(), title: 'Revoking key...' })
  try {
    await client.deleteKey(key.uid)
  } catch (error) {
    toast.update({ ...TOAST_FAILURE() })
    return
  }

  keys.value = keys.value.filter(({ uid }) => uid !== key.uid)
  totalItems.value = Math.max(0, totalItems.value - 1)
  toast.update({ ...TOAST_SUCCESS() })

  if (0 === keys.value.length && offset.value > 0) {
    offset.value = Math.max(0, offset.value - itemsPerPage.value)
    return
  }

  try {
    await fetchKeys()
  } catch (error) {
    createToast({
      ...TOAST_FAILURE(),
      title: 'Key revoked, but refresh failed',
      text: 'Reload the page to refresh the key list.',
    })
  }
}

watch([offset, itemsPerPage], ([currentOffset, limit]) => fetchKeys(currentOffset, limit))
const handlePageChange = (page: number) => (offset.value = (page - 1) * itemsPerPage.value)
await fetchKeys()
</script>
