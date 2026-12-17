<template>
  <DialogRoot :open="state.open" @update:open="state.open = $event">
    <DialogPortal>
      <Transition
        enter-active-class="ease-out duration-300"
        enter-from-class="opacity-0"
        leave-active-class="ease-in duration-200"
        leave-to-class="opacity-0">
        <DialogOverlay class="bg-opacity-75 fixed inset-0 z-40 bg-gray-500 transition-opacity" />
      </Transition>
      <Transition
        enter-active-class="ease-out duration-300"
        enter-from-class="opacity-0 translate-y-4 sm:translate-y-0 sm:scale-95"
        leave-active-class="ease-in duration-200"
        leave-to-class="opacity-0 translate-y-4 sm:translate-y-0 sm:scale-95">
        <DialogContent
          class="fixed inset-0 z-40 overflow-y-auto transition-all"
          :aria-describedby="undefined"
          @pointer-down-outside.prevent>
          <div
            class="flex min-h-full justify-center p-4 text-center sm:items-center sm:p-0"
            :class="[centerOnMobile ? 'items-center' : 'items-end']"
            @pointerdown.self="state.open = false">
            <div
              class="dark:bg-primary-700 relative transform overflow-hidden rounded-lg bg-white px-4 pt-5 pb-4 text-left shadow-xl transition-all sm:my-8 sm:w-full sm:max-w-lg sm:p-6">
              <div class="absolute top-0 right-0 hidden pt-4 pr-4 sm:block">
                <DialogClose
                  class="focus:ring-primary-500 rounded-md text-gray-400 hover:text-gray-500 focus:ring-2 focus:ring-offset-2 focus:outline-none dark:text-gray-200">
                  <span class="sr-only">Close</span>
                  <Icon name="heroicons:x-mark" class="h-6 w-6" aria-hidden="true" />
                </DialogClose>
              </div>
              <DialogTitle
                as="h3"
                class="mb-3 text-base leading-6 font-semibold text-gray-900 empty:hidden dark:text-gray-100">
                {{ title }}
              </DialogTitle>
              <p class="text-sm">
                <slot :state="state" />
              </p>
            </div>
          </div>
        </DialogContent>
      </Transition>
    </DialogPortal>
  </DialogRoot>
</template>

<script lang="ts">
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { watchDebounced } from '@vueuse/core'
import { type MaybeRef, reactive, ref, watch } from 'vue'

export type ModalState = {
  open: boolean
}

export type ModalOptions = {
  onDismiss: Function
  debounce: number
}

const DEFAULT_OPTIONS = { onDismiss: () => {}, debounce: 300 }

export function useModalState(open: MaybeRef<boolean> = false, options: ModalOptions = DEFAULT_OPTIONS): ModalState {
  const { onDismiss, debounce } = { ...DEFAULT_OPTIONS, ...options }
  open = ref(open)
  watchDebounced(open, (value: boolean) => !value && onDismiss(), { debounce })
  return reactive({ open })
}
</script>

<script setup lang="ts">
export interface Props {
  title?: string
  state?: ModalState
  centerOnMobile?: boolean
}
const emit = defineEmits(['close'])
const props = withDefaults(defineProps<Props>(), {
  state: () => useModalState(true),
  centerOnMobile: false,
})
watch(
  () => props.state.open,
  (value) => !value && emit('close'),
)
</script>
