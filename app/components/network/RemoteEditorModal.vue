<template>
  <PromisifiedDialog :title="remote ? 'Edit remote' : 'Add remote'" v-slot="{ resolve, close }">
    <form class="space-y-4" @submit.prevent="resolve(payload())" @reset.prevent="close()">
      <UniqueId as="section" v-slot="{ id }" class="flex flex-col gap-1">
        <Label required :for="id">Name</Label>
        <input
          :id
          v-model.trim="form.name"
          required
          v-focus
          :disabled="!!remote"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          type="text"
          :placeholder="'ms-1'"
          class="form-input disabled:cursor-not-allowed disabled:bg-gray-100" />
      </UniqueId>

      <UniqueId as="section" v-slot="{ id }" class="flex flex-col gap-1">
        <Label required :for="id">URL</Label>
        <input
          :id
          v-model.trim="form.url"
          required
          type="url"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          :placeholder="'http://localhost:7701'"
          class="form-input" />
      </UniqueId>

      <UniqueId as="section" v-slot="{ id }" class="flex flex-col gap-1">
        <Label :for="id">Search API key</Label>
        <input
          :id
          v-model="form.searchApiKey"
          type="text"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          :placeholder="'Optional'"
          class="form-input" />
      </UniqueId>

      <UniqueId as="section" v-slot="{ id }" class="flex flex-col gap-1">
        <Label :for="id">Write API key</Label>
        <input
          :id
          v-model="form.writeApiKey"
          type="text"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          :placeholder="'Optional'"
          class="form-input" />
      </UniqueId>

      <Buttons>
        <Button type="reset" />
        <Button type="submit" />
      </Buttons>
    </form>
  </PromisifiedDialog>
</template>

<script setup lang="ts">
import PromisifiedDialog from '~/components/layout/dialogs/PromisifiedDialog.vue'
import Label from '~/components/layout/forms/Label.vue'
import Buttons from '~/components/layout/forms/Buttons.vue'
import Button from '~/components/layout/forms/Button.vue'
import type { Remote } from '~/components/network/types'

type RemoteEntry = { name: string } & Remote

type Props = {
  /** Existing remote to edit (name read-only), or `null`/`undefined` to create a new one. */
  remote?: RemoteEntry | null
  /** Remote names already in use, to prevent duplicates when creating. */
  existingNames?: string[]
}
const props = defineProps<Props>()
const form = reactive({
  name: props.remote?.name ?? '',
  url: props.remote?.url ?? '',
  searchApiKey: props.remote?.searchApiKey ?? '',
  writeApiKey: props.remote?.writeApiKey ?? '',
})

// Meilisearch masks stored keys when reading /network, so untouched keys are omitted to keep them;
// a cleared key becomes null (PATCH removes it).
const payload = () => {
  const entry: { name: string } & Partial<Remote> = { name: form.name, url: form.url }
  for (const key of ['searchApiKey', 'writeApiKey'] as const) {
    if (form[key].trim() !== (props.remote?.[key] ?? '')) entry[key] = form[key].trim() || null
  }
  return entry
}
</script>
