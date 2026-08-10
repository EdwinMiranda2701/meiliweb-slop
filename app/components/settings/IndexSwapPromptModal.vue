<template>
  <PromisifiedDialog :title="`Swap \`${indexUid}\` with…`" v-slot="{ resolve, close }">
    <form class="space-y-4" @submit.prevent="resolve(self.targetIndexUid)" @reset.prevent="close()">
      <Alert theme="warning" title="This cannot be undone">
        This exchanges the documents, settings, and primary key of both indexes. Both indexes keep their current names,
        and the swap runs immediately.
      </Alert>

      <UniqueId as="section" v-slot="{ id }" class="flex flex-col gap-1">
        <Label required :for="id">Index to swap with</Label>
        <Select :id="id" v-model="self.targetIndexUid" required :disabled="self.loading" class="w-full">
          <option value="" disabled>
            {{ self.loading ? 'Loading indexes...' : 'Select an index...' }}
          </option>
          <option v-for="uid of self.otherIndexes" :key="uid" :value="uid">{{ uid }}</option>
        </Select>
        <p v-if="!self.loading && 0 === self.otherIndexes.length" class="text-xs text-red-600 italic">
          There is no other index to swap with.
        </p>
      </UniqueId>

      <Buttons>
        <Button type="reset" />
        <Button type="submit" :disabled="!self.targetIndexUid">Swap indexes</Button>
      </Buttons>
    </form>
  </PromisifiedDialog>
</template>

<script setup lang="ts">
import UniqueId from '~/components/UniqueId.vue'
import Alert from '~/components/layout/Alert.vue'
import PromisifiedDialog from '~/components/layout/dialogs/PromisifiedDialog.vue'
import Button from '~/components/layout/forms/Button.vue'
import Buttons from '~/components/layout/forms/Buttons.vue'
import Label from '~/components/layout/forms/Label.vue'
import Select from '~/components/layout/forms/Select.vue'
import { useMeiliClient } from '~/composables'

type Props = {
  indexUid?: string
}

const props = withDefaults(defineProps<Props>(), { indexUid: '' })
const meili = useMeiliClient()
const self = reactive({
  loading: true,
  otherIndexes: [] as string[],
  targetIndexUid: '',
})

onMounted(async () => {
  try {
    const { results } = await meili.getIndexes({ limit: 1000 })
    self.otherIndexes = results.map(({ uid }) => uid).filter((uid) => uid !== props.indexUid)
  } finally {
    self.loading = false
  }
})
</script>
