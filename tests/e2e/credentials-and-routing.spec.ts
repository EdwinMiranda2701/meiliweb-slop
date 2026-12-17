/// <reference types="node" />

import { expect, request, test, type APIRequestContext, type Page } from '@playwright/test'
import { env } from 'node:process'

const MEILI_URL = env.MEILI_URL ?? 'http://127.0.0.1:7700'
const MASTER_KEY = env.MEILI_MASTER_KEY ?? 'integration-test-master-key'
const TEST_KEY_NAME = `meiliweb-e2e-credentials-${Date.now()}`

type ApiKey = {
  uid: string
  key: string
}

type StoredCredentials = {
  id: string
  baseUri: string
  accessKey: string
  name?: string
}

let meili: APIRequestContext
let restrictedKey: ApiKey
let initialIndexUids: string[]

const getIndexUids = async () => {
  const response = await meili.get('/indexes?limit=1000')
  expect(response.ok()).toBeTruthy()
  const body = (await response.json()) as { results: { uid: string }[] }
  return body.results.map(({ uid }) => uid).sort()
}

const login = async (page: Page, accessKey: string, name: string) => {
  await page.goto('/login')
  await page.locator('input[type="url"]').fill(MEILI_URL)
  await page.locator('input[type="password"]').fill(accessKey)
  await page.locator('input[type="text"]').fill(name)
  await page.getByRole('button', { name: 'Connect' }).click()
  await expect(page).toHaveURL(/\/indexes$/)
  await expect(page.getByRole('heading', { name: 'Indexes' })).toBeVisible()
}

const storedCredentials = async (page: Page) =>
  page.evaluate(() => {
    const current = JSON.parse(localStorage.getItem('credentials-current') ?? 'null') as StoredCredentials | null
    const all = JSON.parse(localStorage.getItem('credentials-all') ?? '[]') as [string, StoredCredentials][]
    return { current, all }
  })

const openInstanceMenu = async (page: Page) => page.getByRole('banner').getByRole('button').first().click()

test.beforeAll(async () => {
  meili = await request.newContext({
    baseURL: MEILI_URL,
    extraHTTPHeaders: { Authorization: `Bearer ${MASTER_KEY}` },
  })
  const health = await meili.get('/health')
  expect(health.ok(), `Meilisearch is not ready at ${MEILI_URL}`).toBeTruthy()
  initialIndexUids = await getIndexUids()

  const creation = await meili.post('/keys', {
    data: {
      name: TEST_KEY_NAME,
      actions: ['version', 'indexes.get', 'stats.get'],
      indexes: ['*'],
      expiresAt: null,
    },
  })
  expect(creation.status()).toBe(201)
  restrictedKey = (await creation.json()) as ApiKey
})

test.afterAll(async () => {
  try {
    const deletion = await meili.delete(`/keys/${restrictedKey.uid}`)
    expect(deletion.status()).toBe(204)
    expect(await getIndexUids()).toEqual(initialIndexUids)
  } finally {
    await meili.dispose()
  }
})

test('protected routes require valid credentials and login persists only a successful connection', async ({ page }) => {
  for (const route of [
    '/indexes',
    '/keys',
    '/tasks',
    '/tasks/batches',
    '/backup',
    '/backup/dumps',
    '/backup/snapshots',
    '/dumps',
    '/snapshots',
    '/webhooks',
  ]) {
    await page.goto(route)
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('heading', { name: 'Connect to your Meilisearch Instance' })).toBeVisible()
  }

  await page.locator('input[type="url"]').fill(MEILI_URL)
  await page.locator('input[type="password"]').fill('not-a-valid-key')
  await page.locator('input[type="text"]').fill('Must not be saved')
  await page.getByRole('button', { name: 'Connect' }).click()

  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByText('An error occured.', { exact: true })).toBeVisible()
  expect(await storedCredentials(page)).toEqual({ current: null, all: [] })

  await page.locator('input[type="password"]').fill(MASTER_KEY)
  await page.locator('input[type="text"]').fill('Primary instance')
  await page.getByRole('button', { name: 'Connect' }).click()
  await expect(page).toHaveURL(/\/indexes$/)

  const stored = await storedCredentials(page)
  expect(stored.current).toMatchObject({ baseUri: MEILI_URL, accessKey: MASTER_KEY, name: 'Primary instance' })
  expect(stored.current?.id).toBeTruthy()
  expect(stored.all).toEqual([[stored.current?.id, stored.current]])
})

test('legacy and fallback routes resolve to the explicit English-language pages', async ({ page }) => {
  await login(page, MASTER_KEY, 'Routing instance')

  await page.goto('/keys/settings/create?source=legacy#permissions')
  await expect(page).toHaveURL(/\/keys\/create\?source=legacy#permissions$/)
  await expect(page.getByRole('heading', { name: 'Create API Key' })).toBeVisible()

  await page.goto('/keys/settings/create-token?source=legacy#rules')
  await expect(page).toHaveURL(/\/keys\/tenant-token\?source=legacy#rules$/)
  await expect(page.getByRole('heading', { name: 'Generate tenant token' })).toBeVisible()

  await page.goto('/dumps?source=legacy#history')
  await expect(page).toHaveURL(/\/backup\/dumps\?source=legacy#history$/)
  await expect(page.getByRole('heading', { name: 'Backup' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Dumps' })).toHaveAttribute('aria-current', 'page')

  await page.goto('/snapshots?source=legacy#history')
  await expect(page).toHaveURL(/\/backup\/snapshots\?source=legacy#history$/)
  await expect(page.getByRole('heading', { name: 'Backup' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Snapshots' })).toHaveAttribute('aria-current', 'page')

  for (const removedRoute of ['/route-that-does-not-exist', '/network', '/experimental-features']) {
    await page.goto(removedRoute)
    await expect(page).toHaveURL(/\/indexes$/)
  }
  await expect(page.getByRole('heading', { name: 'Indexes' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Global' })).toContainText('IndexesAccess KeysTasksBackupWebhooks')
})

test('switching credentials remounts the same route and discards instance-specific page state', async ({ page }) => {
  await login(page, MASTER_KEY, 'Primary instance')
  await login(page, restrictedKey.key, 'Restricted instance')

  const beforeSwitch = await storedCredentials(page)
  expect(beforeSwitch.all).toHaveLength(2)
  expect(beforeSwitch.current).toMatchObject({ accessKey: restrictedKey.key, name: 'Restricted instance' })

  await page.goto('/keys/create')
  await page.getByLabel('Name').fill('state that must not cross instances')
  await openInstanceMenu(page)
  await page.getByRole('menuitem', { name: /^Primary instance/ }).click()

  await expect(page).toHaveURL(/\/keys\/create$/)
  await expect(page.getByLabel('Name')).toHaveValue('')
  await expect(page.getByRole('link', { name: /^Primary instance/ })).toBeVisible()

  const afterSwitch = await storedCredentials(page)
  expect(afterSwitch.current).toMatchObject({ accessKey: MASTER_KEY, name: 'Primary instance' })
  expect(afterSwitch.all).toHaveLength(2)
})

test('signing out clears the active credential and every saved instance', async ({ page }) => {
  await login(page, MASTER_KEY, 'Primary instance')
  await login(page, restrictedKey.key, 'Restricted instance')
  expect((await storedCredentials(page)).all).toHaveLength(2)

  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('button', { name: 'Confirm' }).click()

  await expect(page).toHaveURL(/\/login$/)
  expect(await storedCredentials(page)).toEqual({ current: null, all: [] })
  await page.goto('/indexes')
  await expect(page).toHaveURL(/\/login$/)
})
