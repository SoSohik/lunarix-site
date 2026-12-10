export type Loader = 'fabric' | 'forge' | 'quilt' | 'neoforge' | 'vanilla'
export type ContentKind = 'config' | 'mod' | 'resourcepack'
export interface Target { minecraft: string; loader: Loader }
export interface Selection { project_id: string; version_id: string; file_id: string }
export interface ConfigDocument extends Target {
  schema_version: 1
  name: string
  mods: Selection[]
  resourcepacks: Selection[]
}
export interface CloudConfig { id: string; name: string; document: ConfigDocument; updated_at: string }
export interface QueueItem {
  id: string
  kind: ContentKind
  attempt: number
  target: Target
  status: 'pending' | 'downloading' | 'installed' | 'failed'
  error?: string | null
}
export interface QueueRequest {
  kind: ContentKind
  target: Target
  selection?: Selection
  document?: ConfigDocument
}
export interface ContentBackend {
  contentStatus(): Promise<{ enabled: boolean }>
  contentConfigs(): Promise<CloudConfig[]>
  saveContentConfig(document: ConfigDocument, id?: string): Promise<CloudConfig>
  deleteContentConfig(id: string): Promise<void>
  contentQueue(): Promise<QueueItem[]>
  enqueueContent(request: QueueRequest): Promise<void>
  retryContent(id: string, attempt: number): Promise<void>
}

const loaders: Loader[] = ['fabric', 'forge', 'quilt', 'neoforge', 'vanilla']
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const exact = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).every((k) => keys.includes(k))
export function validTarget(v: unknown): v is Target {
  return object(v) && typeof v.minecraft === 'string' && /^\d+\.\d+(?:\.\d+)?$/.test(v.minecraft) &&
    v.minecraft.length <= 24 && loaders.includes(v.loader as Loader)
}
export function validSelection(v: unknown): v is Selection {
  return object(v) && exact(v, ['project_id', 'version_id', 'file_id']) &&
    typeof v.project_id === 'string' && /^[a-zA-Z0-9]{8}$/.test(v.project_id) &&
    typeof v.version_id === 'string' && /^[a-zA-Z0-9]{8}$/.test(v.version_id) &&
    typeof v.file_id === 'string' && v.file_id.length <= 180 && /^[a-zA-Z0-9][a-zA-Z0-9._+-]*\.(jar|zip)$/.test(v.file_id) && !v.file_id.includes('..')
}
/** Portable loadout only. Never imports paths, URLs, tokens, or arbitrary module settings. */
export function parseConfig(input: string | unknown): ConfigDocument {
  if (typeof input === 'string' && input.length > 64 * 1024) throw new Error('invalid_document')
  let v: unknown
  try { v = typeof input === 'string' ? JSON.parse(input) : input } catch { throw new Error('invalid_document') }
  if (!object(v) || !exact(v, ['schema_version', 'name', 'minecraft', 'loader', 'mods', 'resourcepacks']) ||
    v.schema_version !== 1 || typeof v.name !== 'string' || !v.name.trim() || v.name.trim().length > 64 ||
    Array.from(v.name).some((char) => char.charCodeAt(0) < 32) || !validTarget(v)) throw new Error('invalid_document')
  for (const kind of ['mods', 'resourcepacks'] as const) {
    const list = v[kind]
    if (!Array.isArray(list) || list.length > 50 || !list.every(validSelection) ||
      list.some((pin) => !pin.file_id.endsWith(kind === 'mods' ? '.jar' : '.zip')) ||
      new Set(list.map((pin) => pin.project_id)).size !== list.length) throw new Error('invalid_document')
  }
  if ((v.mods as Selection[]).length + (v.resourcepacks as Selection[]).length > 64) throw new Error('invalid_document')
  if (v.loader === 'vanilla' && (v.mods as Selection[]).length) throw new Error('invalid_document')
  return JSON.parse(JSON.stringify({ ...v, name: v.name.trim() })) as ConfigDocument
}
export const emptyConfig = (): ConfigDocument => ({
  schema_version: 1, name: '', minecraft: '1.21.11', loader: 'fabric', mods: [], resourcepacks: [],
})
export const exportConfig = (v: ConfigDocument) => JSON.stringify(parseConfig(v), null, 2) + '\n'

