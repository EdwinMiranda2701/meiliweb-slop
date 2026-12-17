<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-40" @pointerdown="open = false" />
      <Transition
        enter-active-class="transform transition ease-in-out duration-500 sm:duration-700"
        enter-from-class="translate-x-full"
        leave-active-class="transform transition ease-in-out duration-500 sm:duration-700"
        leave-to-class="translate-x-full">
        <DialogContent
          class="fixed inset-y-0 right-0 z-40 w-screen max-w-lg"
          :aria-describedby="undefined"
          @pointer-down-outside.prevent>
          <div class="flex h-full flex-col overflow-y-auto bg-white py-6 shadow-xl">
            <div class="px-4 sm:px-6">
              <div class="flex items-start" :class="title ? 'justify-between' : 'justify-end'">
                <DialogTitle class="text-2xl leading-6 font-semibold text-gray-900 empty:hidden">
                  {{ title }}
                </DialogTitle>
                <div class="ml-3 flex h-7 items-center">
                  <DialogClose
                    class="focus:ring-primary-500 relative rounded-md bg-white text-gray-400 hover:text-gray-500 focus:ring-2 focus:ring-offset-2 focus:outline-none">
                    <span class="absolute -inset-2.5" />
                    <span class="sr-only">Close panel</span>
                    <XMarkIcon class="h-6 w-6" aria-hidden="true" />
                  </DialogClose>
                </div>
              </div>
            </div>
            <div class="relative mt-6 flex-1" :class="noPadding ? undefined : 'px-4 sm:px-6'">
              <slot />
            </div>
          </div>
        </DialogContent>
      </Transition>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup lang="ts">
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { XMarkIcon } from '@heroicons/vue/24/outline'

type Props = {
  title?: string
  noPadding?: boolean
}
withDefaults(defineProps<Props>(), { noPadding: false })
const open = defineModel<boolean>('open', { default: false })
</script>
