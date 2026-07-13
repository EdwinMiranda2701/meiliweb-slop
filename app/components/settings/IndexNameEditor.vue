<template>
  <form @submit.prevent="renameIndex()" class="space-y-4">
    <UniqueId as="section" v-slot="{ id }" class="flex flex-col gap-1">
      <Label required :for="id">New index name</Label>
      <input
        :id="id"
        v-model="self.renameIndexUid"
        required
        autofocus
        autocomplete="off"
        type="text"
        class="form-input" />
    </UniqueId>

    <div class="flex justify-end">
      <Button type="submit" :loading="self.isRenaming" icon-on-right theme="primary" icon="heroicons:check">
        Rename index
      </Button>
    </div>
  </form>
</template>

<script setup lang="ts">
import Button from '~/components/layout/forms/Button.vue'
import Label from '~/components/layout/forms/Label.vue'
import { promiseTimeout } from '@vueuse/core'

const emit = defineEmits<{
  (e: 'error', error: TaskError): void
}>()
type Props = {
  indexUid: string
}
const props = defineProps<Props>()
const { confirm } = useConfirmationDialog()
const { renameIndex: doRenameIndex } = useIndexOperations()
const self = reactive({
  renameIndexUid: ref(`${props.indexUid}-new`),
  isRenaming: false,
})

const renameIndex = async () => {
  if (!(await confirm({ text: 'Rename this index?' }))) {
    return
  }
  try {
    const newIndexUid = await doRenameIndex(props.indexUid, {
      onStart: () => (self.isRenaming = true),
      newIndexUid: self.renameIndexUid,
    })
    await promiseTimeout(1000)
    await navigateTo(`/indexes/${newIndexUid}/documents`)
  } catch (error) {
    emit('error', error as TaskError)
  } finally {
    self.isRenaming = false
  }
}
</script>
