<template>
  <SliderRoot
    v-model="draft"
    class="relative flex h-1.5 w-full touch-none items-center select-none"
    :min
    :max="Math.max(max, min + step)"
    :step
    :disabled="min === max"
    thumb-alignment="overflow"
    @value-commit="commit"
    @pointerup="commit(draft)">
    <SliderTrack class="relative h-full grow rounded-full bg-[#d1d5db]">
      <SliderRange class="absolute h-full rounded-full bg-[#fa3a90]" />
    </SliderTrack>
    <SliderThumb
      v-for="(thumb, index) in draft"
      :key="index"
      class="block size-4 cursor-grab rounded-full bg-white shadow-[0.5px_0.5px_2px_1px_rgb(0_0_0/32%)] focus:shadow-[0_0_0_3px_rgb(250_58_144/30%),0.5px_0.5px_2px_1px_rgb(0_0_0/32%)] focus:outline-none">
      <span
        class="absolute bottom-6 left-1/2 min-w-5 -translate-x-1/2 rounded-[5px] border border-[#fa3a90] bg-[#fa3a90] px-1.5 py-0.5 text-center text-sm leading-5 font-semibold whitespace-nowrap text-white before:absolute before:top-full before:left-1/2 before:-translate-x-1/2 before:border-5 before:border-transparent before:border-t-[#fa3a90]">
        {{ format ? format(thumb) : Math.round(thumb) }}
      </span>
    </SliderThumb>
  </SliderRoot>
</template>

<script setup lang="ts">
import { SliderRange, SliderRoot, SliderThumb, SliderTrack } from 'reka-ui'

type Props = {
  min: number
  max: number
  format?: (value: number) => string
}

const props = defineProps<Props>()
const value = defineModel<number[]>({ required: true })
const draft = ref(value.value)
watch(value, (range) => (draft.value = range))
// value-commit misses drags where the thumbs cross, so pointer release commits too.
const commit = (range: number[]) => String(range) !== String(value.value) && (value.value = range)
// Roughly unit steps that keep both ends reachable on fractional ranges.
const step = computed(() => (props.max - props.min) / Math.max(1, Math.round(props.max - props.min)) || 1)
</script>
