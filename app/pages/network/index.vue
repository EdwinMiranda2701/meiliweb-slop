<template>
  <Layout
    :title="'Network'"
    :subtitle="'Manage this instance\'s network topology — its identity, remote instances and shards.'">
    <template #title-actions>
      <DocumentationLink href="https://www.meilisearch.com/docs/reference/api/network" />
    </template>

    <Alert v-if="loadError" theme="danger" :title="'Network unavailable'">
      This Meilisearch instance does not expose the network endpoint. It may be running a version older than 1.37, or
      the "network" experimental feature is disabled.
    </Alert>

    <div v-else class="space-y-8">
      <!-- Identity: self & leader -->
      <section class="rounded-xl border border-gray-200 bg-white p-5 shadow-xs">
        <h2 class="mb-1 text-lg font-semibold text-gray-900">Identity</h2>
        <p class="mb-4 text-sm text-gray-500">The name of this instance in the network and the current leader.</p>
        <form class="flex flex-col gap-4 sm:flex-row sm:items-end" @submit.prevent="saveIdentity()">
          <UniqueId as="div" v-slot="{ id }" class="flex flex-1 flex-col gap-1">
            <Label :for="id">Self</Label>
            <input
              :id
              v-model.trim="identity.self"
              type="text"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              :placeholder="'e.g. ms-0'"
              class="form-input w-full" />
          </UniqueId>
          <UniqueId as="div" v-slot="{ id }" class="flex flex-1 flex-col gap-1">
            <Label :for="id">Leader</Label>
            <input
              :id
              v-model.trim="identity.leader"
              type="text"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              :placeholder="'e.g. ms-0'"
              class="form-input w-full" />
          </UniqueId>
          <Button type="submit" theme="primary" :disabled="!identityChanged">Save</Button>
        </form>
      </section>

      <!-- Remotes -->
      <section class="space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-xs">
        <header class="flex items-center justify-between">
          <div>
            <h2 class="text-lg font-semibold text-gray-900">Remotes</h2>
            <p class="text-sm text-gray-500">Other Meilisearch instances participating in this network.</p>
          </div>
          <Button theme="primary" icon="heroicons:plus" @click="addRemote()">Add remote</Button>
        </header>

        <Table
          v-if="remoteEntries.length"
          :items="remoteEntries"
          :columns="['Name', 'URL', 'Search API key', 'Write API key', 'Actions']">
          <template #default="{ index: i }">
            <td class="font-medium">{{ remoteEntries[i].name }}</td>
            <td class="break-all">{{ remoteEntries[i].url }}</td>
            <td>
              <span v-if="remoteEntries[i].searchApiKey" class="font-mono text-sm break-all">
                {{ remoteEntries[i].searchApiKey }}
              </span>
              <span v-else class="text-sm font-light text-gray-500 italic">None</span>
            </td>
            <td>
              <span v-if="remoteEntries[i].writeApiKey" class="font-mono text-sm break-all">
                {{ remoteEntries[i].writeApiKey }}
              </span>
              <span v-else class="text-sm font-light text-gray-500 italic">None</span>
            </td>
            <td>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  v-tippy="'Edit'"
                  class="hover:text-primary-600 text-gray-500"
                  @click="editRemote(remoteEntries[i])">
                  <Icon name="heroicons:pencil-square" />
                </button>
                <button
                  type="button"
                  v-tippy="'Delete'"
                  class="text-gray-500 hover:text-red-600"
                  @click="removeRemote(remoteEntries[i].name)">
                  <Icon name="heroicons:trash" />
                </button>
              </div>
            </td>
          </template>
        </Table>
        <EmptyState v-else icon="heroicons:globe-alt" :title="'No remotes configured yet.'" />
      </section>

      <!-- Shards -->
      <section class="space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-xs">
        <header class="flex items-center justify-between">
          <div>
            <h2 class="text-lg font-semibold text-gray-900">Shards</h2>
            <p class="text-sm text-gray-500">Groups of remotes that documents are distributed across.</p>
          </div>
          <Button theme="primary" icon="heroicons:plus" :disabled="!remoteNames.length" @click="addShard()">
            Add shard
          </Button>
        </header>

        <Table v-if="shardEntries.length" :items="shardEntries" :columns="['Name', 'Remotes', 'Actions']">
          <template #default="{ index: i }">
            <td class="font-medium">{{ shardEntries[i].name }}</td>
            <td>
              <div v-if="shardEntries[i].remotes.length" class="flex flex-wrap gap-1">
                <Badge v-for="name in shardEntries[i].remotes" :key="name" theme="neutral">{{ name }}</Badge>
              </div>
              <span v-else class="text-sm font-light text-gray-500 italic">None</span>
            </td>
            <td>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  v-tippy="'Edit'"
                  class="hover:text-primary-600 text-gray-500"
                  @click="editShard(shardEntries[i])">
                  <Icon name="heroicons:pencil-square" />
                </button>
                <button
                  type="button"
                  v-tippy="'Delete'"
                  class="text-gray-500 hover:text-red-600"
                  @click="removeShard(shardEntries[i].name)">
                  <Icon name="heroicons:trash" />
                </button>
              </div>
            </td>
          </template>
        </Table>
        <EmptyState v-else icon="heroicons:squares-2x2" :title="'No shards configured yet.'" />
      </section>
    </div>
  </Layout>
</template>

<script setup lang="ts">
import Layout from '~/components/layout/Layout.vue'
import Alert from '~/components/layout/Alert.vue'
import Badge from '~/components/layout/Badge.vue'
import DocumentationLink from '~/components/layout/DocumentationLink.vue'
import EmptyState from '~/components/layout/EmptyState.vue'
import Button from '~/components/layout/forms/Button.vue'
import Label from '~/components/layout/forms/Label.vue'
import Table from '~/components/layout/tables/Table.vue'
import RemoteEditorModal from '~/components/network/RemoteEditorModal.vue'
import ShardEditorModal from '~/components/network/ShardEditorModal.vue'
import type { NetworkTopology, NetworkUpdate, Remote } from '~/components/network/types'
import { useMeiliClient } from '~/composables'
import {
  DismissedDialog,
  TOAST_FAILURE,
  TOAST_PLEASEWAIT,
  TOAST_SUCCESS,
  useConfirmationDialog,
  usePromisifiedDialogs,
  useToasts,
} from '~/stores'

type RemoteEntry = { name: string } & Remote
type ShardEntry = { name: string; remotes: string[] }
const meili = useMeiliClient()
const { credentials } = useCredentials()
const { createToast } = useToasts()
const { confirm } = useConfirmationDialog()
const { openDialog } = usePromisifiedDialogs()

// Register lifecycle-bound composables before the first `await` so they keep their component context.
useHead({ title: 'Network' })

const empty = (): NetworkTopology => ({ self: null, leader: null, remotes: {}, shards: {} })

const self = reactive({
  network: empty() as NetworkTopology,
  loadError: false,
})

const load = async () => {
  // Direct call (not tryOrThrow): we degrade gracefully rather than route to the global fatal
  // error page, since an older instance (or one with the `network` feature disabled) returns 404.
  const raw = (await meili.getNetwork()) as unknown as Partial<NetworkTopology>
  self.network = {
    self: raw.self ?? null,
    leader: raw.leader ?? null,
    remotes: raw.remotes ?? {},
    shards: raw.shards ?? {},
  }
}

try {
  await load()
} catch {
  self.loadError = true
}

// Editable copy of self/leader; reset whenever the network reloads.
const identity = reactive({ self: self.network.self ?? '', leader: self.network.leader ?? '' })
watch(
  () => self.network,
  (network) => {
    identity.self = network.self ?? ''
    identity.leader = network.leader ?? ''
  },
)

const identityChanged = computed(
  () => identity.self !== (self.network.self ?? '') || identity.leader !== (self.network.leader ?? ''),
)

const remoteEntries = computed<RemoteEntry[]>(() =>
  Object.entries(self.network.remotes ?? {}).map(([name, remote]) => ({ name, ...remote })),
)
const remoteNames = computed(() => Object.keys(self.network.remotes ?? {}))
const shardEntries = computed<ShardEntry[]>(() =>
  Object.entries(self.network.shards ?? {}).map(([name, shard]) => ({ name, remotes: shard.remotes ?? [] })),
)

/**
 * Apply a partial PATCH and refresh from the server response. /network is synchronous
 * (no task object), so we don't wrap it in useTask. Returns the updated topology.
 */
const patch = async (update: NetworkUpdate, toastTitle: string) => {
  const toast = createToast({ ...TOAST_PLEASEWAIT(), title: toastTitle })
  try {
    const response = await fetch(`${credentials!.baseUri.replace(/\/$/, '')}/network`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(credentials!.accessKey ? { Authorization: `Bearer ${credentials!.accessKey}` } : {}),
      },
      body: JSON.stringify(update),
    })
    if (!response.ok) {
      throw new Error((await response.text()) || `Network update failed with HTTP ${response.status}`)
    }

    const result = (await response.json()) as Partial<NetworkTopology> & { taskUid?: number }
    if (result.taskUid != null) await meili.tasks.waitForTask(result.taskUid)
    await load()
    toast.update({ ...TOAST_SUCCESS() })
  } catch (e) {
    toast.update({ ...TOAST_FAILURE() })
    throw e
  }
}

const saveIdentity = () =>
  patch({ self: identity.self || null, leader: identity.leader || null }, 'Saving network identity...').catch(() => {})

const addRemote = async () => {
  try {
    const entry = (await openDialog(RemoteEditorModal, { existingNames: remoteNames.value })) as RemoteEntry
    await upsertRemote(entry)
  } catch (e) {
    if (!(e instanceof DismissedDialog)) throw e
  }
}

const editRemote = async (remote: RemoteEntry) => {
  try {
    const entry = (await openDialog(RemoteEditorModal, { remote })) as RemoteEntry
    await upsertRemote(entry)
  } catch (e) {
    if (!(e instanceof DismissedDialog)) throw e
  }
}

const upsertRemote = (entry: RemoteEntry) => {
  const { name, ...remote } = entry
  return patch({ remotes: { [name]: remote } }, formatMessage('Saving remote "{name}"...', { name })).catch(() => {})
}

const removeRemote = async (name: string) => {
  if (!(await confirm({ text: formatMessage('Do you really want to remove the remote "{name}"?', { name }) }))) return
  // Passing `null` removes the remote; Meilisearch auto-removes it from any shards too.
  await patch({ remotes: { [name]: null } }, formatMessage('Removing remote "{name}"...', { name })).catch(() => {})
}

const addShard = async () => {
  try {
    const result = (await openDialog(ShardEditorModal, { remoteNames: remoteNames.value })) as ShardEntry
    await patch(
      { shards: { [result.name]: { remotes: result.remotes } } },
      formatMessage('Saving shard "{name}"...', { name: result.name }),
    ).catch(() => {})
  } catch (e) {
    if (!(e instanceof DismissedDialog)) throw e
  }
}

const editShard = async (shard: ShardEntry) => {
  try {
    const result = (await openDialog(ShardEditorModal, {
      shardName: shard.name,
      remotes: shard.remotes,
      remoteNames: remoteNames.value,
    })) as ShardEntry
    // A non-null `remotes` array replaces the whole set for this shard.
    await patch(
      { shards: { [result.name]: { remotes: result.remotes } } },
      formatMessage('Saving shard "{name}"...', { name: result.name }),
    ).catch(() => {})
  } catch (e) {
    if (!(e instanceof DismissedDialog)) throw e
  }
}

const removeShard = async (name: string) => {
  if (!(await confirm({ text: formatMessage('Do you really want to remove the shard "{name}"?', { name }) }))) return
  await patch({ shards: { [name]: null } }, formatMessage('Removing shard "{name}"...', { name })).catch(() => {})
}

const { loadError } = toRefs(self)
</script>
