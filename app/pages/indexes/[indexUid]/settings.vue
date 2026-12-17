<template>
  <Layout :title="humanizeString(index.uid)" :subtitle="'Index Settings'">
    <template #title-actions>
      <RouterLink :to="`/indexes/${index.uid}/documents`" v-tippy="'Go to Documents'">
        <Icon name="pajamas:documents" />
      </RouterLink>
    </template>
    <div class="grid grid-cols-12 gap-6">
      <nav aria-label="Index settings" class="col-span-12 mb-6 space-y-5 lg:col-span-3 lg:mb-12">
        <div v-for="section of navigationSections" :key="section.label" class="space-y-1">
          <h2 class="px-2.5 text-xs font-semibold tracking-wider text-gray-500 uppercase">{{ section.label }}</h2>
          <ul class="space-y-0.5">
            <li v-for="item of section.items" :key="item.href">
              <RouterLink
                :to="item.href"
                class="block rounded-lg px-2.5 py-2 text-sm font-medium transition-colors"
                :class="
                  item.current
                    ? 'bg-primary-50 text-primary-800 ring-primary-100 ring-1'
                    : 'text-gray-700 hover:bg-gray-100 hover:text-gray-950'
                "
                :aria-current="item.current ? 'page' : undefined">
                {{ item.text }}
              </RouterLink>
            </li>
          </ul>
        </div>
      </nav>
      <div class="col-span-12 mb-12 lg:col-span-9">
        <RouterView :index-uid="index.uid" />
      </div>
    </div>
  </Layout>
</template>

<script setup lang="ts">
import humanizeString from 'humanize-string'
import { RouterLink, RouterView } from 'vue-router'
import { useMeiliClient } from '~/composables'
import { tryOrThrow } from '~/utils'

const route = useRoute()
const indexUid = route.params.indexUid
const meili = useMeiliClient()
const index = await tryOrThrow(() => meili.getIndex(indexUid as string))

const item = (slug: string, text: string) => ({
  href: `/indexes/${index.uid}/settings/${slug}`,
  current: computed(() => `indexes-indexUid-settings-${slug}` === route.name),
  text,
})

const navigationSections = reactive([
  {
    label: 'General',
    items: [item('general-settings', 'General'), item('import-documents', 'Import documents')],
  },
  {
    label: 'Attributes & Fields',
    items: [
      item('filterable-attributes', 'Filterable Attributes'),
      item('searchable-attributes', 'Searchable Attributes'),
      item('sortable-attributes', 'Sortable Attributes'),
      item('displayed-attributes', 'Displayed Attributes'),
      item('fields', 'Fields'),
    ],
  },
  {
    label: 'Search & Relevance',
    items: [
      item('ranking-rules', 'Ranking Rules'),
      item('faceting', 'Faceting'),
      item('typo-tolerance', 'Typo Tolerance'),
    ],
  },
  {
    label: 'Language & Tokenization',
    items: [
      item('localized-attributes', 'Localized Attributes'),
      item('synonyms', 'Synonyms'),
      item('stop-words', 'Stop Words'),
      item('dictionary', 'Dictionary'),
      item('separator-tokens', 'Separator Tokens'),
      item('non-separator-tokens', 'Non-Separator Tokens'),
    ],
  },
  {
    label: 'AI & Vectors',
    items: [item('embedders', 'Embedders')],
  },
  {
    label: 'Display',
    items: [item('local-settings', 'Local settings')],
  },
])
</script>
