/// <reference types="node" />

import { expect, request, test, type APIRequestContext, type Page } from '@playwright/test'
import { env } from 'node:process'

const MEILI_URL = env.MEILI_URL ?? 'http://127.0.0.1:7700'
const MASTER_KEY = env.MEILI_MASTER_KEY ?? 'integration-test-master-key'
const PREFIX = 'meiliweb-e2e-operations-'

type Task = {
  uid: number
  type: string
  status: string
  details?: { dumpUid?: string }
}

type Webhook = {
  uuid: string
  url: string
  headers: Record<string, string> | null
  isEditable: boolean
}

type Network = {
  self: string | null
  leader: string | null
  remotes: Record<string, { url: string; searchApiKey: string | null; writeApiKey: string | null; status?: string }>
  shards: Record<string, { remotes: string[] }>
}

let meili: APIRequestContext
let networkWasEnabled = false
let initialNetwork: Network

const login = async (page: Page) => {
  await page.goto('/login')
  await page.locator('input[type="url"]').fill(MEILI_URL)
  await page.locator('input[type="password"]').fill(MASTER_KEY)
  await page.getByRole('button', { name: 'Connect' }).click()
  await expect(page).toHaveURL(/\/indexes$/)
}

const json = async <T>(path: string): Promise<T> => {
  const response = await meili.get(path)
  expect(response.ok(), `GET ${path} failed: ${await response.text()}`).toBeTruthy()
  return response.json() as Promise<T>
}

const listTasks = async (query = '') =>
  (await json<{ results: Task[] }>(`/tasks?limit=1000${query ? `&${query}` : ''}`)).results

const waitForTask = async (uid: number) => {
  await expect
    .poll(async () => (await json<Task>(`/tasks/${uid}`)).status, { timeout: 30_000 })
    .toMatch(/^(succeeded|failed|canceled)$/)
  return json<Task>(`/tasks/${uid}`)
}

const listWebhooks = async () => (await json<{ results: Webhook[] }>('/webhooks')).results

const normalizedNetwork = ({ self, leader, remotes, shards }: Network): Network => ({
  self: self ?? null,
  leader: leader ?? null,
  remotes: remotes ?? {},
  shards: shards ?? {},
})

const getNetwork = async () => normalizedNetwork(await json<Network>('/network'))

const patchNetwork = async (data: object) => {
  const response = await meili.patch('/network', { data })
  expect(response.ok(), `PATCH /network failed: ${await response.text()}`).toBeTruthy()
}

const deletePrefixedWebhooks = async () => {
  const hooks = await listWebhooks()
  await Promise.all(
    hooks
      .filter(({ url, isEditable }) => isEditable && url.includes(PREFIX))
      .map(async ({ uuid }) => {
        const response = await meili.delete(`/webhooks/${uuid}`)
        expect(response.ok()).toBeTruthy()
      }),
  )
}

const deletePrefixedNetworkEntries = async () => {
  const current = await getNetwork()
  const shards = Object.fromEntries(
    Object.keys(current.shards)
      .filter((name) => name.startsWith(PREFIX))
      .map((name) => [name, null]),
  )
  if (Object.keys(shards).length) await patchNetwork({ shards })

  const remotes = Object.fromEntries(
    Object.keys(current.remotes)
      .filter((name) => name.startsWith(PREFIX))
      .map((name) => [name, null]),
  )
  if (Object.keys(remotes).length) await patchNetwork({ remotes })
}

test.describe.serial('operational resources', () => {
  test.beforeAll(async () => {
    meili = await request.newContext({
      baseURL: MEILI_URL,
      extraHTTPHeaders: { Authorization: `Bearer ${MASTER_KEY}` },
    })
    expect((await meili.get('/health')).ok(), `Meilisearch is not ready at ${MEILI_URL}`).toBeTruthy()

    const features = await json<{ network: boolean }>('/experimental-features')
    networkWasEnabled = features.network
    if (!networkWasEnabled) {
      const enable = await meili.patch('/experimental-features', { data: { network: true } })
      expect(enable.ok(), `Could not enable the network feature: ${await enable.text()}`).toBeTruthy()
    }

    await deletePrefixedNetworkEntries()
    await deletePrefixedWebhooks()
    initialNetwork = await getNetwork()
  })

  test.afterAll(async () => {
    try {
      await deletePrefixedNetworkEntries()
      await deletePrefixedWebhooks()
      expect(await getNetwork()).toEqual(initialNetwork)
    } finally {
      try {
        if (!networkWasEnabled) {
          const restore = await meili.patch('/experimental-features', { data: { network: false } })
          expect(restore.ok(), `Could not restore the network feature: ${await restore.text()}`).toBeTruthy()
        }
      } finally {
        await meili.dispose()
      }
    }
  })

  test.beforeEach(async ({ page }) => login(page))

  test('tasks page shows the exact index operation without changing other indexes', async ({ page }) => {
    const uid = `${PREFIX}task-${Date.now()}`
    const indexesBefore = await json<{ results: { uid: string }[] }>('/indexes?limit=1000')

    const creation = await meili.post('/indexes', { data: { uid, primaryKey: 'id' } })
    expect(creation.status()).toBe(202)
    const creationTask = (await creation.json()) as { taskUid: number }
    expect(await waitForTask(creationTask.taskUid)).toMatchObject({
      uid: creationTask.taskUid,
      type: 'indexCreation',
      status: 'succeeded',
    })

    await page.goto('/tasks')
    await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
    const row = page.getByRole('row').filter({ hasText: uid })
    await expect(row).toContainText('Index creation')
    await expect(row).toContainText('succeeded')
    await expect(row.getByRole('link', { name: uid })).toHaveAttribute('href', `/indexes/${uid}/documents`)

    const indexesAfter = await json<{ results: { uid: string }[] }>('/indexes?limit=1000')
    expect(indexesAfter.results.map(({ uid }) => uid).sort()).toEqual(
      [...indexesBefore.results.map(({ uid }) => uid), uid].sort(),
    )

    const deletion = await meili.delete(`/indexes/${uid}`)
    expect(deletion.status()).toBe(202)
    await waitForTask(((await deletion.json()) as { taskUid: number }).taskUid)
  })

  test('tasks page follows the next cursor without duplicates and stops at the end', async ({ page }) => {
    const task = (uid: number) => ({
      uid,
      batchUid: uid,
      indexUid: null,
      status: 'succeeded',
      type: 'dumpCreation',
      canceledBy: null,
      details: { dumpUid: `${PREFIX}${uid}` },
      error: null,
      duration: 'PT0.001S',
      enqueuedAt: '2026-01-01T00:00:00Z',
      startedAt: '2026-01-01T00:00:00Z',
      finishedAt: '2026-01-01T00:00:01Z',
    })
    const tasksPage = (from: number, next: number | null) => ({
      results: Array.from({ length: from - (next ?? 0) }, (_, index) => task(from - index)),
      total: 45,
      limit: 20,
      from,
      next,
    })
    const pages = new Map([
      [null, tasksPage(45, 25)],
      ['25', tasksPage(25, 5)],
      ['5', tasksPage(5, null)],
    ])
    const requestedFrom: Array<string | null> = []
    await page.route(
      (url) => url.origin === new URL(MEILI_URL).origin && url.pathname === '/tasks',
      async (route) => {
        const from = new URL(route.request().url()).searchParams.get('from')
        requestedFrom.push(from)
        await route.fulfill({ json: pages.get(from) ?? { results: [], total: 45, limit: 20, from: null, next: null } })
      },
    )

    await page.goto('/tasks')
    const uids = page.locator('tbody tr td:first-child')
    await expect
      .poll(async () => {
        await uids.last().scrollIntoViewIfNeeded()
        return uids.count()
      })
      .toBe(45)
    await uids.last().scrollIntoViewIfNeeded()
    await page.waitForTimeout(500)

    expect(requestedFrom).toEqual([null, '25', '5'])
    expect((await uids.allTextContents()).map(Number)).toEqual(Array.from({ length: 45 }, (_, index) => 45 - index))
  })

  test('dump creation produces only the expected dump task and preserves resources', async ({ page }) => {
    const taskIdsBefore = new Set((await listTasks()).map(({ uid }) => uid))
    const indexesBefore = await json<{ results: { uid: string }[] }>('/indexes?limit=1000')
    const webhooksBefore = await listWebhooks()
    const networkBefore = await getNetwork()

    await page.goto('/backup/dumps')
    await expect(page.getByRole('heading', { name: 'Backup' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Dumps' })).toHaveAttribute('aria-current', 'page')
    await page.getByRole('button', { name: 'Create dump' }).click()
    await page.getByRole('button', { name: 'Confirm' }).click()

    await expect
      .poll(async () => (await listTasks('types=dumpCreation')).filter(({ uid }) => !taskIdsBefore.has(uid)))
      .toHaveLength(1)
    const [createdTask] = (await listTasks('types=dumpCreation')).filter(({ uid }) => !taskIdsBefore.has(uid))
    const task = await waitForTask(createdTask!.uid)
    expect(task).toMatchObject({ type: 'dumpCreation', status: 'succeeded' })
    expect(task.details?.dumpUid).toBeTruthy()
    await expect(page.getByRole('row').filter({ hasText: task.details!.dumpUid! })).toContainText('succeeded')

    expect(await json('/indexes?limit=1000')).toEqual(indexesBefore)
    expect(await listWebhooks()).toEqual(webhooksBefore)
    expect(await getNetwork()).toEqual(networkBefore)
  })

  test('snapshot creation produces only the expected snapshot task and preserves resources', async ({ page }) => {
    const taskIdsBefore = new Set((await listTasks()).map(({ uid }) => uid))
    const indexesBefore = await json<{ results: { uid: string }[] }>('/indexes?limit=1000')
    const webhooksBefore = await listWebhooks()
    const networkBefore = await getNetwork()

    await page.goto('/backup/snapshots')
    await expect(page.getByRole('heading', { name: 'Backup' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Snapshots' })).toHaveAttribute('aria-current', 'page')
    await page.getByRole('button', { name: 'Create snapshot' }).click()
    await page.getByRole('button', { name: 'Confirm' }).click()

    await expect
      .poll(async () => (await listTasks('types=snapshotCreation')).filter(({ uid }) => !taskIdsBefore.has(uid)))
      .toHaveLength(1)
    const [createdTask] = (await listTasks('types=snapshotCreation')).filter(({ uid }) => !taskIdsBefore.has(uid))
    const task = await waitForTask(createdTask!.uid)
    expect(task).toMatchObject({ type: 'snapshotCreation', status: 'succeeded' })
    const row = page.getByRole('row').filter({ hasText: String(createdTask!.uid) })
    await expect(row).toContainText('succeeded')

    expect(await json('/indexes?limit=1000')).toEqual(indexesBefore)
    expect(await listWebhooks()).toEqual(webhooksBefore)
    expect(await getNetwork()).toEqual(networkBefore)
  })

  test('network remote and shard CRUD leaves the original topology unchanged', async ({ page }) => {
    const networkBefore = await getNetwork()
    const remoteName = `${PREFIX}remote-${Date.now()}`
    const shardName = `${PREFIX}shard-${Date.now()}`

    await page.goto('/network')
    await expect(page.getByRole('heading', { name: 'Network', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Add remote' }).click()
    let dialog = page.getByRole('dialog')
    await dialog.getByLabel('Name').fill(remoteName)
    await dialog.getByLabel('URL').fill('http://127.0.0.1:7701')
    await dialog.getByLabel('Search API key').fill('e2e-search-key')
    await dialog.getByLabel('Write API key').fill('e2e-write-key')
    const remotePatch = page.waitForRequest((r) => r.method() === 'PATCH' && r.url().endsWith('/network'))
    await dialog.getByRole('button', { name: 'Submit' }).click()

    // Meilisearch redacts remote API keys when reading /network, so check the keys in the request instead.
    expect((await remotePatch).postDataJSON()).toEqual({
      remotes: {
        [remoteName]: { url: 'http://127.0.0.1:7701', searchApiKey: 'e2e-search-key', writeApiKey: 'e2e-write-key' },
      },
    })
    await expect
      .poll(async () => (await getNetwork()).remotes[remoteName])
      .toMatchObject({ url: 'http://127.0.0.1:7701' })
    const remoteRow = page.getByRole('row').filter({ hasText: remoteName })
    await expect(remoteRow).toContainText('http://127.0.0.1:7701')

    // Keys read back are masked: editing only the URL must not send them, or the real keys would be overwritten.
    await remoteRow.locator('button').first().click()
    dialog = page.getByRole('dialog')
    await dialog.getByLabel('URL').fill('http://127.0.0.1:7702')
    const editPatch = page.waitForRequest((r) => r.method() === 'PATCH' && r.url().endsWith('/network'))
    await dialog.getByRole('button', { name: 'Submit' }).click()
    expect((await editPatch).postDataJSON()).toEqual({ remotes: { [remoteName]: { url: 'http://127.0.0.1:7702' } } })
    await expect(remoteRow).toContainText('http://127.0.0.1:7702')

    await page.getByRole('button', { name: 'Add shard' }).click()
    dialog = page.getByRole('dialog')
    await dialog.getByLabel('Name').fill(shardName)
    // Enter picks the match without submitting the shard form.
    await dialog.locator('input[role="combobox"]').fill(remoteName)
    await dialog.locator('input[role="combobox"]').press('Enter')
    await expect(dialog.getByText(remoteName, { exact: true })).toBeVisible()
    await dialog.getByRole('button', { name: 'Submit' }).click()
    await expect.poll(async () => (await getNetwork()).shards[shardName]).toEqual({ remotes: [remoteName] })
    const shardRow = page.getByRole('row').filter({ hasText: shardName })
    await expect(shardRow).toContainText(remoteName)

    await shardRow.locator('button').last().click()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByRole('button', { name: 'Confirm' })).toBeHidden()
    expect((await getNetwork()).shards[shardName]).toEqual({ remotes: [remoteName] })

    await shardRow.locator('button').last().click()
    await page.getByRole('button', { name: 'Confirm' }).click()
    await expect.poll(async () => (await getNetwork()).shards[shardName]).toBeUndefined()

    await remoteRow.locator('button').last().click()
    await page.getByRole('button', { name: 'Confirm' }).click()
    await expect.poll(async () => (await getNetwork()).remotes[remoteName]).toBeUndefined()
    expect(await getNetwork()).toEqual(networkBefore)
  })

  test('webhook create, update, and delete round trip preserves every other webhook', async ({ page }) => {
    const webhooksBefore = await listWebhooks()
    const url = `https://example.invalid/${PREFIX}${Date.now()}`
    const updatedUrl = `${url}/updated`

    await page.goto('/webhooks')
    await page.getByRole('button', { name: 'Create', exact: true }).click()
    await page.getByLabel('URL').fill(url)
    await page.getByRole('button', { name: 'Add header' }).click()
    await page.getByPlaceholder('Header name').fill('X-Meiliweb-E2E')
    await page.getByPlaceholder('Value').fill('created')
    await page.getByRole('button', { name: 'Submit' }).click()

    await expect.poll(async () => (await listWebhooks()).find((hook) => hook.url === url)).toBeTruthy()
    let hook = (await listWebhooks()).find((hook) => hook.url === url)!
    expect(hook.headers).toEqual({ 'X-Meiliweb-E2E': 'created' })
    await expect(page.getByRole('dialog')).toBeHidden()
    let row = page.getByRole('row').filter({ hasText: url })
    await expect(row).toContainText('1 header')

    await row.locator('button').nth(1).click()
    await page.getByLabel('URL').fill(updatedUrl)
    await page.getByPlaceholder('Value').fill('updated')
    await page.getByRole('button', { name: 'Submit' }).click()
    await expect.poll(async () => (await json<Webhook>(`/webhooks/${hook.uuid}`)).url).toBe(updatedUrl)
    hook = await json<Webhook>(`/webhooks/${hook.uuid}`)
    expect(hook.headers).toEqual({ 'X-Meiliweb-E2E': 'updated' })

    row = page.getByRole('row').filter({ hasText: updatedUrl })
    await row.locator('button').last().click()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByRole('button', { name: 'Confirm' })).toBeHidden()
    expect((await meili.get(`/webhooks/${hook.uuid}`)).status()).toBe(200)

    await row.locator('button').last().click()
    await page.getByRole('button', { name: 'Confirm' }).click()
    await expect.poll(async () => (await meili.get(`/webhooks/${hook.uuid}`)).status()).toBe(404)
    expect(await listWebhooks()).toEqual(webhooksBefore)
  })
})
