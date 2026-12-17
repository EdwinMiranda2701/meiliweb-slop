<template>
  <form class="space-y-4" @reset.prevent="reset()" @submit.prevent="submit()">
    <h3 class="inline-flex w-full items-start justify-between">
      <span class="inline-flex flex-col gap-1">
        <span class="text-xl font-semibold">Ranking Rules</span>
        <span class="text-sm text-gray-600 italic">
          Rules applied in order to rank search results. Drag-and-drop to reorder, remove rules, or add built-in and
          custom attribute rules.
        </span>
      </span>
      <DocumentationLink href="https://www.meilisearch.com/docs/reference/api/settings#ranking-rules" />
    </h3>

    <section ref="list" class="space-y-2">
      <div
        v-for="rule in rankingRules"
        :key="rule"
        role="treeitem"
        class="flex cursor-move items-center justify-between gap-2 rounded-md border border-gray-100 px-2 py-1.5 text-sm text-gray-800 shadow-sm">
        <dl class="flex-1 overflow-hidden">
          <template v-if="isBuiltIn(rule)">
            <dt class="font-medium">{{ rule }}</dt>
            <dd class="text-xs text-gray-600 italic">{{ BUILT_IN_RULE_DESCRIPTIONS[rule] }}</dd>
          </template>
          <template v-else-if="parseCustomRule(rule)">
            <dt class="flex items-center gap-1.5 font-medium">
              <span
                class="inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-xs font-semibold"
                :class="
                  parseCustomRule(rule)?.direction === 'asc'
                    ? 'bg-blue-100 text-blue-700'
                    : 'bg-orange-100 text-orange-700'
                ">
                {{ parseCustomRule(rule)?.direction === 'asc' ? '↑ asc' : '↓ desc' }}
              </span>
              <span class="truncate">{{ parseCustomRule(rule)?.field }}</span>
            </dt>
            <dd class="text-xs text-gray-600 italic">
              Custom ranking rule — sorts results by the value of this attribute.
            </dd>
          </template>
          <template v-else>
            <dt class="font-medium">{{ rule }}</dt>
          </template>
        </dl>
        <div class="flex shrink-0 items-center gap-1">
          <button
            type="button"
            class="text-gray-400 transition-colors hover:text-red-500"
            :aria-label="`Remove ${rule}`"
            :title="'Remove rule'"
            @click="removeRule(rule)">
            <Icon name="mdi:close" />
          </button>
          <Icon name="uil:draggabledots" />
        </div>
      </div>
    </section>

    <div v-if="availableBuiltInRules.length > 0" class="flex flex-wrap items-center gap-2">
      <span class="text-xs font-medium text-gray-500">Add built-in rule:</span>
      <Button
        v-for="rule in availableBuiltInRules"
        :key="rule"
        type="button"
        theme="secondary"
        size="small"
        icon="mdi:plus"
        @click="addBuiltInRule(rule)">
        {{ rule }}
      </Button>
    </div>

    <div class="flex items-center gap-2">
      <input
        v-model="newRuleField"
        type="text"
        class="form-input flex-1 text-sm"
        :placeholder="'e.g. price or publication_year'"
        @keydown.enter.prevent="addCustomRule()" />
      <Select v-model="newRuleDirection" class="shrink-0">
        <option value="asc">↑ asc</option>
        <option value="desc">↓ desc</option>
      </Select>
      <Button
        type="button"
        theme="secondary"
        icon="mdi:plus"
        size="small"
        :disabled="!newRuleField.trim()"
        @click="addCustomRule()">
        Add rule
      </Button>
    </div>

    <footer class="flex flex-col items-center justify-between sm:flex-row">
      <Button
        type="button"
        theme="primary"
        icon="mdi:bin"
        :disabled="loading || 0 === rankingRules.length"
        @click="resetToInitialValue()">
        Reset to defaults
      </Button>
      <Buttons>
        <Button type="submit" :disabled="!modified || loading" :loading="loading" />
      </Buttons>
    </footer>
  </form>
</template>

<script setup lang="ts">
import { TaskError, useFormSubmit, useTask } from '~/composables'
import { TOAST_FAILURE, TOAST_SUCCESS, useToasts } from '~/stores'
import { resettableRef } from '~/utils'
import Button from '~/components/layout/forms/Button.vue'
import Buttons from '~/components/layout/forms/Buttons.vue'
import Select from '~/components/layout/forms/Select.vue'
import type { Task } from 'meilisearch'
import DocumentationLink from '~/components/layout/DocumentationLink.vue'
import Sortable from 'sortablejs'

const emit = defineEmits<{
  (e: 'error', error: TaskError): void
}>()
type Props = {
  indexUid: string
}
const props = defineProps<Props>()

const BUILT_IN_RULES = ['words', 'typo', 'proximity', 'attribute', 'attributeRank', 'wordPosition', 'sort', 'exactness']
const BUILT_IN_RULE_DESCRIPTIONS: Record<string, string> = {
  words: 'Sorts results by decreasing number of matched query terms.',
  typo: 'Sorts results by increasing number of typos.',
  proximity: 'Sorts results by increasing distance between matched query terms.',
  attribute: 'Sorts results based on attribute ranking order and query word position.',
  attributeRank: 'Sorts results based on the searchable attribute ranking order.',
  wordPosition: 'Sorts results by how early query words appear in the attribute value.',
  sort: 'Sorts results based on parameters decided at query time.',
  exactness: 'Sorts results based on the similarity of the matched words with the query words.',
}

function isBuiltIn(rule: string): boolean {
  return BUILT_IN_RULES.includes(rule)
}

function parseCustomRule(rule: string): { direction: 'asc' | 'desc'; field: string } | null {
  const m = rule.match(/^(.+):(asc|desc)$/)
  if (!m) return null
  return { field: m[1]!, direction: m[2] as 'asc' | 'desc' }
}
const meili = useMeiliClient()
const index = meili.index(props.indexUid)
const { loading, error, handle } = useFormSubmit({
  confirm: { text: 'Submit changes?' },
})
const processTask = useTask()
const { createToast } = useToasts()
const { confirm } = useConfirmationDialog()
const initialRankingRules = await index.getRankingRules()
const { value: rankingRules, reset, modified } = resettableRef([...initialRankingRules])
const self = reactive({ rankingRules })

const newRuleDirection = ref<'asc' | 'desc'>('asc')
const newRuleField = ref('')

// Sortable moves DOM nodes itself: put the dragged node back and let Vue render the new order.
const list = useTemplateRef('list')
let sortable: ReturnType<typeof Sortable.create> | undefined
let nextSibling: Node | null = null
onMounted(() => {
  sortable = Sortable.create(list.value!, {
    onStart: ({ item }) => (nextSibling = item.nextSibling),
    onEnd: ({ item, from, oldIndex, newIndex }) => {
      from.insertBefore(item, nextSibling)
      self.rankingRules.splice(newIndex, 0, ...self.rankingRules.splice(oldIndex, 1))
    },
  })
})
onBeforeUnmount(() => sortable?.destroy())

const availableBuiltInRules = computed(() => BUILT_IN_RULES.filter((rule) => !self.rankingRules.includes(rule)))

function addBuiltInRule(rule: string) {
  if (!self.rankingRules.includes(rule)) self.rankingRules.push(rule)
}

function addCustomRule() {
  const field = newRuleField.value.trim()
  if (!field) return
  self.rankingRules.push(`${field}:${newRuleDirection.value}`)
  newRuleField.value = ''
}

function removeRule(rule: string) {
  const idx = self.rankingRules.indexOf(rule)
  if (idx !== -1) self.rankingRules.splice(idx, 1)
}

const submit = async () => {
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    immediate: false,
    title: 'Updating Ranking Rules...',
  })
  await handle(async () => {
    toast.spawn()
    await processTask(() => index.updateRankingRules(self.rankingRules), {
      onSuccess: async () => {
        toast.update({ ...TOAST_SUCCESS() })
        reset(self.rankingRules)
      },
      onCanceled: () =>
        toast.update({
          ...TOAST_FAILURE(),
          text: 'Task was canceled.',
        }),
      onFailure: (task: Task) => {
        toast.update({
          ...TOAST_FAILURE(),
          text: 'Task failed.',
        })
        emit('error', task.error as TaskError)
      },
    })
    reset(self.rankingRules)
  })
}

const resetToInitialValue = async () => {
  if (!(await confirm({ text: 'Reset Ranking Rules to default order?' }))) {
    return
  }
  const toast = createToast({
    ...TOAST_PLEASEWAIT(),
    immediate: false,
    title: 'Resetting Ranking Rules...',
  })
  toast.spawn()
  await processTask(() => index.resetRankingRules(), {
    onSuccess: async () => {
      toast.update({ ...TOAST_SUCCESS() })
      const freshRules = await index.getRankingRules()
      reset(freshRules)
    },
    onCanceled: () =>
      toast.update({
        ...TOAST_FAILURE(),
        text: 'Task was canceled.',
      }),
    onFailure: (task: Task) => {
      toast.update({
        ...TOAST_FAILURE(),
        text: 'Task failed.',
      })
      emit('error', task.error as TaskError)
    },
  })
}
</script>
