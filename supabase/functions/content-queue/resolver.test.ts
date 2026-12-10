import { describe, expect, it, vi } from 'vitest'
import { boundedJson, MAX_FILE_BYTES, parseRequest, resolveRequest } from './resolver'
import { contentQueueResponse, type Deps } from './handler'
const pin = { project_id: 'Project1', version_id: 'Version1', file_id: 'orbit.jar' }
const target = { minecraft: '1.21.11', loader: 'fabric' }
const request = { kind: 'mod', target, selection: pin }
const project = { id: pin.project_id, project_type: 'mod' }
const file = { filename: pin.file_id, url: `https://cdn.modrinth.com/data/${pin.project_id}/versions/${pin.version_id}/${pin.file_id}`, size: 42, hashes: { sha512: 'a'.repeat(128) } }
const version = { id: pin.version_id, project_id: pin.project_id, game_versions: ['1.21.11'], loaders: ['fabric'], files: [file], dependencies: [] }
const upstream = (p: unknown = project, v: unknown = version) => vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(p))).mockResolvedValueOnce(new Response(JSON.stringify(v)))
describe('server-owned exact Modrinth resolver', () => {
  it('resolves project, version, file, target, SHA512 and byte length independently of browser metadata', async () => {
    const fetcher = upstream()
    const files = await resolveRequest(parseRequest(request), fetcher)
    expect(files).toEqual([{ ...pin, kind: 'mod', url: file.url, size: 42, sha512: 'a'.repeat(128) }])
    expect(fetcher.mock.calls.map((c) => c[0])).toEqual(['https://api.modrinth.com/v2/project/Project1', 'https://api.modrinth.com/v2/version/Version1'])
    expect(fetcher.mock.calls[0][1]).toMatchObject({ redirect: 'error', credentials: 'omit' })
  })
  it.each([
    { ...request, url: 'https://evil.invalid/a.jar' },
    { ...request, target: { ...target, directory: '../mods' } },
    { ...request, selection: { ...pin, url: file.url } },
    { ...request, selection: { ...pin, file_id: '../evil.jar' } },
    { ...request, selection: { ...pin, file_id: 'a%2f.jar' } },
    { ...request, selection: { ...pin, file_id: 'evil.exe' } },
    { ...request, target: { ...target, loader: 'forge' } },
    { ...request, target: { ...target, minecraft: '1.20.1' } },
    { ...request, kind: 'config', document: { schema_version: 1 } },
  ])('rejects URL/path/custom-target request %#', (r) => expect(() => parseRequest(r)).toThrow())
  it.each([
    { ...version, id: 'Version2' },
    { ...version, project_id: 'Project2' },
    { ...version, game_versions: ['1.20.1'] },
    { ...version, loaders: ['forge'] },
    { ...version, dependencies: [{ dependency_type: 'required', project_id: 'Required' }] },
    { ...version, dependencies: null },
    { ...version, files: [] },
    { ...version, files: [file, file] },
    ...[
      { url: 'https://evil.invalid/orbit.jar' },
      { url: file.url + '?redirect=1' },
      { url: file.url.replace('cdn.modrinth.com', 'cdn.modrinth.com.evil.invalid') },
      { size: MAX_FILE_BYTES + 1 }, { size: 0 }, { size: 1.5 },
      { hashes: { sha512: 'a'.repeat(127) } },
    ].map((patch) => ({ ...version, files: [{ ...file, ...patch }] })),
  ])('rejects tampered/incompatible upstream version %#', async (v) => {
    await expect(resolveRequest(parseRequest(request), upstream(project, v))).rejects.toThrow()
  })
  it('rejects wrong project type and unknown upstream errors', async () => {
    await expect(resolveRequest(parseRequest(request), upstream({ ...project, project_type: 'resourcepack' }))).rejects.toThrow('invalid_selection')
    await expect(resolveRequest(parseRequest(request), vi.fn().mockRejectedValue(new Error('private upstream data')))).rejects.toThrow('upstream_unavailable')
  })
  it('supports resource packs only with minecraft loader and keeps ZIP unextracted', async () => {
    const rp = { ...pin, file_id: 'orbit.zip' }
    const r = parseRequest({ kind: 'resourcepack', target, selection: rp })
    const fetcher = upstream({ ...project, project_type: 'resourcepack' }, { ...version, loaders: ['minecraft'], files: [{ ...file, filename: rp.file_id, url: file.url.replace('orbit.jar', 'orbit.zip') }] })
    expect((await resolveRequest(r, fetcher))[0]).toMatchObject({ kind: 'resourcepack', file_id: 'orbit.zip' })
  })
  it('rejects aggregate item payload above 2GiB', async () => {
    const pins = Array.from({ length: 11 }, (_, i) => ({ project_id: `P${String(i).padStart(7, '0')}`, version_id: `V${String(i).padStart(7, '0')}`, file_id: `mod-${i}.jar` }))
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const value = String(input).split('/').at(-1)!
      const pin = pins.find((p) => p.project_id === value || p.version_id === value)!
      const body = value.startsWith('P') ? { id: pin.project_id, project_type: 'mod' } : {
        ...version, id: pin.version_id, project_id: pin.project_id,
        files: [{ ...file, filename: pin.file_id, size: MAX_FILE_BYTES, url: `https://cdn.modrinth.com/data/${pin.project_id}/versions/${pin.version_id}/${pin.file_id}` }],
      }
      return new Response(JSON.stringify(body))
    })
    const request = parseRequest({ kind: 'config', target, document: { schema_version: 1, name: 'Large', ...target, mods: pins, resourcepacks: [] } })
    await expect(resolveRequest(request, fetcher)).rejects.toThrow('limit_reached')
  })
  it('bounds bodies independently of Content-Length', async () => {
    await expect(boundedJson(new Response('x'.repeat(101)), 100)).rejects.toThrow('invalid_document')
    await expect(boundedJson(new Response('{}', { headers: { 'content-length': '101' } }), 100)).rejects.toThrow('invalid_document')
    await expect(boundedJson(new Response('{'), 100)).rejects.toThrow('invalid_document')
  })
})
const deps = (): Deps => ({ allowedOrigins: ['https://site.example.invalid'], getUser: vi.fn().mockResolvedValue({ id: 'fixture-uid' }), authorize: vi.fn().mockResolvedValue({ enabled: true }), enqueue: vi.fn().mockResolvedValue({ ok: true }), fetcher: upstream() })
const httpRequest = (body: unknown = request, headers = {}) => new Request('https://edge.example.invalid/content-queue', { method: 'POST', headers: { Authorization: 'Bearer fixture-token', Origin: 'https://site.example.invalid', ...headers }, body: JSON.stringify(body) })
describe('authenticated rate-gated enqueue endpoint', () => {
  it('commits only resolver-owned metadata for verified UID; never caller UID', async () => {
    const d = deps(); const response = await contentQueueResponse(httpRequest(), d)
    expect(response.status).toBe(200)
    expect(d.authorize).toHaveBeenCalledExactlyOnceWith('fixture-token')
    expect(d.enqueue).toHaveBeenCalledWith('fixture-uid', parseRequest(request), [expect.objectContaining({ sha512: 'a'.repeat(128), size: 42 })])
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://site.example.invalid')
  })
  it.each(['queue_disabled', 'second_factor_required', 'rate_limited'])('stops %s before upstream fetch or commit', async (error) => {
    const d = deps(); d.authorize = vi.fn().mockResolvedValue({ error })
    const response = await contentQueueResponse(httpRequest(), d)
    expect(await response.json()).toEqual({ error }); expect(d.fetcher).not.toHaveBeenCalled(); expect(d.enqueue).not.toHaveBeenCalled()
  })
  it('fails closed on disabled flag and anonymous, foreign origin or oversized body', async () => {
    const d = deps(); d.authorize = vi.fn().mockResolvedValue({ enabled: false })
    expect((await contentQueueResponse(httpRequest(), d)).status).toBe(400)
    d.getUser = vi.fn().mockResolvedValue(null)
    expect((await contentQueueResponse(httpRequest(), d)).status).toBe(401)
    expect((await contentQueueResponse(httpRequest(request, { Origin: 'https://evil.invalid' }), d)).status).toBe(403)
    const e = deps(); expect((await contentQueueResponse(httpRequest('x'.repeat(65 * 1024)), e)).status).toBe(400)
    expect(e.enqueue).not.toHaveBeenCalled()
  })
  it('uses safe error codes and makes no uncertain write retries', async () => {
    const d = deps(); d.enqueue = vi.fn().mockRejectedValue(new Error('private database detail'))
    const response = await contentQueueResponse(httpRequest(), d)
    expect(await response.json()).toEqual({ error: 'upstream_unavailable' })
    expect(d.enqueue).toHaveBeenCalledTimes(1)
  })
})
