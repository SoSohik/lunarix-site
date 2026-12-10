import type { SupabaseClient } from '@supabase/supabase-js'

import { parseConfig, type ContentBackend, type CloudConfig } from '../../../supabase/functions/_shared/content'
export * from '../../../supabase/functions/_shared/content'

const knownErrors = [
  'backend_pending', 'account_banned', 'queue_disabled', 'not_authenticated', 'second_factor_required',
  'invalid_document', 'invalid_target', 'invalid_selection', 'incompatible', 'dependencies_required',
  'not_found', 'stale_request', 'rate_limited', 'limit_reached', 'upstream_unavailable', 'generic',
] as const
export type ContentError = typeof knownErrors[number]
export function contentError(error: unknown): ContentError {
  const message = error instanceof Error ? error.message : ''
  return knownErrors.includes(message as ContentError) ? message as ContentError : 'generic'
}
export function createSupabaseContent(sb: SupabaseClient): ContentBackend {
  const call = async (action: string, payload: object = {}) => {
    const { data, error } = await sb.rpc('content_sync', { p_action: action, p_payload: payload })
    if (error) throw new Error(error.code === 'PGRST202' || error.code === '42883' ? 'backend_pending' : 'generic')
    if (!data || typeof data !== 'object') throw new Error('generic')
    if (data.error) throw new Error(contentError(new Error(data.error)))
    return data
  }
  return {
    contentStatus: () => call('status'),
    async contentConfigs() { return (await call('list_configs')).configs },
    async saveContentConfig(document, id) { return (await call('save_config', { document: parseConfig(document), ...(id ? { id } : {}) })).config },
    async deleteContentConfig(id) { await call('delete_config', { id }) },
    async contentQueue() { return (await call('list_queue')).items },
    async retryContent(id, attempt) { await call('retry', { id, attempt }) },
    async enqueueContent(request) {
      const { data, error } = await sb.functions.invoke('content-queue', { body: request })
      if (data?.error) throw new Error(contentError(new Error(data.error)))
      if (error) {
        // Supabase FunctionsHttpError preserves the safe structured rejection body.
        let code = 'generic'
        if ('context' in error && error.context instanceof Response) {
          try { code = (await error.context.json()).error } catch { /* no server detail leakage */ }
        }
        throw new Error(contentError(new Error(code)))
      }
      if (!data?.ok) throw new Error('generic')
    },
  }
}

/** Demo never pretends to enqueue or install into a real launcher. */
export function createMockContent(options: {
  authorize(): string
  read(): CloudConfig[]
  write(configs: CloudConfig[]): void
}): ContentBackend {
  const own = () => { options.authorize(); return options.read() }
  return {
    async contentStatus() { own(); return { enabled: false } },
    async contentConfigs() { return structuredClone(own()) },
    async saveContentConfig(document, id) {
      const configs = own(), parsed = parseConfig(document)
      const existing = id ? configs.find((c) => c.id === id) : undefined
      if (id && !existing) throw new Error('not_found')
      const config = { id: existing?.id ?? crypto.randomUUID(), name: parsed.name, document: parsed, updated_at: new Date().toISOString() }
      options.write([...configs.filter((c) => c.id !== config.id), config])
      return config
    },
    async deleteContentConfig(id) { options.write(own().filter((c) => c.id !== id)) },
    async contentQueue() { own(); throw new Error('queue_disabled') },
    async enqueueContent() { own(); throw new Error('queue_disabled') },
    async retryContent() { own(); throw new Error('queue_disabled') },
  }
}
