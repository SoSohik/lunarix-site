import { boundedJson } from '../../supabase/functions/_shared/json'
import { validSelection, validTarget, type Selection, type Target } from './api/content'

export interface CatalogProject { project_id: string; title: string; description: string }
export interface CatalogVersion {
  id: string
  name: string
  files: { filename: string; size: number; hashes: { sha512: string } }[]
}
const ORIGIN = 'https://api.modrinth.com/v2'
const id = (v: string) => {
  if (!/^[a-zA-Z0-9]{8}$/.test(v)) throw new Error('invalid_selection')
  return v
}
async function json(path: string, signal?: AbortSignal) {
  const response = await fetch(ORIGIN + path, { signal, redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer' })
  if (!response.ok) throw new Error('upstream_unavailable')
  // Bound catalog responses before parsing; artifact bytes are never fetched by the site.
  try { return await boundedJson(response, 2 * 1024 * 1024) as Record<string, unknown> }
  catch (cause) { throw new Error('upstream_unavailable', { cause }) }
}
export async function searchCatalog(query: string, kind: 'mod' | 'resourcepack', target: Target, signal?: AbortSignal): Promise<CatalogProject[]> {
  if (!validTarget(target) || !query.trim() || query.length > 100 || (kind === 'mod' && target.loader === 'vanilla')) throw new Error('invalid_target')
  const facets = [[`project_type:${kind}`], [`versions:${target.minecraft}`]]
  if (kind === 'mod') facets.push([`categories:${target.loader}`])
  const params = new URLSearchParams({ query: query.trim(), facets: JSON.stringify(facets), limit: '12' })
  const data = await json(`/search?${params}`, signal)
  if (!Array.isArray(data.hits)) throw new Error('upstream_unavailable')
  return data.hits.filter((p: CatalogProject) => p && /^[a-zA-Z0-9]{8}$/.test(p.project_id) && typeof p.title === 'string' && typeof p.description === 'string').slice(0, 12)
}
export async function catalogVersions(projectId: string, kind: 'mod' | 'resourcepack', target: Target, signal?: AbortSignal): Promise<CatalogVersion[]> {
  if (!validTarget(target)) throw new Error('invalid_target')
  const params = new URLSearchParams({ game_versions: JSON.stringify([target.minecraft]) })
  if (kind === 'mod') params.set('loaders', JSON.stringify([target.loader]))
  const data = await json(`/project/${id(projectId)}/version?${params}`, signal)
  if (!Array.isArray(data)) throw new Error('upstream_unavailable')
  return data.filter((v) => v && /^[a-zA-Z0-9]{8}$/.test(v.id) && v.project_id === projectId &&
    Array.isArray(v.game_versions) && v.game_versions.includes(target.minecraft) && Array.isArray(v.loaders) && (kind === 'resourcepack' ? v.loaders.includes('minecraft') : v.loaders.includes(target.loader)))
    .slice(0, 30).map((v) => ({ id: v.id, name: String(v.name).slice(0, 160), files: (Array.isArray(v.files) ? v.files : []).filter((f: CatalogVersion['files'][number]) =>
      f && validSelection({ project_id: projectId, version_id: v.id, file_id: f.filename }) &&
      f.filename.endsWith(kind === 'mod' ? '.jar' : '.zip') &&
      Number.isSafeInteger(f.size) && f.size > 0 && f.size <= 200 * 1024 * 1024 && /^[a-fA-F0-9]{128}$/.test(f.hashes?.sha512)) }))
    .filter((v) => v.files.length > 0)
}
export function addSelection(document: { mods: Selection[]; resourcepacks: Selection[] }, kind: 'mod' | 'resourcepack', selection: Selection) {
  if (!validSelection(selection)) throw new Error('invalid_selection')
  const key = kind === 'mod' ? 'mods' : 'resourcepacks'
  return { ...document, [key]: [...document[key].filter((p) => p.project_id !== selection.project_id), selection] }
}
