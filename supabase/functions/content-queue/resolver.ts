import { parseConfig, validSelection, validTarget, type QueueRequest, type Selection, type Target } from '../_shared/content.ts'

export const MAX_FILE_BYTES = 200 * 1024 * 1024
export interface ResolvedFile extends Selection {
  kind: 'mod' | 'resourcepack'
  url: string
  sha512: string
  size: number
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const exact = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).every((k) => keys.includes(k))
export function parseRequest(v: unknown): QueueRequest {
  if (!record(v) || !exact(v, ['kind', 'target', 'selection', 'document']) || !validTarget(v.target) ||
    !exact(v.target as unknown as Record<string, unknown>, ['minecraft', 'loader'])) throw new Error('invalid_target')
  const target = v.target
  if (target.minecraft !== '1.21.11' || target.loader !== 'fabric') throw new Error('incompatible')
  if (v.kind === 'config') {
    if ('selection' in v) throw new Error('invalid_document')
    const document = parseConfig(v.document)
    if (document.minecraft !== target.minecraft || document.loader !== target.loader) throw new Error('incompatible')
    if (!document.mods.length && !document.resourcepacks.length) throw new Error('invalid_document')
    return { kind: 'config', target, document }
  }
  if ((v.kind !== 'mod' && v.kind !== 'resourcepack') || 'document' in v || !validSelection(v.selection) ||
    !v.selection.file_id.endsWith(v.kind === 'mod' ? '.jar' : '.zip')) throw new Error('invalid_selection')
  return { kind: v.kind, target, selection: v.selection }
}
/** Read a bounded body even when upstream/client omits Content-Length. */
export async function boundedJson(response: Response, limit: number): Promise<unknown> {
  if (Number(response.headers.get('content-length')) > limit) { await response.body?.cancel(); throw new Error('invalid_document') }
  const reader = response.body?.getReader()
  if (!reader) throw new Error('invalid_document')
  const chunks: Uint8Array[] = []; let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break
      size += value.length
      if (size > limit) throw new Error('invalid_document')
      chunks.push(value)
    }
  } finally { await reader.cancel() }
  const bytes = new Uint8Array(size); let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) } catch { throw new Error('invalid_document') }
}
export async function resolveRequest(request: QueueRequest, fetcher: typeof fetch = fetch): Promise<ResolvedFile[]> {
  const signal = AbortSignal.timeout(30_000)
  const get = async (path: string) => {
    try {
      const r = await fetcher(`https://api.modrinth.com/v2${path}`, { signal, redirect: 'error', credentials: 'omit', headers: { 'User-Agent': 'Lunarix-Site/1 (SoSohik/lunarix-site)' } })
      if (r.status === 404) throw new Error('invalid_selection')
      if (!r.ok) throw new Error('upstream_unavailable')
      return await boundedJson(r, 1024 * 1024)
    } catch (e) {
      if (e instanceof Error && e.message === 'invalid_selection') throw e
      throw new Error('upstream_unavailable', { cause: e })
    }
  }
  const pins: { kind: 'mod' | 'resourcepack'; selection: Selection }[] = request.kind === 'config'
    ? [...request.document!.mods.map((selection) => ({ kind: 'mod' as const, selection })), ...request.document!.resourcepacks.map((selection) => ({ kind: 'resourcepack' as const, selection }))]
    : [{ kind: request.kind, selection: request.selection! }]
  const files: ResolvedFile[] = []
  for (const { kind, selection } of pins) {
    const project = await get(`/project/${selection.project_id}`)
    const version = await get(`/version/${selection.version_id}`)
    if (!record(project) || project.id !== selection.project_id || project.project_type !== kind ||
      !record(version) || version.id !== selection.version_id || version.project_id !== selection.project_id) throw new Error('invalid_selection')
    const target: Target = request.target
    if (!Array.isArray(version.game_versions) || !version.game_versions.includes(target.minecraft) ||
      !Array.isArray(version.loaders) || !version.loaders.includes(kind === 'mod' ? target.loader : 'minecraft')) throw new Error('incompatible')
    // No implicit unpinned downloads. Required-dependency versions need explicit future resolver support.
    if (!Array.isArray(version.dependencies)) throw new Error('invalid_selection')
    if (version.dependencies.some((d) => record(d) && d.dependency_type === 'required')) throw new Error('dependencies_required')
    if (!Array.isArray(version.files)) throw new Error('invalid_selection')
    const matches = version.files.filter((f) => record(f) && f.filename === selection.file_id)
    if (matches.length !== 1) throw new Error('invalid_selection')
    const f = matches[0] as Record<string, unknown>
    const url = `https://cdn.modrinth.com/data/${selection.project_id}/versions/${selection.version_id}/${selection.file_id}`
    if (f.url !== url || !Number.isSafeInteger(f.size) || (f.size as number) < 1 || (f.size as number) > MAX_FILE_BYTES ||
      !record(f.hashes) || typeof f.hashes.sha512 !== 'string' || !/^[a-fA-F0-9]{128}$/.test(f.hashes.sha512)) throw new Error('invalid_selection')
    files.push({ ...selection, kind, url, sha512: f.hashes.sha512.toLowerCase(), size: f.size as number })
  }
  // Two different upstream versions must not collide in a destination directory.
  if (new Set(files.map((f) => `${f.kind}/${f.file_id.toLowerCase()}`)).size !== files.length) throw new Error('invalid_selection')
  return files
}
