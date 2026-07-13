<template>
  <Layout :title="'Webhooks'">
    <template #title-actions>
      <DocumentationLink href="https://www.meilisearch.com/docs/reference/api/webhooks" />
    </template>
    <template #actions>
      <Button
        theme="primary"
        icon="pajamas:doc-new"
        :disabled="limitReached"
        v-tippy="
          limitReached
            ? formatMessage('Meilisearch allows at most {max} editable webhooks.', { max: WEBHOOK_MAX_EDITABLE })
            : undefined
        "
        @click="openEditor(null)">
        Create
      </Button>
    </template>

    <Table :items="webhooks" :columns="['URL', 'UUID', 'Headers', 'Actions']">
      <template #default="{ index: i }">
        <td>
          <span class="flex min-w-0 items-start gap-2">
            <span class="max-w-xl break-all whitespace-normal">{{ webhooks[i].url }}</span>
            <Badge v-if="!webhooks[i].isEditable" theme="neutral" class="shrink-0">Read-only</Badge>
          </span>
        </td>
        <td>
          <span class="flex min-w-0 items-start gap-1 font-mono text-sm">
            <span class="break-all">{{ webhooks[i].uuid }}</span>
            <ClipboardButton :source="webhooks[i].uuid" class="shrink-0 grow-0" />
          </span>
        </td>
        <td>
          <span v-if="headerCount(webhooks[i])" class="text-sm">
            {{
              formatMessage(headerCount(webhooks[i]) === 1 ? '{count} header' : '{count} headers', {
                count: headerCount(webhooks[i]),
              })
            }}
          </span>
          <span v-else class="text-sm font-light text-gray-500 italic">None</span>
        </td>
        <td>
          <div v-if="webhooks[i].isEditable" class="flex items-center gap-2">
            <button
              type="button"
              v-tippy="'Edit'"
              class="hover:text-primary-600 text-gray-500"
              @click="openEditor(webhooks[i])">
              <Icon name="heroicons:pencil-square" />
            </button>
            <button
              type="button"
              v-tippy="'Delete'"
              class="text-gray-500 hover:text-red-600"
              @click="confirmDelete(webhooks[i])">
              <Icon name="heroicons:trash" />
            </button>
          </div>
          <span v-else class="text-sm font-light text-gray-500 italic">Defined via CLI</span>
        </td>
      </template>
    </Table>

    <WebhookEditor v-model:open="editorOpen" :webhook="editing" @saved="refresh()" />
  </Layout>
</template>

<script setup lang="ts">
import Table from '~/components/layout/tables/Table.vue'
import Button from '~/components/layout/forms/Button.vue'
import Badge from '~/components/layout/Badge.vue'
import ClipboardButton from '~/components/layout/forms/ClipboardButton.vue'
import DocumentationLink from '~/components/layout/DocumentationLink.vue'
import WebhookEditor from '~/components/webhooks/WebhookEditor.vue'
import { useWebhooks, WEBHOOK_MAX_EDITABLE, type Webhook } from '~/composables'
import { useConfirmationDialog, TOAST_FAILURE, TOAST_PLEASEWAIT, TOAST_SUCCESS, useToasts } from '~/stores'
import { tryOrThrow } from '~/utils'
useHead({ title: 'Webhooks' })

const { list, remove } = useWebhooks()
const { confirm } = useConfirmationDialog()
const { createToast } = useToasts()

const webhooks = ref<Webhook[]>((await tryOrThrow(() => list())).results)
const refresh = async () => {
  webhooks.value = (await list()).results
}

const limitReached = computed(() => webhooks.value.filter((w) => w.isEditable).length >= WEBHOOK_MAX_EDITABLE)
const headerCount = (webhook: Webhook) => Object.keys(webhook.headers ?? {}).length

const editorOpen = ref(false)
const editing = ref<Webhook | null>(null)
const openEditor = (webhook: Webhook | null) => {
  editing.value = webhook
  editorOpen.value = true
}

const confirmDelete = async (webhook: Webhook) => {
  if (!(await confirm({ text: 'Do you really want to delete this webhook?' }))) {
    return
  }
  const toast = createToast({ ...TOAST_PLEASEWAIT(), title: 'Deleting webhook...' })
  try {
    await remove(webhook.uuid)
    toast.update({ ...TOAST_SUCCESS() })
    await refresh()
  } catch (e) {
    toast.update({ ...TOAST_FAILURE() })
  }
}
</script>
