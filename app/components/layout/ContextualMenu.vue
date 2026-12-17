<template>
  <DropdownMenuRoot :modal="false">
    <div class="flex items-center justify-end">
      <DropdownMenuTrigger as-child>
        <slot name="button">
          <button
            type="button"
            class="focus-visible:ring-primary-500 inline-flex size-9 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none">
            <span class="sr-only">Open menu</span>
            <Icon name="heroicons-solid:dots-vertical" class="size-5" aria-hidden="true" />
          </button>
        </slot>
      </DropdownMenuTrigger>
    </div>

    <DropdownMenuPortal>
      <transition
        enter-active-class="transition-[opacity,scale] duration-100 ease-out origin-top-right"
        enter-from-class="scale-95 opacity-0"
        leave-active-class="transition-[opacity,scale] duration-75 ease-in origin-top-right"
        leave-to-class="scale-95 opacity-0">
        <DropdownMenuContent
          align="end"
          :side-offset="6"
          :collision-padding="8"
          class="[&_[role=menuitem]]:hover:bg-primary-50 z-[100] max-h-[calc(100vh-1rem)] w-52 max-w-[calc(100vw-1rem)] divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1.5 text-sm text-gray-700 shadow-xl focus:outline-none [&_[role=menuitem]]:rounded-lg [&_[role=menuitem]]:transition-colors [&_[role=menuitem]]:outline-none">
          <slot />
        </DropdownMenuContent>
      </transition>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<script setup lang="ts">
import { DropdownMenuContent, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui'
</script>
