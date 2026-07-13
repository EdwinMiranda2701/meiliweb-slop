<template>
  <button
    type="button"
    v-tippy="'Sign out'"
    class="focus:ring-primary-500 relative ml-5 flex-shrink-0 rounded-full bg-white p-1 text-gray-800 hover:text-gray-600 focus:ring-2 focus:ring-offset-2 focus:outline-none"
    @click="confirmLogout()">
    <span class="absolute -inset-1.5" />
    <span class="sr-only">Sign out</span>
    <Icon name="ant-design:logout-outlined" class="hover:text-primary-800 size-6 -rotate-90" aria-hidden="true" />
  </button>
</template>

<script setup lang="ts">
import { useConfirmationDialog } from '~/stores'

const { confirm } = useConfirmationDialog()
const confirmLogout = async () => {
  if (await confirm({ text: 'Do you really want to log out?' })) {
    navigateTo('/logout')
  }
}
</script>
