<template>
  <Layout :title="humanizeString(index.uid)" :subtitle="'Index Settings'">
    <template #title-actions>
      <RouterLink :to="`/indexes/${index.uid}/documents`" v-tippy="'Go to Documents'">
        <Icon name="pajamas:documents" />
      </RouterLink>
    </template>
    <div class="grid grid-cols-12 gap-4">
      <menu class="col-span-3 mb-12 space-y-3">
        <li
          v-for="{ href, text, current } of navigation"
          class="block w-full rounded-lg shadow-md"
          :class="current ? 'bg-primary-600 text-white' : 'bg-gray-50 hover:bg-gray-100'">
          <RouterLink :to="href" class="block size-full px-2 py-2.5 text-sm">
            {{ text }}
          </RouterLink>
        </li>
      </menu>
      <div class="col-span-9 mb-12">
        <RouterView :index-uid="index.uid" />
      </div>
    </div>
  </Layout>
</template>

<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'
import { useMeiliClient } from '~/composables'
import { tryOrThrow } from '~/utils'
import humanizeString from 'humanize-string'
const route = useRoute()
const indexUid = route.params.indexUid
const meili = useMeiliClient()
const index = await tryOrThrow(() => meili.getIndex(indexUid as string))

type NavigationItem = {
  href: string
  text: string
  current: boolean
}

const navigation: Array<NavigationItem> = reactive([
  {
    href: `/indexes/${index.uid}/settings/general-settings`,
    current: computed(() => 'indexes-indexUid-settings-general-settings' === route.name),
    text: 'General',
  },
  {
    href: `/indexes/${index.uid}/settings/import-documents`,
    current: computed(() => 'indexes-indexUid-settings-import-documents' === route.name),
    text: 'Import documents',
  },
  {
    href: `/indexes/${index.uid}/settings/filterable-attributes`,
    current: computed(() => 'indexes-indexUid-settings-filterable-attributes' === route.name),
    text: 'Filterable Attributes',
  },
  {
    href: `/indexes/${index.uid}/settings/searchable-attributes`,
    current: computed(() => 'indexes-indexUid-settings-searchable-attributes' === route.name),
    text: 'Searchable Attributes',
  },
  {
    href: `/indexes/${index.uid}/settings/sortable-attributes`,
    current: computed(() => 'indexes-indexUid-settings-sortable-attributes' === route.name),
    text: 'Sortable Attributes',
  },
  {
    href: `/indexes/${index.uid}/settings/displayed-attributes`,
    current: computed(() => 'indexes-indexUid-settings-displayed-attributes' === route.name),
    text: 'Displayed Attributes',
  },
  {
    href: `/indexes/${index.uid}/settings/fields`,
    current: computed(() => 'indexes-indexUid-settings-fields' === route.name),
    text: 'Fields',
  },
  {
    href: `/indexes/${index.uid}/settings/ranking-rules`,
    current: computed(() => 'indexes-indexUid-settings-ranking-rules' === route.name),
    text: 'Ranking Rules',
  },
  {
    href: `/indexes/${index.uid}/settings/typo-tolerance`,
    current: computed(() => 'indexes-indexUid-settings-typo-tolerance' === route.name),
    text: 'Typo Tolerance',
  },
  {
    href: `/indexes/${index.uid}/settings/dictionary`,
    current: computed(() => 'indexes-indexUid-settings-dictionary' === route.name),
    text: 'Dictionary',
  },
  {
    href: `/indexes/${index.uid}/settings/synonyms`,
    current: computed(() => 'indexes-indexUid-settings-synonyms' === route.name),
    text: 'Synonyms',
  },
  {
    href: `/indexes/${index.uid}/settings/stop-words`,
    current: computed(() => 'indexes-indexUid-settings-stop-words' === route.name),
    text: 'Stop Words',
  },
  {
    href: `/indexes/${index.uid}/settings/separator-tokens`,
    current: computed(() => 'indexes-indexUid-settings-separator-tokens' === route.name),
    text: 'Separator Tokens',
  },
  {
    href: `/indexes/${index.uid}/settings/non-separator-tokens`,
    current: computed(() => 'indexes-indexUid-settings-non-separator-tokens' === route.name),
    text: 'Non-Separator Tokens',
  },
  {
    href: `/indexes/${index.uid}/settings/embedders`,
    current: computed(() => 'indexes-indexUid-settings-embedders' === route.name),
    text: 'Embedders',
  },
  {
    href: `/indexes/${index.uid}/settings/foreign-keys`,
    current: computed(() => 'indexes-indexUid-settings-foreign-keys' === route.name),
    text: 'Foreign Keys',
  },
  {
    href: `/indexes/${index.uid}/settings/local-settings`,
    current: computed(() => 'indexes-indexUid-settings-local-settings' === route.name),
    text: 'Local settings',
  },
])
</script>
