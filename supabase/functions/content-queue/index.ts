// REVIEW ONLY: owner must approve deployment, SQL contract, queue enablement.
import { contentQueueResponse, type Deps } from './handler.ts'
import { boundedJson } from './resolver.ts'

declare const Deno: { env: { get(key: string): string | undefined }; serve(handler: (r: Request) => Promise<Response>): void }
const env = (key: string) => Deno.env.get(key) ?? ''
const base = env('SUPABASE_URL')
const anon = env('SUPABASE_ANON_KEY')
const service = env('SUPABASE_SERVICE_ROLE_KEY')
const call = async (path: string, token: string, key: string, body?: unknown) => {
  const r = await fetch(`${base}${path}`, { method: body === undefined ? 'GET' : 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000), headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  if (!r.ok) return { error: 'backend_pending' }
  return await boundedJson(r, 128 * 1024)
}
const deps: Deps = {
  allowedOrigins: env('CONTENT_QUEUE_ALLOWED_ORIGINS').split(',').map((s) => s.trim()).filter(Boolean),
  async getUser(token) {
    const value = await call('/auth/v1/user', token, anon) as { id?: unknown }
    return typeof value.id === 'string' && /^[0-9a-f-]{36}$/i.test(value.id) ? { id: value.id } : null
  },
  async authorize(token) { return await call('/rest/v1/rpc/content_sync', token, anon, { p_action: 'authorize_enqueue', p_payload: {} }) as Awaited<ReturnType<Deps['authorize']>> },
  async enqueue(uid, request, files) { return await call('/rest/v1/rpc/content_enqueue_resolved', service, service, { p_user_id: uid, p_request: request, p_files: files }) as Awaited<ReturnType<Deps['enqueue']>> },
}
Deno.serve((r) => contentQueueResponse(r, deps))
