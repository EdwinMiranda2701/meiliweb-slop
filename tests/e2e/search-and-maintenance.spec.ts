/// <reference types="node" />

import { expect, request, test, type APIRequestContext, type Page, type Route } from '@playwright/test'
import { env } from 'node:process'

const MEILI_URL = env.MEILI_URL ?? 'http://127.0.0.1:7700'
const MASTER_KEY = env.MEILI_MASTER_KEY ?? 'integration-test-master-key'
const PREFIX = 'meiliweb-e2e-search-maintenance-'
type EnqueuedTask = { taskUid: number }
type Task = { uid: number; status: string; type: string }
let meili: APIRequestContext

const waitForTask = async ({ taskUid }: EnqueuedTask) => {
  await expect
    .poll(async () => ((await (await meili.get(`/tasks/${taskUid}`)).json()) as Task).status, { timeout: 30_000 })
    .toBe('succeeded')
  return (await (await meili.get(`/tasks/${taskUid}`)).json()) as Task
}
const createIndex = async (uid: string) => {
  await waitForTask((await (await meili.post('/indexes', { data: { uid, primaryKey: 'id' } })).json()) as EnqueuedTask)
  await waitForTask(
    (await (
      await meili.post(`/indexes/${uid}/documents`, {
        data: [
          { id: 1, title: 'Alpha document', category: 'first', description: 'The first result' },
          { id: 2, title: 'Beta document', category: 'second', description: 'The second result' },
        ],
      })
    ).json()) as EnqueuedTask,
  )
}
const cleanIndexes = async () => {
  const response = await meili.get('/indexes?limit=1000')
  const { results } = (await response.json()) as { results: Array<{ uid: string }> }
  for (const { uid } of results.filter(({ uid }) => uid.startsWith(PREFIX))) await deleteIndex(uid)
}
const deleteIndex = async (uid: string) => {
  const response = await meili.delete(`/indexes/${uid}`)
  if (202 === response.status()) await waitForTask((await response.json()) as EnqueuedTask)
}
const login = async (page: Page) => {
  await page.goto('/login')
  await page.locator('input[type="url"]').fill(MEILI_URL)
  await page.locator('input[type="password"]').fill(MASTER_KEY)
  await page.getByRole('button', { name: 'Connect' }).click()
  await expect(page).toHaveURL(/\/indexes$/)
}
const searchResult = (id: number, title: string, diagnostics = false) => ({
  hits: [
    { id, title, ...(diagnostics ? { _rankingScore: 0.875, _rankingScoreDetails: { words: { score: 0.9 } } } : {}) },
  ],
  query: '',
  processingTimeMs: 1,
  estimatedTotalHits: 1,
  offset: 0,
  limit: 20,
  ...(diagnostics ? { performanceDetails: { search: { duration: '1ms' } } } : {}),
})

test.beforeAll(async () => {
  meili = await request.newContext({ baseURL: MEILI_URL, extraHTTPHeaders: { Authorization: `Bearer ${MASTER_KEY}` } })
  expect((await meili.get('/health')).ok()).toBeTruthy()
  await cleanIndexes()
})
test.afterEach(cleanIndexes)
test.afterAll(async () => meili.dispose())
test.beforeEach(async ({ page }) => login(page))

test('maps keyword, semantic, hybrid, advanced controls, and diagnostics to search requests', async ({ page }) => {
  const uid = `${PREFIX}search-${Date.now()}`
  await createIndex(uid)
  const requests: Array<Record<string, unknown>> = []
  await page.route(`**/indexes/${uid}/settings/embedders`, (route) =>
    route.fulfill({
      json: {
        zebra: { source: 'openAi' },
        alpha: {
          source: 'rest',
          url: 'https://example.test',
          request: {},
          response: {},
          searchFragments: { query: { value: { input: '{{q}}' } } },
        },
        media: {
          source: 'rest',
          url: 'https://example.test',
          request: {},
          response: {},
          searchFragments: { image: { value: { input: '{{media.image}}' } } },
        },
        vectors: { source: 'userProvided', dimensions: 3 },
      },
    }),
  )
  await page.route(`**/indexes/${uid}/search`, async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>
    requests.push(body)
    await route.fulfill({
      json: searchResult(requests.length, `Result ${requests.length}`, Boolean(body.showRankingScore)),
    })
  })
  await page.goto(`/indexes/${uid}/documents`)
  await expect.poll(() => requests.length).toBeGreaterThan(0)
  expect(requests[0]).not.toHaveProperty('hybrid')
  // The SDK serializes the first positional query argument as q; the page does not duplicate it in SearchParams.
  expect(requests[0]?.q).toBeNull()

  await page.getByRole('button', { name: 'Open search options' }).click()
  const panel = page.getByRole('dialog')
  await expect(panel.getByLabel('Configured embedder').locator('option')).toHaveText(['alpha', 'zebra'])
  await panel.getByText('Semantic', { exact: true }).click()
  await expect.poll(() => requests.at(-1)?.hybrid).toEqual({ embedder: 'alpha', semanticRatio: 1 })
  await panel.getByText('Hybrid', { exact: true }).click()
  await panel.getByLabel('Semantic ratio').fill('0.27')
  await panel.getByLabel('Matching strategy').selectOption('all')
  await panel.getByText('Show ranking score', { exact: true }).click()
  await panel.getByText('Show ranking-score details', { exact: true }).click()
  await panel.getByText('Show performance details', { exact: true }).click()
  await expect
    .poll(() => requests.at(-1))
    .toMatchObject({
      hybrid: { embedder: 'alpha', semanticRatio: 0.27 },
      matchingStrategy: 'all',
      showRankingScore: true,
      showRankingScoreDetails: true,
      showPerformanceDetails: true,
    })
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  await expect(page.getByText('Score 0.875')).toBeVisible()
  await page.getByText('Ranking details').click()
  await expect(page.getByText(/words:/)).toBeVisible()
  await page.getByText('Performance details').click()
  await expect(page.getByText(/duration: 1ms/)).toBeVisible()
  await page.getByRole('button', { name: 'View as data table' }).click()
  await expect(page.getByRole('columnheader', { name: 'Score' })).toBeVisible()
  await deleteIndex(uid)
})

test('document cards update their fields when retrieval attributes change', async ({ page }) => {
  const uid = `${PREFIX}card-fields-${Date.now()}`
  await createIndex(uid)
  const runtimeErrors: string[] = []
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  page.on('console', (message) => {
    if ('error' === message.type()) runtimeErrors.push(message.text())
  })
  await page.route(`**/indexes/${uid}/settings/embedders`, (route) => route.fulfill({ json: {} }))
  let searchRequests = 0
  await page.route(`**/indexes/${uid}/search`, async (route) => {
    searchRequests += 1
    const body = route.request().postDataJSON() as { attributesToRetrieve?: string[] }
    const retrievesCategory = body.attributesToRetrieve?.includes('category') ?? false
    await route.fulfill({
      json: {
        ...searchResult(1, 'Initial title'),
        hits: [retrievesCategory ? { id: 1, category: 'Updated category' } : { id: 1, title: 'Initial title' }],
      },
    })
  })
  await page.goto(`/indexes/${uid}/documents`)
  await expect(page.getByRole('heading', { name: 'Initial title' })).toBeVisible()

  await page.getByRole('button', { name: 'Open search options' }).click()
  await page.getByRole('combobox', { name: 'Attributes to retrieve' }).click()
  await page.getByRole('option', { name: 'category' }).click()
  await expect(page.getByText('Updated category', { exact: true })).toBeVisible()
  await expect(page.getByText('Initial title', { exact: true })).toBeHidden()
  await page.waitForTimeout(600)
  expect(searchRequests).toBe(2)
  expect(runtimeErrors).toEqual([])
  await deleteIndex(uid)
})

test('facet value search selects the first server match with Enter', async ({ page }) => {
  const uid = `${PREFIX}facet-enter-${Date.now()}`
  await createIndex(uid)
  await waitForTask(
    (await (
      await meili.patch(`/indexes/${uid}/settings`, { data: { filterableAttributes: ['category'] } })
    ).json()) as EnqueuedTask,
  )
  const filters: unknown[] = []
  page.on('request', (r) => r.url().endsWith(`/indexes/${uid}/search`) && filters.push(r.postDataJSON()?.filter))

  await page.goto(`/indexes/${uid}/documents`)
  await page.getByRole('button', { name: 'Open search options' }).click()
  await page.getByPlaceholder('Enable facets...').click()
  await page.getByRole('option', { name: 'Category' }).click()
  await page.getByPlaceholder('Search for facet values...').click()
  await expect(page.getByRole('option', { name: /first/ })).toBeVisible()
  await page.keyboard.type('sec')
  await expect(page.getByRole('option', { name: /first/ })).toBeHidden()
  await page.keyboard.press('Enter')
  await expect.poll(() => String(filters.at(-1))).toContain('second')
  await deleteIndex(uid)
})

test('range facet applies its filter once the slider handle is released', async ({ page }) => {
  const uid = `${PREFIX}range-${Date.now()}`
  await createIndex(uid)
  const prices = Array.from({ length: 20 }, (_, i) => ({ id: i + 10, title: `Priced ${i}`, price: i * 2.5 + 0.5 }))
  await waitForTask((await (await meili.post(`/indexes/${uid}/documents`, { data: prices })).json()) as EnqueuedTask)
  await waitForTask(
    (await (
      await meili.patch(`/indexes/${uid}/settings`, { data: { filterableAttributes: ['price'] } })
    ).json()) as EnqueuedTask,
  )
  const filters: unknown[] = []
  page.on('request', (r) => r.url().endsWith(`/indexes/${uid}/search`) && filters.push(r.postDataJSON()?.filter))

  await page.goto(`/indexes/${uid}/documents`)
  await page.getByRole('button', { name: 'Open search options' }).click()
  await page.getByPlaceholder('Enable facets...').click()
  await page.getByRole('option', { name: 'Price' }).click()
  const maximum = page.getByRole('slider', { name: 'Maximum' })
  await expect(maximum).toHaveAttribute('aria-valuenow', '48')

  await maximum.scrollIntoViewIfNeeded()
  const box = (await maximum.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  const before = filters.length
  for (let x = 1; x <= 5; x++) await page.mouse.move(box.x - x * 30, box.y + box.height / 2)
  await page.waitForTimeout(500)
  expect(filters.slice(before).some((filter) => String(filter).includes('price'))).toBe(false)
  await page.mouse.up()

  const value = await maximum.getAttribute('aria-valuenow')
  expect(Number(value)).toBeLessThan(48)
  await expect.poll(() => filters.at(-1)).toBe(`price '0.5' TO '${value}'`)

  // Dragging the maximum past the minimum swaps the thumbs and must still commit, once.
  const from = (await maximum.boundingBox())!
  const to = (await page.getByRole('slider', { name: 'Minimum' }).boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  for (let x = 1; x <= 10; x++)
    await page.mouse.move(from.x - ((from.x - to.x + 40) * x) / 10, from.y + from.height / 2)
  await page.mouse.up()
  await expect.poll(() => filters.at(-1)).toBe(`price '0.5' TO '0.5'`)
  await page.waitForTimeout(500)
  expect(filters.filter((filter) => String(filter).includes('price'))).toHaveLength(2)
  await deleteIndex(uid)
})

test('shows initial keyword results while embedder inspection is pending', async ({ page }) => {
  const uid = `${PREFIX}pending-embedders-${Date.now()}`
  await createIndex(uid)
  let embeddersRoute: Route | undefined
  const requests: Array<Record<string, unknown>> = []
  await page.route(`**/indexes/${uid}/settings/embedders`, (route) => {
    embeddersRoute = route
  })
  await page.route(`**/indexes/${uid}/search`, async (route) => {
    requests.push(route.request().postDataJSON() as Record<string, unknown>)
    await route.fulfill({ json: searchResult(1, 'Prompt keyword result') })
  })

  await page.goto(`/indexes/${uid}/documents`)
  await expect.poll(() => Boolean(embeddersRoute)).toBe(true)
  await expect(page.getByRole('heading', { name: 'Prompt keyword result' })).toBeVisible()
  expect(requests).toHaveLength(1)
  expect(requests[0]).not.toHaveProperty('hybrid')

  await embeddersRoute?.fulfill({ json: { saved: { source: 'openAi' } } })
  await page.waitForTimeout(600)
  expect(requests).toHaveLength(1)
  await deleteIndex(uid)
})

test('restores hybrid search only after the saved embedder is validated', async ({ page }) => {
  const uid = `${PREFIX}restored-hybrid-${Date.now()}`
  await createIndex(uid)
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [`${MEILI_URL}-${uid}`, JSON.stringify({ searchMode: 'hybrid', searchEmbedder: 'saved', semanticRatio: 0.27 })],
  )
  let embeddersRoute: Route | undefined
  const requests: Array<Record<string, unknown>> = []
  await page.route(`**/indexes/${uid}/settings/embedders`, (route) => {
    embeddersRoute = route
  })
  await page.route(`**/indexes/${uid}/search`, async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>
    requests.push(body)
    await route.fulfill({ json: searchResult(1, 'Restored hybrid result') })
  })

  await page.goto(`/indexes/${uid}/documents`)
  await expect.poll(() => Boolean(embeddersRoute)).toBe(true)
  expect(requests).toHaveLength(0)
  await embeddersRoute?.fulfill({ json: { saved: { source: 'openAi' } } })

  await expect(page.getByRole('heading', { name: 'Restored hybrid result' })).toBeVisible()
  expect(requests).toHaveLength(1)
  expect(requests[0]).toMatchObject({ hybrid: { embedder: 'saved', semanticRatio: 0.27 } })
  await page.waitForTimeout(600)
  expect(requests).toHaveLength(1)
  await deleteIndex(uid)
})

test('newer searches win and a later failure retains accepted results', async ({ page }) => {
  const uid = `${PREFIX}lifecycle-${Date.now()}`
  await createIndex(uid)
  await page.route(`**/indexes/${uid}/settings/embedders`, (route) => route.fulfill({ json: {} }))
  const held: Route[] = []
  await page.route(`**/indexes/${uid}/search`, async (route) => {
    const query = (route.request().postDataJSON() as { q?: string }).q
    if ('old' === query || 'new' === query) held.push(route)
    else if ('failure' === query)
      await route.fulfill({
        status: 500,
        json: { message: 'Later failure', code: 'internal', type: 'internal', link: '' },
      })
    else await route.fulfill({ json: searchResult(1, 'Initial accepted') })
  })
  await page.goto(`/indexes/${uid}/documents`)
  const search = page.getByPlaceholder('Search...')
  await search.fill('old')
  await expect.poll(() => held.length).toBe(1)
  await search.fill('new')
  await expect.poll(() => held.length).toBe(2)
  await held[1].fulfill({ json: searchResult(3, 'Newest result') })
  await held[0].fulfill({ json: searchResult(2, 'Stale result') }).catch(() => {})
  await expect(page.getByRole('heading', { name: 'Newest result' })).toBeVisible()
  await expect(page.getByText('Stale result')).toBeHidden()
  await search.fill('failure')
  await expect(page.getByText('Later failure')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Newest result' })).toBeVisible()
  await deleteIndex(uid)
})

test('keeps underscore-prefixed document fields separate from search metadata', async ({ page }) => {
  const uid = `${PREFIX}underscore-fields-${Date.now()}`
  await createIndex(uid)
  await page.route(`**/indexes/${uid}/settings/embedders`, (route) => route.fulfill({ json: {} }))
  await page.route(`**/indexes/${uid}/search`, (route) =>
    route.fulfill({
      json: {
        ...searchResult(1, 'Underscore fields'),
        hits: [
          {
            id: 1,
            title: 'Underscore fields',
            _custom: 'User-authored value',
            _geo: { lat: 45.47, lng: 9.19 },
            _geojson: { type: 'Point', coordinates: [9.19, 45.47] },
            _rankingScore: 0.875,
            _geoDistance: 25,
            _vectors: { default: [0.1, 0.2] },
          },
        ],
      },
    }),
  )
  await page.goto(`/indexes/${uid}/documents`)
  await expect(page.getByText('_custom', { exact: true })).toBeVisible()
  await expect(page.getByText('User-authored value', { exact: true })).toBeVisible()
  await expect(page.getByText('_geo', { exact: true })).toBeVisible()
  await expect(page.getByText('_geojson', { exact: true })).toBeVisible()
  await expect(page.getByText('_rankingScore', { exact: true })).toHaveCount(0)
  await expect(page.getByText('_geoDistance', { exact: true })).toHaveCount(0)
  await expect(page.getByText('_vectors', { exact: true })).toHaveCount(0)
  await deleteIndex(uid)
})

test('malformed preferences normalize and unavailable text embedders force keyword mode', async ({ page }) => {
  const uid = `${PREFIX}normalized-${Date.now()}`
  await createIndex(uid)
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [
      `${MEILI_URL}-${uid}`,
      JSON.stringify({
        searchMode: 'unknown',
        searchEmbedder: 42,
        semanticRatio: 20,
        matchingStrategy: 'unknown',
        attributesToSearchOn: 'title',
        attributesToRetrieve: [null, 'stale'],
        showRankingScore: 'yes',
        showRankingScoreDetails: true,
        showPerformanceDetails: 1,
      }),
    ],
  )
  const requests: Array<Record<string, unknown>> = []
  await page.route(`**/indexes/${uid}/settings/embedders`, (route) =>
    route.fulfill({
      json: {
        vectors: { source: 'userProvided', dimensions: 3 },
        media: {
          source: 'rest',
          url: 'https://example.test',
          request: {},
          response: {},
          searchFragments: { image: { value: { input: '{{media.image}}' } } },
        },
      },
    }),
  )
  await page.route(`**/indexes/${uid}/search`, async (route) => {
    requests.push(route.request().postDataJSON() as Record<string, unknown>)
    await route.fulfill({ json: searchResult(1, 'Normalized') })
  })
  await page.goto(`/indexes/${uid}/documents`)
  await expect.poll(() => requests.length).toBeGreaterThan(0)
  expect(requests.at(-1)).not.toHaveProperty('hybrid')
  expect(requests.at(-1)).not.toHaveProperty('matchingStrategy')
  expect(requests.at(-1)).not.toHaveProperty('attributesToSearchOn')
  expect(requests.at(-1)).not.toHaveProperty('attributesToRetrieve')
  expect(requests.at(-1)).toMatchObject({ showRankingScore: true, showRankingScoreDetails: true })
  await page.getByRole('button', { name: 'Open search options' }).click()
  await expect(page.getByText('No text-capable embedders are configured.')).toBeVisible()
  await expect(page.getByLabel('Semantic')).toBeDisabled()
})

for (const scenario of [
  {
    failedSetting: 'searchable-attributes',
    expectedSearch: ['title', 'stale-search'],
    expectedRetrieve: ['id', 'category'],
  },
  {
    failedSetting: 'displayed-attributes',
    expectedSearch: ['title'],
    expectedRetrieve: ['category', 'stale-retrieve'],
  },
] as const) {
  test(`preserves persisted selections when ${scenario.failedSetting} inspection fails`, async ({ page }) => {
    const uid = `${PREFIX}schema-failure-${Date.now()}`
    await createIndex(uid)
    await page.evaluate(
      ([key, value]) => localStorage.setItem(key, value),
      [
        `${MEILI_URL}-${uid}`,
        JSON.stringify({
          attributesToSearchOn: ['title', 'stale-search'],
          attributesToRetrieve: ['category', 'stale-retrieve'],
        }),
      ],
    )
    await page.route(`**/indexes/${uid}/settings/${scenario.failedSetting}`, (route) =>
      route.fulfill({ status: 403, json: { message: 'Forbidden' } }),
    )
    await page.route(`**/indexes/${uid}/settings/embedders`, (route) => route.fulfill({ json: {} }))
    const requests: Array<Record<string, unknown>> = []
    await page.route(`**/indexes/${uid}/search`, async (route) => {
      requests.push(route.request().postDataJSON() as Record<string, unknown>)
      await route.fulfill({ json: searchResult(1, 'Preserved preferences') })
    })

    await page.goto(`/indexes/${uid}/documents`)
    await expect.poll(() => requests.length).toBeGreaterThan(0)
    expect(requests.at(-1)).toMatchObject({
      attributesToSearchOn: scenario.expectedSearch,
      attributesToRetrieve: scenario.expectedRetrieve,
    })
    await page.getByRole('button', { name: 'Open search options' }).click()
    await expect(page.getByText('Some attribute settings could not be inspected.')).toBeVisible()
    await deleteIndex(uid)
  })
}

test('fields metadata sends paginated AND filters and keeps endpoint failures local', async ({ page }) => {
  const uid = `${PREFIX}fields-${Date.now()}`
  await createIndex(uid)
  const bodies: Array<Record<string, unknown>> = []
  await page.route(`**/indexes/${uid}/fields`, async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>
    bodies.push(body)
    await route.fulfill({
      json: {
        results: [
          {
            name: 'product_title',
            displayed: { enabled: true },
            searchable: { enabled: false },
            filterable: { enabled: true, facetSearch: true, equality: true, comparison: false, sortBy: 'alpha' },
            rankingRule: { enabled: true, order: 'asc' },
            localized: { locales: ['eng'] },
          },
        ],
        offset: body.offset,
        limit: body.limit,
        total: 21,
      },
    })
  })
  await page.goto(`/indexes/${uid}/settings/fields`)
  await expect(page.getByText('product_title')).toBeVisible()
  await page.getByLabel('Field name pattern').fill(' product_* ')
  await page.getByLabel('Displayed').selectOption('enabled')
  await page.getByLabel('Searchable').selectOption('disabled')
  await expect
    .poll(() => bodies.at(-1))
    .toMatchObject({
      offset: 0,
      limit: 20,
      filter: { attributePatterns: ['product_*'], displayed: true, searchable: false },
    })
  await page.getByLabel('items per page').selectOption('10')
  await expect.poll(() => bodies.at(-1)?.limit).toBe(10)
  await page.getByRole('link', { name: '2', exact: true }).click()
  await expect.poll(() => bodies.at(-1)?.offset).toBe(10)
  await deleteIndex(uid)
})

test('real fields metadata exposes configured optional capabilities', async ({ page }) => {
  const uid = `${PREFIX}real-fields-${Date.now()}`
  await createIndex(uid)
  const documents = [
    {
      id: 3,
      product_title: 'Configured',
      price: 10,
      category: 'tools',
      ranking_value: 2,
      description: 'Localized',
      field_7: true,
      field_8: 8,
      field_9: 'nine',
      field_10: 'ten',
      field_11: 'eleven',
      field_12: 'twelve',
    },
  ]
  await waitForTask((await (await meili.post(`/indexes/${uid}/documents`, { data: documents })).json()) as EnqueuedTask)
  await waitForTask(
    (await (
      await meili.patch(`/indexes/${uid}/settings`, {
        data: {
          displayedAttributes: ['id', 'product_title', 'price', 'category', 'ranking_value', 'description'],
          searchableAttributes: ['product_title', 'description'],
          filterableAttributes: ['category', 'price'],
          sortableAttributes: ['price'],
          distinctAttribute: 'category',
          rankingRules: ['words', 'typo', 'proximity', 'attribute', 'sort', 'exactness', 'ranking_value:asc'],
          localizedAttributes: [{ attributePatterns: ['description'], locales: ['eng'] }],
        },
      })
    ).json()) as EnqueuedTask,
  )
  await page.goto(`/indexes/${uid}/settings/fields`)
  const titleRow = page.getByRole('row').filter({ hasText: 'product_title' })
  await expect(titleRow.getByRole('cell').nth(1)).toHaveText('Enabled')
  await expect(titleRow.getByRole('cell').nth(2)).toHaveText('Enabled')
  const priceRow = page.getByRole('row').filter({ hasText: 'price' })
  await expect(priceRow.getByRole('cell').nth(3)).toContainText('Enabled')
  await expect(priceRow.getByRole('cell').nth(3)).toContainText('comparisonYes')
  await expect(priceRow.getByRole('cell').nth(4)).toHaveText('Enabled')
  const categoryRow = page.getByRole('row').filter({ hasText: 'category' })
  await expect(categoryRow.getByRole('cell').nth(5)).toHaveText('Enabled')
  const rankingRow = page.getByRole('row').filter({ hasText: 'ranking_value' })
  await expect(rankingRow.getByRole('cell').nth(6)).toHaveText('Enabled (asc)')
  const localizedRow = page.getByRole('row').filter({ hasText: 'description' })
  await expect(localizedRow.getByRole('cell').nth(7)).toHaveText('Eng')
})

test('fields permission and compatibility errors stay inside the page', async ({ page }) => {
  const uid = `${PREFIX}field-errors-${Date.now()}`
  await createIndex(uid)
  let status = 403
  await page.route(`**/indexes/${uid}/fields`, (route) => route.fulfill({ status, json: { message: 'Unavailable' } }))
  await page.goto(`/indexes/${uid}/settings/fields`)
  await expect(page.getByText('Fields metadata is forbidden')).toBeVisible()
  status = 404
  await page.reload()
  await expect(page.getByText('Fields metadata is unavailable')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Fields metadata' })).toBeVisible()
})

test('compaction requires index-name confirmation and monitors the exact task', async ({ page }) => {
  test.setTimeout(60_000)
  const uid = `${PREFIX}compact-${Date.now()}`
  await createIndex(uid)
  const originalSettings = await (await meili.get(`/indexes/${uid}/settings`)).json()
  const originalDocuments = await (await meili.get(`/indexes/${uid}/documents?limit=100`)).json()
  let compactRequests = 0
  page.on('request', (request) => {
    if (request.url().endsWith(`/indexes/${uid}/compact`)) compactRequests++
  })
  await page.goto(`/indexes/${uid}/settings/general-settings`)
  await page.getByRole('button', { name: 'Compact index' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByLabel(`Type ${uid} to confirm`)).toBeHidden()
  expect(compactRequests).toBe(0)
  await page.locator('#app').getByRole('button', { name: 'Compact index' }).click()
  const confirmation = page.getByLabel(`Type ${uid} to confirm`)
  await confirmation.fill(uid)
  const taskResponse = page.waitForResponse(
    (response) => response.url().endsWith(`/indexes/${uid}/compact`) && 202 === response.status(),
  )
  await page.getByRole('button', { name: 'Compact index' }).last().click()
  const enqueued = (await (await taskResponse).json()) as EnqueuedTask
  const task = await waitForTask(enqueued)
  expect(task).toMatchObject({ uid: enqueued.taskUid, type: 'indexCompaction', status: 'succeeded' })
  expect(await (await meili.get(`/indexes/${uid}/settings`)).json()).toEqual(originalSettings)
  expect(await (await meili.get(`/indexes/${uid}/documents?limit=100`)).json()).toEqual(originalDocuments)
  await page.goto('/tasks')
  await expect(page.getByText(String(enqueued.taskUid), { exact: true })).toBeVisible()
  await deleteIndex(uid)
})

test('compaction reports enqueue and monitoring permission failures', async ({ page }) => {
  const uid = `${PREFIX}compact-errors-${Date.now()}`
  await createIndex(uid)
  await page.route(`**/indexes/${uid}/compact`, (route) =>
    route.fulfill({ status: 403, json: { message: 'Forbidden' } }),
  )
  await page.goto(`/indexes/${uid}/settings/general-settings`)
  await page.locator('#app').getByRole('button', { name: 'Compact index' }).click()
  await page.getByLabel(`Type ${uid} to confirm`).fill(uid)
  await page.getByRole('button', { name: 'Compact index' }).last().click()
  await expect(page.getByText('Forbidden', { exact: false }).first()).toBeVisible()
  await expect(page.getByLabel(`Type ${uid} to confirm`)).toHaveCount(0)

  await page.unroute(`**/indexes/${uid}/compact`)
  await page.route(`**/indexes/${uid}/compact`, (route) =>
    route.fulfill({ status: 202, json: { taskUid: 99999, type: 'indexCompaction' } }),
  )
  await page.route('**/tasks/99999', (route) => route.fulfill({ status: 403, json: { message: 'Forbidden' } }))
  await page.locator('#app').getByRole('button', { name: 'Compact index' }).click()
  await page.getByLabel(`Type ${uid} to confirm`).fill(uid)
  await page.getByRole('button', { name: 'Compact index' }).last().click()
  await expect(page.getByText('Compaction was enqueued as task 99999, but this key cannot monitor it.')).toBeVisible()
  await expect(page.getByLabel(`Type ${uid} to confirm`)).toHaveCount(0)

  await page.unroute(`**/tasks/99999`)
  await page.unroute(`**/indexes/${uid}/compact`)
  await page.route(`**/indexes/${uid}/compact`, (route) =>
    route.fulfill({ status: 202, json: { taskUid: 88888, type: 'indexCompaction' } }),
  )
  await page.route('**/tasks/88888', (route) =>
    route.fulfill({ status: 500, json: { message: 'Monitoring service unavailable' } }),
  )
  const compactButton = page.locator('#app').getByRole('button', { name: 'Compact index' })
  await expect(compactButton).toBeEnabled()
  await compactButton.click()
  await page.getByLabel(`Type ${uid} to confirm`).fill(uid)
  await page.getByRole('button', { name: 'Compact index' }).last().click()
  await expect(page.getByText('Compaction was enqueued as task 88888, but monitoring failed.')).toBeVisible()
})

test('map view shows untrusted names as text and filters by the bounds after a user zoom', async ({ page }) => {
  const uid = `${PREFIX}map-${Date.now()}`
  const name = '<img src="x" onerror="window.__mapXss = true">Near the origin'
  await waitForTask((await (await meili.post('/indexes', { data: { uid, primaryKey: 'id' } })).json()) as EnqueuedTask)
  await waitForTask(
    (await (
      await meili.patch(`/indexes/${uid}/settings`, { data: { filterableAttributes: ['_geo'] } })
    ).json()) as EnqueuedTask,
  )
  await waitForTask(
    (await (
      await meili.post(`/indexes/${uid}/documents`, {
        data: [
          { id: 1, name, _geo: { lat: 5, lng: 10 } },
          { id: 2, name: 'Nowhere' },
        ],
      })
    ).json()) as EnqueuedTask,
  )
  await page.route(/^https:\/\/(tile\.openstreetmap\.org|unpkg\.com)\//, (route) => route.abort())
  const filters: string[] = []
  page.on('request', (request) => {
    if (request.url().endsWith(`/indexes/${uid}/search`)) filters.push(request.postDataJSON()?.filter ?? '')
  })

  await page.goto(`/indexes/${uid}/documents`)
  await page.getByRole('button', { name: 'View as map' }).click()
  const markers = page.locator('.leaflet-marker-icon')
  await expect(markers).toHaveCount(1)
  await expect(page.locator('.leaflet-control-scale')).toBeVisible()
  await expect(page.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap')

  await markers.click()
  const popup = page.locator('.leaflet-popup-content')
  await expect(popup).toHaveText(name)
  await expect(popup.locator('img')).toHaveCount(0)
  expect(await page.evaluate(() => 'undefined' === typeof (window as { __mapXss?: boolean }).__mapXss)).toBe(true)
  expect(filters.filter((filter) => filter.includes('_geoBoundingBox'))).toEqual([])

  const filteredSearch = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/indexes/${uid}/search`) &&
      String(response.request().postDataJSON()?.filter).includes('_geoBoundingBox'),
  )
  await page.locator('.leaflet-control-zoom-in').click()
  const response = await filteredSearch
  expect(response.ok()).toBe(true)
  const [north, east, south, west] = String(response.request().postDataJSON().filter)
    .match(/_geoBoundingBox\(\[(.+?)\], \[(.+?)\]\)/)!
    .slice(1)
    .flatMap((corner) => corner.split(',').map(Number))
  expect(north).toBeGreaterThan(south!)
  expect(east).toBeGreaterThan(west!)
  await expect(markers).toHaveCount(1)
  await deleteIndex(uid)
})
