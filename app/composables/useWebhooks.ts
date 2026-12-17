import type { Webhook as SdkWebhook, WebhookUpdatePayload } from 'meilisearch'
import { useMeiliClient } from './useMeiliClient'

/**
 * Webhooks are global to a Meilisearch instance (not per-index).
 *
 * @see https://www.meilisearch.com/docs/reference/api/webhooks
 */
export type Webhook = Omit<SdkWebhook, 'url' | 'headers'> & {
  url: string | null
  headers?: Record<string, string> | null
}

/**
 * Meilisearch redacts the value of sensitive headers (e.g. `Authorization`) in
 * its responses, replacing the secret with a string containing this marker.
 * We use it to detect values that must NOT be sent back on update, otherwise we
 * would overwrite the real secret with its masked representation.
 */
export const WEBHOOK_REDACTION_MARKER = 'XXX...'

/** Meilisearch caps the number of editable (user-defined) webhooks. */
export const WEBHOOK_MAX_EDITABLE = 5

export const isRedactedHeaderValue = (value: string) => value.includes(WEBHOOK_REDACTION_MARKER)

export const useWebhooks = () => {
  const meili = useMeiliClient()

  const list = () => meili.getWebhooks() as Promise<{ results: Webhook[] }>

  const get = (uuid: string) => meili.getWebhook(uuid) as Promise<Webhook>

  const create = (body: { url: string; headers?: Record<string, string> }) =>
    meili.createWebhook(body) as Promise<Webhook>

  /**
   * `headers` is merged server-side, not replaced: omitting a key keeps its
   * current value, and a `null` value removes the header. The caller is
   * responsible for omitting unchanged (redacted) secrets and setting removed
   * headers to `null`.
   */
  const update = (uuid: string, body: { url?: string; headers?: Record<string, string | null> }) =>
    meili.updateWebhook(uuid, body as unknown as WebhookUpdatePayload) as Promise<Webhook>

  const remove = (uuid: string) => meili.deleteWebhook(uuid)

  return { list, get, create, update, remove }
}
