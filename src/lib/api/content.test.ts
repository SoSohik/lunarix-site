import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createSupabaseContent, emptyConfig, exportConfig, parseConfig, contentError, type ConfigDocument } from './content'
import { createMockBackend, type Store } from './mock'
import { catalogVersions, searchCatalog } from '../catalog'
import { contentCopy } from '../../i18n/content'

const pin = { project_id: 'Project1', version_id: 'Version1', file_id: 'orbit-1.2.jar' }
const document = (): ConfigDocument => ({ ...emptyConfig(), name: 'Private loadout', mods: [pin] })
describe('portable private config documents', () => {
  it('roundtrips exact pin JSON and trims the title without importing files', () => {
    const d = { ...document(), name: '  My config  ' }
    expect(parseConfig(exportConfig(d))).toEqual({ ...d, name: 'My config' })
    expect(parseConfig({ ...d, resourcepacks: [{ ...pin, file_id: 'pack.zip' }] }).resourcepacks).toHaveLength(1)
  })
  it.each([
    '{', JSON.stringify({ ...document(), schema_version: 2 }),
    JSON.stringify({ ...document(), name: '' }),
    JSON.stringify({ ...document(), name: 'x'.repeat(65) }),
    JSON.stringify({ ...document(), name: 'evil\nname' }),
    JSON.stringify({ ...document(), minecraft: '../mods' }),
    JSON.stringify({ ...document(), loader: 'custom' }),
    JSON.stringify({ ...document(), loader: 'vanilla' }),
    JSON.stringify({ ...document(), token: 'never-import' }),
    JSON.stringify({ ...document(), mods: [{ ...pin, url: 'https://evil.invalid/a.jar' }] }),
    JSON.stringify({ ...document(), mods: [{ ...pin, file_id: '../evil.jar' }] }),
    JSON.stringify({ ...document(), mods: [{ ...pin, file_id: 'foo..jar' }] }),
    JSON.stringify({ ...document(), mods: [{ ...pin, project_id: 'not stable id' }] }),
    JSON.stringify({ ...document(), mods: [{ ...pin, file_id: 'wrong.zip' }] }),
    JSON.stringify({ ...document(), resourcepacks: [pin] }),
    JSON.stringify({ ...document(), mods: [pin, pin] }),
    'x'.repeat(65 * 1024),
  ])('rejects malformed, executable-url and path-bearing document %#', (raw) => {
    expect(() => parseConfig(raw)).toThrow('invalid_document')
  })
  it('bounds total pinned artifacts and every locale has matching keys', () => {
    const pins = Array.from({ length: 40 }, (_, i) => ({ ...pin, project_id: `Proj${String(i).padStart(4, '0')}` }))
    expect(() => parseConfig({ ...document(), mods: pins, resourcepacks: pins.map((p) => ({ ...p, file_id: 'pack.zip' })) })).toThrow('invalid_document')
    for (const lang of ['en', 'ru'] as const) expect(Object.keys(contentCopy[lang]).sort()).toEqual(Object.keys(contentCopy.ua).sort())
  })
})
const store = (): Store => {
  let value: string | null = null
  return { get: () => value, set: (v) => { value = v } }
}
const signup = async (b: ReturnType<typeof createMockBackend>, name: string) => {
  await b.signUp(`${name}@example.invalid`, 'fixture-password', name)
  await b.verifySignupCode(`${name}@example.invalid`, '123456')
}
describe('UID-owned cloud and honest disabled queue', () => {
  it('keeps configs private across clients and restarts, requires explicit queue', async () => {
    const shared = store(), a = createMockBackend(shared), b = createMockBackend(shared)
    await expect(a.contentConfigs()).rejects.toThrow('not_authenticated')
    await signup(a, 'Orbit')
    const saved = await a.saveContentConfig(document())
    expect(saved.id).toBeTruthy()
    expect((await createMockBackend(shared).contentConfigs())[0].document).toEqual(document())
    expect(await a.contentStatus()).toEqual({ enabled: false })
    await expect(a.enqueueContent({ kind: 'config', target: document(), document: document() })).rejects.toThrow('queue_disabled')
    await signup(b, 'Comet')
    expect(await b.contentConfigs()).toEqual([])
    await expect(b.saveContentConfig(document(), saved.id)).rejects.toThrow('not_found')
    await b.deleteContentConfig(saved.id)
    await a.signIn('orbit@example.invalid', 'fixture-password')
    expect(await a.contentConfigs()).toHaveLength(1)
    await a.deleteContentConfig(saved.id)
    expect(await a.contentConfigs()).toEqual([])
  })
  it('fails closed on 2FA and preserves explicit RPC auth transport', async () => {
    const b = createMockBackend(store())
    await signup(b, 'Orbit'); await b.confirmTotp('demo-factor', '123456'); await b.signOut()
    await b.signIn('orbit@example.invalid', 'fixture-password')
    await expect(b.contentConfigs()).rejects.toThrow('second_factor_required')
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST202' } })
    const api = createSupabaseContent({ rpc } as unknown as SupabaseClient)
    await expect(api.contentStatus()).rejects.toThrow('backend_pending')
    expect(rpc).toHaveBeenCalledExactlyOnceWith('content_sync', { p_action: 'status', p_payload: {} })
    rpc.mockResolvedValue({ data: { ok: true }, error: null })
    await api.retryContent('uuid', 2)
    expect(rpc).toHaveBeenLastCalledWith('content_sync', { p_action: 'retry', p_payload: { id: 'uuid', attempt: 2 } })
    expect(contentError(new Error('private server detail'))).toBe('generic')
  })
  it('invokes only the resolver Edge endpoint, reports safe error codes, no arbitrary DB insert', async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { ok: true }, error: null })
    const api = createSupabaseContent({ functions: { invoke } } as unknown as SupabaseClient)
    const request = { kind: 'mod' as const, target: { minecraft: '1.21.11', loader: 'fabric' as const }, selection: pin }
    await api.enqueueContent(request)
    expect(invoke).toHaveBeenCalledExactlyOnceWith('content-queue', { body: request })
    invoke.mockResolvedValue({ data: { error: 'dependencies_required' }, error: null })
    await expect(api.enqueueContent(request)).rejects.toThrow('dependencies_required')
    invoke.mockResolvedValue({ data: null, error: { context: new Response(JSON.stringify({ error: 'queue_disabled' })) } })
    await expect(api.enqueueContent(request)).rejects.toThrow('queue_disabled')
  })
})
describe('legitimate public Modrinth selection', () => {
  it('applies target constraints and returns only exact compatible safe versions', async () => {
    const fetcher = vi.fn()
    vi.stubGlobal('fetch', fetcher)
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify({ hits: [{ project_id: 'Project1', title: 'Orbit', description: 'A mod' }] })))
    const target = { minecraft: '1.21.11', loader: 'fabric' as const }
    expect(await searchCatalog('orbit', 'mod', target)).toHaveLength(1)
    const search = new URL(fetcher.mock.calls[0][0])
    expect(JSON.parse(search.searchParams.get('facets')!)).toEqual([['project_type:mod'], ['versions:1.21.11'], ['categories:fabric']])
    const version = {
      id: 'Version1', project_id: 'Project1', name: 'Orbit 1', game_versions: ['1.21.11'], loaders: ['fabric'],
      files: [{ filename: 'orbit.jar', size: 128, hashes: { sha512: 'a'.repeat(128) } }],
    }
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify([
      version, { ...version, id: 'Version2', game_versions: ['1.20'] },
      { ...version, id: 'Version3', loaders: ['forge'] },
      { ...version, id: 'Version4', files: [{ ...version.files[0], filename: '../bad.jar' }] },
      { ...version, id: 'Version5', files: [{ ...version.files[0], size: 300 * 1024 * 1024 }] },
    ])))
    expect((await catalogVersions('Project1', 'mod', target)).map((v) => v.id)).toEqual(['Version1'])
    expect(fetcher.mock.calls[0][1]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' })
    await expect(catalogVersions('../oops', 'mod', target)).rejects.toThrow('invalid_selection')
    vi.unstubAllGlobals()
  })
})


describe('bounded browser catalog transport', () => {
  it('rejects oversized streaming responses before parsing and malformed entries safely', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response('x'.repeat(2 * 1024 * 1024 + 1)))
    vi.stubGlobal('fetch', fetcher)
    try {
      const target = { minecraft: '1.21.11', loader: 'fabric' as const }
      await expect(searchCatalog('orbit', 'mod', target)).rejects.toThrow('upstream_unavailable')
      fetcher.mockResolvedValueOnce(new Response(JSON.stringify([null, { id: 'Version1', project_id: 'Project1', game_versions: 'not-an-array', loaders: [] }])))
      expect(await catalogVersions('Project1', 'mod', target)).toEqual([])
    } finally { vi.unstubAllGlobals() }
  })
})
