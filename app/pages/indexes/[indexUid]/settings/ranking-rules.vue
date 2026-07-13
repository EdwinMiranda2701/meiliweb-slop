<template>
  <form class="space-y-4" @reset.prevent="handleReset()" @submit.prevent="submit()">
    <h3 class="inline-flex w-full items-start justify-between">
      <span class="inline-flex flex-col gap-1">
        <span class="text-xl font-semibold">Ranking Rules</span>
        <span class="text-sm text-gray-600 italic">
          Rules applied in order to rank search results. Built-in rules cannot be removed. Drag-and-drop to reorder, and
          add custom rules based on document attributes.
        </span>
      </span>
      <DocumentationLink href="https://www.meilisearch.com/docs/reference/api/settings#ranking-rules" />
    </h3>

    <section :key="rerenderKey" v-sortable class="space-y-2" @end="onOrderChange">
      <div
        v-for="rule in displayList"
        :key="rule"
        role="treeitem"
        class="flex cursor-move items-center justify-between gap-2 rounded-md border border-gray-100 px-2 py-1.5 text-sm text-gray-800 shadow-sm">
        <dl class="flex-1 overflow-hidden">
          <template v-if="isBuiltIn(rule)">
            <dt class="font-medium capitalize">{{ rule }}</dt>
            <dd class="text-xs text-gray-600 italic">{{ BUILT_IN_RULE_DESCRIPTIONS[rule] }}</dd>
          </template>
          <template v-else>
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
        </dl>
        <div class="flex shrink-0 items-center gap-1">
          <button
            v-if="!isBuiltIn(rule)"
            type="button"
            class="text-gray-400 transition-colors hover:text-red-500"
            :title="'Remove rule'"
            @click="removeRule(rule)">
            <Icon name="mdi:close" />
          </button>
          <Icon name="uil:draggabledots" />
        </div>
      </div>
    </section>

    <div class="flex items-center gap-2">
      <input
        v-model="newRuleField"
        type="text"
        class="form-input flex-1 text-sm"
        :placeholder="'e.g. price or publication_year'"
        @keydown.enter.prevent="addCustomRule()" />
      <select v-model="newRuleDirection" class="form-input shrink-0 text-sm">
        <option value="asc">↑ asc</option>
        <option value="desc">↓ desc</option>
      </select>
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
import type { Task } from 'meilisearch'
import DocumentationLink from '~/components/layout/DocumentationLink.vue'

const emit = defineEmits<{
  (e: 'error', error: TaskError): void
}>()
type Props = {
  indexUid: string
}
const props = defineProps<Props>()

const BUILT_IN_RULES = ['words', 'typo', 'proximity', 'attribute', 'sort', 'exactness']
const BUILT_IN_RULE_DESCRIPTIONS: Record<string, string> = {
  words: 'Sorts results by decreasing number of matched query terms.',
  typo: 'Sorts results by increasing number of typos.',
  proximity: 'Sorts results by increasing distance between matched query terms.',
  attribute: 'Sorts results based on the attribute ranking order.',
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

// Separate display list: only updated on add/remove (not on drag-and-drop reorder).
// This prevents Vue from re-rendering during a drag and conflicting with Sortable's DOM manipulation.
const displayList = ref([...initialRankingRules])
// Bumping this key force-remounts the <section>, reinitializing Sortable with the fresh DOM.
const rerenderKey = ref(0)

function syncDisplay() {
  displayList.value = [...self.rankingRules]
  rerenderKey.value++
}

const newRuleDirection = ref<'asc' | 'desc'>('asc')
const newRuleField = ref('')

function onOrderChange(event: Event & { oldIndex: number; newIndex: number }) {
  const item = self.rankingRules.splice(event.oldIndex, 1)[0]
  self.rankingRules.splice(event.newIndex, 0, item!)
  // Intentionally NOT calling syncDisplay() — Sortable owns the DOM for reorders.
}

function addCustomRule() {
  const field = newRuleField.value.trim()
  if (!field) return
  self.rankingRules.push(`${field}:${newRuleDirection.value}`)
  newRuleField.value = ''
  syncDisplay()
}

function removeRule(rule: string) {
  const idx = self.rankingRules.indexOf(rule)
  if (idx !== -1) self.rankingRules.splice(idx, 1)
  syncDisplay()
}

function handleReset() {
  reset()
  syncDisplay()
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
        syncDisplay()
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
      syncDisplay()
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
