/// <reference types="node" />

import { expect, request, test, type APIRequestContext, type Page } from '@playwright/test'
import { env } from 'node:process'

const MEILI_URL = env.MEILI_URL ?? 'http://127.0.0.1:7700'
const MASTER_KEY = env.MEILI_MASTER_KEY ?? 'integration-test-master-key'
const TEST_KEY_PREFIX = 'meiliweb-e2e-'

const ACTION_GROUPS = {
  Search: ['search'],
  Documents: ['documents.get', 'documents.add', 'documents.delete'],
  Indexes: ['indexes.get', 'indexes.create', 'indexes.update', 'indexes.delete', 'indexes.swap', 'indexes.compact'],
  Tasks: ['tasks.get', 'tasks.cancel', 'tasks.delete'],
  Keys: ['keys.get', 'keys.create', 'keys.update', 'keys.delete'],
  Webhooks: ['webhooks.get', 'webhooks.create', 'webhooks.update', 'webhooks.delete'],
  Settings: ['settings.get', 'settings.update'],
  Metadata: ['fields.post'],
  'Misc.': ['version', 'stats.get', 'dumps.create', 'snapshots.create'],
} as const

const ALL_ACTIONS = Object.values(ACTION_GROUPS).flat()

type ApiKey = {
  uid: string
  name: string | null
  actions: string[]
  indexes: string[]
  expiresAt: string | null
}

let meili: APIRequestContext

const actionInput = (page: Page, action: string) => page.locator(`input[type="checkbox"][value="${action}"]`)

const selectedActions = async (page: Page) => {
  const selected: string[] = []
  for (const action of ALL_ACTIONS) {
    if (await actionInput(page, action).isChecked()) selected.push(action)
  }
  return selected
}

const login = async (page: Page) => {
  await page.goto('/login')
  await page.locator('input[type="url"]').fill(MEILI_URL)
  await page.locator('input[type="password"]').fill(MASTER_KEY)
  await page.getByRole('button', { name: 'Connect' }).click()
  await expect(page).toHaveURL(/\/indexes$/)
}

const cleanTestKeys = async () => {
  const response = await meili.get('/keys?limit=1000')
  expect(response.ok()).toBeTruthy()
  const { results } = (await response.json()) as { results: ApiKey[] }
  await Promise.all(
    results
      .filter(({ name }) => name?.startsWith(TEST_KEY_PREFIX))
      .map(async ({ uid }) => {
        const deletion = await meili.delete(`/keys/${uid}`)
        expect(deletion.status()).toBe(204)
      }),
  )
}

test.beforeAll(async () => {
  meili = await request.newContext({
    baseURL: MEILI_URL,
    extraHTTPHeaders: { Authorization: `Bearer ${MASTER_KEY}` },
  })
  const health = await meili.get('/health')
  expect(health.ok(), `Meilisearch is not ready at ${MEILI_URL}`).toBeTruthy()
  await cleanTestKeys()
})

test.afterEach(cleanTestKeys)
test.afterAll(async () => meili.dispose())

test.beforeEach(async ({ page }) => {
  await login(page)
  await page.goto('/keys/create')
  await expect(page.getByRole('heading', { name: 'Create API Key' })).toBeVisible()
})

test('permission presets and group toggles select the exact exposed actions', async ({ page }) => {
  const createButton = page.getByRole('button', { name: 'Create API key' })
  const resetButton = page.getByRole('button', { name: 'Reset' })

  await expect(createButton).toBeDisabled()
  await expect(resetButton).toBeDisabled()

  await page.getByRole('button', { name: 'Search only' }).click()
  await expect(page.getByRole('button', { name: 'Search only' })).toHaveAttribute('aria-pressed', 'true')
  expect(await selectedActions(page)).toEqual(['search'])

  await page.getByRole('button', { name: 'Manage documents' }).click()
  await expect(page.getByRole('button', { name: 'Manage documents' })).toHaveAttribute('aria-pressed', 'true')
  expect(await selectedActions(page)).toEqual([...ACTION_GROUPS.Documents])

  await page.getByRole('button', { name: 'Full administration' }).click()
  await expect(page.getByRole('button', { name: 'Full administration' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel('All indexes')).toBeChecked()
  await expect(page.getByText('Broad access', { exact: true })).toBeVisible()

  await resetButton.click()
  await expect(page.getByLabel('All indexes')).not.toBeChecked()
  expect(await selectedActions(page)).toEqual([])

  for (const [group, actions] of Object.entries(ACTION_GROUPS)) {
    await page.locator('dt').getByRole('button', { name: group, exact: true }).click()
    expect(await selectedActions(page)).toEqual([...actions])

    await page.locator('dt').getByRole('button', { name: group, exact: true }).click()
    expect(await selectedActions(page)).toEqual([])
  }

  const adminName = `${TEST_KEY_PREFIX}admin-${Date.now()}`
  await page.getByLabel('Name').fill(adminName)
  await page.getByRole('button', { name: 'Full administration' }).click()
  await createButton.click()
  await expect(page.getByText('Your key was successfully created!')).toBeVisible()

  const keysResponse = await meili.get('/keys?limit=1000')
  const { results } = (await keysResponse.json()) as { results: ApiKey[] }
  expect(results.find(({ name }) => name === adminName)).toMatchObject({ actions: ['*'], indexes: ['*'] })
})

test('all 28 exposed actions survive the create and list round trip', async ({ page }) => {
  const name = `${TEST_KEY_PREFIX}${Date.now()}`
  const description = 'Exercises every permission exposed by Meiliweb'

  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Description').fill(description)
  for (const action of ALL_ACTIONS) await actionInput(page, action).check({ force: true })
  await page.getByLabel('All indexes').check()

  expect(await selectedActions(page)).toEqual(ALL_ACTIONS)
  await page.getByRole('button', { name: 'Create API key' }).click()

  await expect(page.getByText('Your key was successfully created!')).toBeVisible()
  const uid = (
    await page
      .getByText('UID')
      .locator('..')
      .locator('..')
      .getByText(/[0-9a-f-]{36}/)
      .textContent()
  )?.trim()
  expect(uid).toMatch(/^[0-9a-f-]{36}$/)

  const response = await meili.get(`/keys/${uid}`)
  expect(response.ok()).toBeTruthy()
  const key = (await response.json()) as ApiKey
  expect(key).toMatchObject({
    name,
    actions: ALL_ACTIONS,
    indexes: ['*'],
    expiresAt: null,
  })

  await page.getByRole('link', { name: 'Done' }).click()
  await expect(page).toHaveURL(/\/keys$/)
  const row = page.getByRole('row').filter({ hasText: name })
  await expect(row).toContainText(description)
  await expect(row).toContainText('All indexes')
  await row.getByText('View exact actions').click()
  for (const action of ALL_ACTIONS) await expect(row.getByText(action, { exact: true })).toBeVisible()
})

test('revoke can be canceled and then confirmed', async ({ page }) => {
  const name = `${TEST_KEY_PREFIX}${Date.now()}`
  const creation = await meili.post('/keys', {
    data: { name, actions: ['search'], indexes: ['*'], expiresAt: null },
  })
  expect(creation.status()).toBe(201)
  const { uid } = (await creation.json()) as ApiKey

  await page.goto('/keys')
  const row = page.getByRole('row').filter({ hasText: name })
  await expect(row).toBeVisible()

  await row.getByRole('button', { name: 'Open menu' }).click()
  await page.getByRole('menuitem').getByText('Revoke key').click()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(row).toBeVisible()
  expect((await meili.get(`/keys/${uid}`)).status()).toBe(200)

  await row.getByRole('button', { name: 'Open menu' }).click()
  await page.getByRole('menuitem').getByText('Revoke key').click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(row).toBeHidden()
  expect((await meili.get(`/keys/${uid}`)).status()).toBe(404)
})

test('key name and description can be updated from the list', async ({ page }) => {
  const initialName = `${TEST_KEY_PREFIX}edit-${Date.now()}`
  const updatedName = `${initialName}-renamed`
  const updatedDescription = 'Updated description via E2E'
  const creation = await meili.post('/keys', {
    data: { name: initialName, description: 'Initial', actions: ['search'], indexes: ['*'], expiresAt: null },
  })
  expect(creation.status()).toBe(201)
  const { uid } = (await creation.json()) as ApiKey

  await page.goto('/keys')
  const row = page.getByRole('row').filter({ hasText: initialName })
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: 'Open menu' }).click()
  await page.getByRole('menuitem').getByText('Edit details').click()

  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Name').fill(updatedName)
  await dialog.getByLabel('Description').fill(updatedDescription)
  await dialog.getByRole('button', { name: 'Save' }).click()

  await expect(dialog).toBeHidden()
  await expect(page.getByRole('row').filter({ hasText: updatedName })).toContainText(updatedDescription)
  const updated = (await (await meili.get(`/keys/${uid}`)).json()) as ApiKey
  expect(updated).toMatchObject({ name: updatedName, description: updatedDescription })
})
