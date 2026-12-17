/// <reference types="node" />

import { expect, request, test, type APIRequestContext, type Page } from '@playwright/test'
import { env } from 'node:process'

const MEILI_URL = env.MEILI_URL ?? 'http://127.0.0.1:7700'
const MASTER_KEY = env.MEILI_MASTER_KEY ?? 'integration-test-master-key'
const TEST_PREFIX = 'meiliweb-e2e-ids-'
const SHARED_E2E_PREFIX = 'meiliweb-e2e-'

type EnqueuedTask = { taskUid: number }
type MeiliTask = { status: 'enqueued' | 'processing' | 'succeeded' | 'failed' | 'canceled'; error?: unknown }
type IndexResult = { uid: string }

let meili: APIRequestContext
let protectedIndexes: string[]

const login = async (page: Page) => {
  await page.goto('/login')
  await page.locator('input[type="url"]').fill(MEILI_URL)
  await page.locator('input[type="password"]').fill(MASTER_KEY)
  await page.getByRole('button', { name: 'Connect' }).click()
  await expect(page).toHaveURL(/\/indexes$/)
}

const indexNames = async () => {
  const response = await meili.get('/indexes?limit=1000')
  expect(response.ok()).toBeTruthy()
  const { results } = (await response.json()) as { results: IndexResult[] }
  return results.map(({ uid }) => uid).sort()
}

const waitForTask = async ({ taskUid }: EnqueuedTask) => {
  await expect
    .poll(
      async () => {
        const response = await meili.get(`/tasks/${taskUid}`)
        expect(response.ok()).toBeTruthy()
        return (await response.json()) as MeiliTask
      },
      { timeout: 30_000 },
    )
    .toMatchObject({ status: 'succeeded' })
}

const createIndex = async (uid: string, documents: Array<Record<string, unknown>> = []) => {
  const creation = await meili.post('/indexes', { data: { uid, primaryKey: 'id' } })
  expect(creation.status()).toBe(202)
  await waitForTask((await creation.json()) as EnqueuedTask)

  if (documents.length > 0) {
    const addition = await meili.post(`/indexes/${encodeURIComponent(uid)}/documents`, { data: documents })
    expect(addition.status()).toBe(202)
    await waitForTask((await addition.json()) as EnqueuedTask)
  }
}

const deleteIndex = async (uid: string) => {
  const deletion = await meili.delete(`/indexes/${encodeURIComponent(uid)}`)
  if (deletion.status() === 404) return
  expect(deletion.status()).toBe(202)
  await waitForTask((await deletion.json()) as EnqueuedTask)
}

const cleanOwnIndexes = async () => {
  const names = await indexNames()
  await Promise.all(names.filter((uid) => uid.startsWith(TEST_PREFIX)).map(deleteIndex))
}

const expectProtectedIndexesUnchanged = async () => {
  const current = (await indexNames()).filter((uid) => !uid.startsWith(SHARED_E2E_PREFIX))
  expect(current).toEqual(protectedIndexes)
}

test.beforeAll(async () => {
  meili = await request.newContext({
    baseURL: MEILI_URL,
    extraHTTPHeaders: { Authorization: `Bearer ${MASTER_KEY}` },
  })
  const health = await meili.get('/health')
  expect(health.ok(), `Meilisearch is not ready at ${MEILI_URL}`).toBeTruthy()
  await cleanOwnIndexes()
  protectedIndexes = (await indexNames()).filter((uid) => !uid.startsWith(SHARED_E2E_PREFIX))
})

test.afterEach(async () => {
  await cleanOwnIndexes()
  await expectProtectedIndexesUnchanged()
})

test.afterAll(async () => meili.dispose())

test.beforeEach(async ({ page }) => login(page))

test('creates an index with the requested primary key and leaves existing indexes alone', async ({ page }) => {
  const uid = `${TEST_PREFIX}create-${Date.now()}`

  await page.goto('/indexes/create')
  await page.getByLabel('Index name').fill(uid)
  await page.getByLabel('Primary key').fill('movie_id')
  await page.locator('button[type="submit"]').click()

  await expect(page).toHaveURL(new RegExp(`/indexes/${uid}/documents$`))
  const response = await meili.get(`/indexes/${uid}`)
  expect(response.ok()).toBeTruthy()
  await expect(response.json()).resolves.toMatchObject({ uid, primaryKey: 'movie_id' })
  await expectProtectedIndexesUnchanged()
})

test('imports, searches, and deletes only documents in the selected index', async ({ page }) => {
  const uid = `${TEST_PREFIX}documents-${Date.now()}`
  const documents = [
    { id: 1, title: 'E2E Northern Lights', category: 'science' },
    { id: 2, title: 'E2E Desert Wind', category: 'fiction' },
  ]
  await createIndex(uid)

  await page.goto(`/indexes/${uid}/settings/import-documents`)
  await page.getByLabel('File to import').setInputFiles({
    name: 'documents.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(documents)),
  })
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page).toHaveURL(new RegExp(`/indexes/${uid}/documents$`), { timeout: 30_000 })

  const stored = await meili.get(`/indexes/${uid}/documents?limit=100`)
  expect(stored.ok()).toBeTruthy()
  await expect(stored.json()).resolves.toMatchObject({ results: documents, total: 2 })

  await page.getByPlaceholder('Search...').fill('Northern Lights')
  await expect(page.getByRole('heading', { name: 'E2E Northern Lights', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'E2E Desert Wind', exact: true })).toBeHidden()

  await page.goto(`/indexes/${uid}/settings/general-settings`)
  await page.getByRole('button', { name: 'Delete all documents' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('button', { name: 'Yes, delete forever' })).toBeHidden()
  expect((await (await meili.get(`/indexes/${uid}/documents?limit=0`)).json()).total).toBe(2)

  await page.getByRole('button', { name: 'Delete all documents' }).click()
  await page.getByRole('button', { name: 'Yes, delete forever' }).click()
  await expect(page).toHaveURL(new RegExp(`/indexes/${uid}/documents$`), { timeout: 30_000 })
  await expect.poll(async () => (await (await meili.get(`/indexes/${uid}/documents?limit=0`)).json()).total).toBe(0)
  await expectProtectedIndexesUnchanged()
})

test('updates only the chosen setting and honors a canceled confirmation', async ({ page }) => {
  const uid = `${TEST_PREFIX}settings-${Date.now()}`
  await createIndex(uid, [{ id: 1, title: 'One', description: 'First document' }])
  const original = await (await meili.get(`/indexes/${uid}/settings`)).json()

  await page.goto(`/indexes/${uid}/settings/searchable-attributes`)
  const editor = page.getByLabel('Searchable attributes, separated by new lines')
  const submit = page.getByRole('button', { name: 'Submit', exact: true })
  await editor.fill('title\ndescription')
  await submit.click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('button', { name: 'Confirm' })).toBeHidden()
  expect(await (await meili.get(`/indexes/${uid}/settings/searchable-attributes`)).json()).toEqual(['*'])

  await submit.click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect
    .poll(async () => (await meili.get(`/indexes/${uid}/settings/searchable-attributes`)).json())
    .toEqual(['title', 'description'])

  const updated = await (await meili.get(`/indexes/${uid}/settings`)).json()
  expect({ ...updated, searchableAttributes: original.searchableAttributes }).toEqual(original)
  await expectProtectedIndexesUnchanged()
})

test('submits ranking rules in the order left by drag and drop', async ({ page }) => {
  const uid = `${TEST_PREFIX}ranking-${Date.now()}`
  await createIndex(uid)
  const initial = (await (await meili.get(`/indexes/${uid}/settings/ranking-rules`)).json()) as string[]

  await page.goto(`/indexes/${uid}/settings/ranking-rules`)
  const rules = page.getByRole('treeitem')
  await expect(rules).toHaveCount(initial.length)
  await rules.last().dragTo(rules.first())
  await page.getByPlaceholder('e.g. price or publication_year').fill('price')
  await page.getByRole('button', { name: 'Add rule' }).click()
  await rules.last().dragTo(rules.nth(1))
  await expect(rules.nth(1)).toContainText('price')

  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect
    .poll(async () => (await meili.get(`/indexes/${uid}/settings/ranking-rules`)).json())
    .toEqual([initial.at(-1), 'price:asc', ...initial.slice(0, -1)])
})

test('swaps two indexes from the list and settings while preserving their names', async ({ page }) => {
  const suffix = Date.now()
  const source = `${TEST_PREFIX}swap-source-${suffix}`
  const target = `${TEST_PREFIX}swap-target-${suffix}`
  const sourceDocuments = [{ id: 1, title: 'Source content' }]
  const targetDocuments = [
    { id: 2, title: 'Target content' },
    { id: 3, title: 'More target content' },
  ]
  await createIndex(source, sourceDocuments)
  await createIndex(target, targetDocuments)

  const documents = async (uid: string) =>
    ((await (await meili.get(`/indexes/${uid}/documents?limit=100`)).json()) as { results: Array<unknown> }).results

  await page.goto('/indexes')
  const sourceRow = page.getByRole('row').filter({ hasText: source })
  await sourceRow.getByRole('button', { name: 'Open menu' }).click()
  await page.getByRole('menuitem').filter({ hasText: 'Swap with…' }).click()
  await page.getByLabel('Index to swap with').selectOption(target)
  await page.getByRole('button', { name: 'Swap indexes' }).click()

  await expect.poll(() => documents(source)).toEqual(targetDocuments)
  expect(await documents(target)).toEqual(sourceDocuments)
  expect((await meili.get(`/indexes/${source}`)).ok()).toBeTruthy()
  expect((await meili.get(`/indexes/${target}`)).ok()).toBeTruthy()

  await page.goto(`/indexes/${source}/settings/general-settings`)
  await page.getByRole('button', { name: 'Swap with another index' }).click()
  await page.getByLabel('Index to swap with').selectOption(target)
  await page.getByRole('button', { name: 'Swap indexes' }).click()

  await expect(page).toHaveURL(new RegExp(`/indexes/${source}/documents$`), { timeout: 30_000 })
  await expect.poll(() => documents(source)).toEqual(sourceDocuments)
  expect(await documents(target)).toEqual(targetDocuments)
  await expectProtectedIndexesUnchanged()
})

test('duplicates, renames, and deletes an index without altering its source', async ({ page }) => {
  test.setTimeout(120_000)
  const suffix = Date.now()
  const source = `${TEST_PREFIX}source-${suffix}`
  const copy = `${TEST_PREFIX}copy-${suffix}`
  const renamed = `${TEST_PREFIX}renamed-${suffix}`
  const documents = [{ id: 1, title: 'Source document' }]
  await createIndex(source, documents)
  const sourceSettings = await (await meili.get(`/indexes/${source}/settings`)).json()

  await page.goto(`/indexes/${source}/settings/general-settings`)
  await page.getByLabel('New index name').nth(1).fill(copy)
  await page.getByRole('button', { name: 'Duplicate index' }).click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page).toHaveURL(new RegExp(`/indexes/${copy}/documents$`), { timeout: 60_000 })
  expect((await meili.get(`/indexes/${source}`)).ok()).toBeTruthy()
  expect((await meili.get(`/indexes/${copy}`)).ok()).toBeTruthy()
  expect(await (await meili.get(`/indexes/${copy}/documents?limit=100`)).json()).toMatchObject({ results: documents })
  expect(await (await meili.get(`/indexes/${copy}/settings`)).json()).toEqual(sourceSettings)

  await page.goto(`/indexes/${copy}/settings/general-settings`)
  await page.getByLabel('New index name').first().fill(renamed)
  await page.getByRole('button', { name: 'Rename index' }).click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page).toHaveURL(new RegExp(`/indexes/${renamed}/documents$`), { timeout: 60_000 })
  expect((await meili.get(`/indexes/${copy}`)).status()).toBe(404)
  expect((await meili.get(`/indexes/${renamed}`)).ok()).toBeTruthy()

  await page.goto(`/indexes/${renamed}/settings/general-settings`)
  await page.getByRole('button', { name: 'Delete index' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('button', { name: 'Yes, delete forever' })).toBeHidden()
  expect((await meili.get(`/indexes/${renamed}`)).ok()).toBeTruthy()
  await page.getByRole('button', { name: 'Delete index' }).click()
  await page.getByRole('button', { name: 'Yes, delete forever' }).click()
  await expect(page).toHaveURL(/\/indexes$/, { timeout: 30_000 })
  expect((await meili.get(`/indexes/${renamed}`)).status()).toBe(404)

  expect(await (await meili.get(`/indexes/${source}/documents?limit=100`)).json()).toMatchObject({ results: documents })
  expect(await (await meili.get(`/indexes/${source}/settings`)).json()).toEqual(sourceSettings)
  await expectProtectedIndexesUnchanged()
})
