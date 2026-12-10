import { boundedJson, parseRequest, resolveRequest, type ResolvedFile } from './resolver.ts'
import type { QueueRequest } from '../_shared/content.ts'
export interface Deps {
  allowedOrigins: string[]
  getUser(token: string): Promise<{ id: string } | null>
  authorize(token: string): Promise<{ enabled?: boolean; error?: string }>
  enqueue(uid: string, request: QueueRequest, files: ResolvedFile[]): Promise<{ ok?: boolean; error?: string }>
  fetcher?: typeof fetch
}
const errors = ['not_authenticated', 'second_factor_required', 'queue_disabled', 'incompatible', 'invalid_target', 'invalid_selection', 'invalid_document', 'dependencies_required', 'rate_limited', 'limit_reached', 'upstream_unavailable', 'backend_pending']
export async function contentQueueResponse(request: Request, deps: Deps): Promise<Response> {
  const origin = request.headers.get('origin')
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
  const reply = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers })
  if (origin && !deps.allowedOrigins.includes(origin)) return reply(403, { error: 'origin_not_allowed' })
  if (origin) headers['Access-Control-Allow-Origin'] = origin
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return reply(405, { error: 'method_not_allowed' })
  const match = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')
  if (!match) return reply(401, { error: 'not_authenticated' })
  try {
    const user = await deps.getUser(match[1])
    if (!user) return reply(401, { error: 'not_authenticated' })
    const permit = await deps.authorize(match[1])
    if (permit.error) throw new Error(permit.error)
    if (!permit.enabled) throw new Error('queue_disabled')
    const parsed = parseRequest(await boundedJson(new Response(request.body, { headers: request.headers }), 64 * 1024))
    const files = await resolveRequest(parsed, deps.fetcher)
    const result = await deps.enqueue(user.id, parsed, files)
    if (result.error) throw new Error(result.error)
    if (!result.ok) throw new Error('backend_pending')
    return reply(200, { ok: true })
  } catch (e) {
    const error = e instanceof Error && errors.includes(e.message) ? e.message : 'upstream_unavailable'
    return reply(error === 'rate_limited' ? 429 : error === 'upstream_unavailable' || error === 'backend_pending' ? 503 : 400, { error })
  }
}
