<template>
  <ComboboxRoot
    ref="combobox"
    v-model="selectedKeys"
    v-model:open="open"
    multiple
    ignore-filter
    open-on-focus
    :reset-search-term-on-blur="false"
    :reset-search-term-on-select="false"
    @highlight="highlighted = $event?.value"
    @leave="highlighted = undefined">
    <slot name="label">
      <label :for="inputId" class="block text-sm leading-5 font-medium text-gray-700 empty:hidden">
        {{ label }}
      </label>
    </slot>

    <div class="relative">
      <span class="inline-block w-full">
        <div
          class="focus-within:border-primary-400 focus-within:ring-primary-500/20 relative min-h-10 w-full cursor-default rounded-lg border border-gray-300 bg-white py-2 pr-10 pl-3 text-left shadow-xs transition-colors focus-within:ring-2 focus-within:outline-none sm:text-sm sm:leading-5">
          <span class="flex flex-wrap gap-2">
            <span v-if="selectedKeys.length === 0" class="cursor-pointer p-0.5 empty:hidden" @click="focus">
              <slot name="empty-state" />
            </span>

            <template v-if="!hideTags">
              <span v-for="item in selectedItems" :key="uniqueKey(item)">
                <slot name="selected-items" v-bind="{ item, stringify, remove }">
                  <span
                    class="border-primary-200 bg-primary-50 text-primary-800 flex items-center gap-1 rounded-md border px-2 py-0.5">
                    <span>{{ stringify(item) }}</span>
                    <button type="button" @click="remove(item)">
                      <XMarkIcon class="h-4 w-4" />
                    </button>
                  </span>
                </slot>
              </span>
            </template>

            <ComboboxInput
              :id="inputId"
              ref="input"
              v-model="query"
              v-bind="inputAttrs"
              class="grow border-none p-0 outline-none focus:ring-0"
              @keydown.enter="open && $event.preventDefault()" />
          </span>

          <div class="absolute inset-y-0 right-0 flex items-center rounded-r-md px-2 focus:outline-none">
            <button v-if="clearable" type="button" @click="clear">
              <XMarkIcon v-if="0 !== selectedKeys.length" class="h-5 w-5 text-gray-300" aria-hidden="true" />
            </button>
            <ComboboxTrigger>
              <ChevronUpDownIcon class="h-5 w-5 text-gray-400" aria-hidden="true" />
            </ComboboxTrigger>
          </div>
        </div>
      </span>

      <ComboboxContent class="absolute z-20 mt-1 w-full rounded-xl border border-gray-200 bg-white p-1 shadow-xl">
        <ul
          class="max-h-60 overflow-auto rounded-lg py-1 text-base leading-6 focus:outline-none sm:text-sm sm:leading-5">
          <template v-if="availableItems.length > 0">
            <ComboboxItem
              v-for="item of availableItems"
              :key="uniqueKey(item)"
              v-slot="{ selected }"
              :value="uniqueKey(item)"
              :disabled="disabled.includes(uniqueKey(item))"
              as-child>
              <slot v-bind="{ item, active: highlighted === uniqueKey(item), selected, stringify }">
                <li
                  class="relative cursor-default rounded-lg py-2 pr-9 pl-3 select-none focus:outline-none"
                  :class="highlighted === uniqueKey(item) ? 'bg-primary-50 text-primary-900' : 'text-gray-900'">
                  <span
                    class="block"
                    :class="{
                      truncate: highlighted !== uniqueKey(item),
                      'font-semibold': selected,
                      'font-normal': !selected,
                    }">
                    {{ stringify(item) }}
                  </span>
                  <span
                    v-if="selected"
                    class="absolute inset-y-0 right-0 flex items-center pr-4"
                    :class="{
                      'text-primary-700': highlighted === uniqueKey(item),
                      'text-primary-600': highlighted !== uniqueKey(item),
                    }">
                    <CheckIcon class="h-5 w-5" />
                  </span>
                </li>
              </slot>
            </ComboboxItem>
          </template>
          <slot v-else name="no-options">
            <li role="presentation" class="px-3 py-4 text-center text-sm text-gray-500 italic">No options found.</li>
          </slot>
        </ul>
      </ComboboxContent>
    </div>
  </ComboboxRoot>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref, toRefs, useId, useTemplateRef, watch } from 'vue'
import { ComboboxContent, ComboboxInput, ComboboxItem, ComboboxRoot, ComboboxTrigger } from 'reka-ui'
import { CheckIcon, ChevronUpDownIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import { get, set, syncRef } from '@vueuse/core'

// eslint-disable-next-line no-undef
const emit = defineEmits(['update:modelValue', 'update:query', 'clear'])

// eslint-disable-next-line no-undef
const props = defineProps({
  items: {
    type: Array, // Choices of the combobox.
    required: true,
  },
  modelValue: {
    type: Array, // Selected choices of the combobox.
    default: () => [],
  },
  query: {
    default: '',
  },
  stringify: {
    type: Function, // How to render a choice as a string.
    default: undefined,
  },
  uniqueKey: {
    type: Function, // How to render a choice as a unique ID.
    default: undefined,
  },
  filter: {
    type: Function, // How to filter choices based on query.
    default: undefined,
  },
  inputAttrs: {
    type: Object, // Attributes to pass to the <input> tag.
    default: () => ({}),
  },
  excludeSelected: {
    type: Boolean, // Exclude already selected choices from available items.
    default: false,
  },
  hideTags: {
    type: Boolean, // Hide selected choices as "tags".
    default: false,
  },
  clearable: {
    type: Boolean, // Display a clear button to remove all selected choices.
    default: false,
  },
  label: {
    type: String, // Label to display.
    default: undefined,
  },
  disabled: {
    type: Array, // Choices that are not selectable.
    default: () => [],
  },
  autoHide: {
    type: Boolean, // Hide choices after picking one.
    default: false,
  },
  autofocus: {
    type: Boolean,
    default: false,
  },
})

const open = ref(false)
const highlighted = ref()
const inputId = useId()
const { items, excludeSelected, modelValue, query: inputQuery } = toRefs(props)
const stringify = props.stringify ?? ((item) => item?.name ?? item ?? '')
const uniqueKey = props.uniqueKey ?? ((item) => item?.id ?? item)
const cachedItems = reactive([])
const query = ref(get(inputQuery))
const selectedKeys = ref([])
const selectedItems = computed(() =>
  cachedItems.filter((item) => get(selectedKeys).map(uniqueKey).includes(uniqueKey(item))),
)

const filter =
  props.filter ??
  (async (query, items) => get(items).filter((item) => stringify(item).toLowerCase().includes(query.toLowerCase())))
const filteredItems = computed(() =>
  get(items).filter((item) => !get(selectedKeys).map(uniqueKey).includes(uniqueKey(item))),
)
const availableItems = ref(get(items))
const input = useTemplateRef('input')
const focus = () => get(input).$el.focus()

async function clear() {
  set(selectedKeys, [])
  set(query, '')
  await nextTick()
  focus()
  emit('clear')
}

async function remove(itemToRemove) {
  set(
    selectedKeys,
    get(selectedKeys).filter((item) => uniqueKey(item) !== uniqueKey(itemToRemove)),
  )
  await nextTick()
  focus()
}

watch(
  items,
  (items) => {
    items.forEach((item) => {
      if (-1 === cachedItems.findIndex((cachedItem) => uniqueKey(cachedItem) === uniqueKey(item))) {
        cachedItems.push(item)
      }
    })
  },
  { immediate: true },
)
watch(modelValue, (ids) => set(selectedKeys, ids), { immediate: true })
watch(selectedKeys, (ids, previousIds) => {
  emit('update:modelValue', ids)
  set(query, '')

  if (props.autoHide && ids.length > previousIds.length) set(open, false)
})
watch(query, (query) => emit('update:query', query))
watch(query, async (query) => {
  const results = await filter(get(query), get(excludeSelected) ? get(filteredItems) : get(items))
  set(availableItems, get(results) ?? [])
})
watch(inputQuery, (value) => set(query, null != value ? `${value}` : ''))
syncRef(items, availableItems, { direction: 'ltr' })
// Filtering is async: highlight the first result once it has rendered.
const combobox = useTemplateRef('combobox')
watch(
  availableItems,
  (available) =>
    open.value && available.length ? combobox.value.highlightFirstItem() : (highlighted.value = undefined),
  { flush: 'post' },
)
onMounted(() => props.autofocus && focus())
</script>
