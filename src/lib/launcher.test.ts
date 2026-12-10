import { describe, expect, it, vi } from 'vitest'
import { fetchLauncherRelease, LAUNCHER_ASSET, LAUNCHER_MANIFEST, RELEASE_API, selectLauncherManifest, selectLauncherRelease } from './launcher'

const launcher = { version: '2.3.0', size: 17006080, sha1: '76b805dd8b211a930213eaa2fffa6c92a493daff',
  url: `https://github.com/SoSohik/lunarix-client/releases/download/v2.3.0/${LAUNCHER_ASSET}` }
const expected = selectLauncherManifest({ launcher })!
function release() {
  return { tag_name: 'v2.3.0', draft: false, prerelease: false, assets: [{ name: LAUNCHER_ASSET, state: 'uploaded', size: launcher.size,
    browser_download_url: launcher.url }] }
}
const manifestResponse = () => new Response('\uFEFF' + JSON.stringify({ launcher }))

describe('launcher manifest gate', () => {
  it('reads only .launcher, not the newer game or a generic latest release', () => {
    expect(selectLauncherManifest({ launcher, version: '99.0.0', files: [] })).toEqual({ ...launcher, version: 'v2.3.0' })
    expect(selectLauncherManifest({ version: '99.0.0' })).toBeNull()
  })
  it('accepts future stable versions via the shared manifest without another site build', () => {
    expect(selectLauncherManifest({ launcher: { ...launcher, version: '2.4.0', url: launcher.url.replace('v2.3.0', 'v2.4.0') } })?.version).toBe('v2.4.0')
  })
  it.each(['1.3.5', '2.2.0', '2.3.0-rc.1', '2.3.0+meta', 'v2.3.0', '02.3.0', '9999999999999999999.0.0'])('rejects old or malformed version %s', version => {
    expect(selectLauncherManifest({ launcher: { ...launcher, version } })).toBeNull()
  })
  it.each([
    { size: 0 }, { size: -1 }, { size: 1.5 }, { sha1: '' }, { sha1: 'z'.repeat(40) }, { sha256: 'bad' },
    { url: 'https://evil.example/Lunarix.Launcher.exe' },
    { url: 'https://github.com/SoSohik/lunarix-client/releases/latest/download/Lunarix.Launcher.exe' },
    { url: launcher.url.replace('v2.3.0', 'v1.3.5') },
    { url: launcher.url.replace('lunarix-client', 'lunarix-launcher') },
  ])('rejects invalid manifest target %j', change => {
    expect(selectLauncherManifest({ launcher: { ...launcher, ...change } })).toBeNull()
  })
})

describe('public tagged release gate', () => {
  it('selects only the manifest target', () => {
    expect(selectLauncherRelease(release(), expected)).toEqual(expected)
  })
  it('rejects missing/duplicate assets, game release, draft and prerelease', () => {
    for (const value of [null, {}, [], { ...release(), tag_name: 'v2.2' }, { ...release(), draft: true }, { ...release(), prerelease: true }, { ...release(), assets: [] }, { ...release(), assets: [...release().assets, ...release().assets] }]) expect(selectLauncherRelease(value, expected)).toBeNull()
  })
  it.each([{ name: 'game.jar' }, { state: 'new' }, { size: 78036671 }, { browser_download_url: launcher.url.replace('v2.3.0', 'v1.3.5') }])('rejects mismatched asset %j', change => {
    expect(selectLauncherRelease({ ...release(), assets: [{ ...release().assets[0], ...change }] }, expected)).toBeNull()
  })
  it('requires optional SHA256 metadata to agree, if the manifest supplies it', () => {
    const sha256 = 'a'.repeat(64)
    expect(selectLauncherRelease(release(), { ...expected, sha256 })).toBeNull()
    expect(selectLauncherRelease({ ...release(), assets: [{ ...release().assets[0], digest: `sha256:${sha256}` }] }, { ...expected, sha256 })).not.toBeNull()
  })
})

describe('uncached release requests', () => {
  it('supports BOM manifests, uses exact tags and does not reuse last successful results', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(manifestResponse()).mockResolvedValueOnce(new Response(JSON.stringify(release())))
      .mockResolvedValueOnce(new Response(JSON.stringify({ launcher: { ...launcher, version: '1.3.5' } })))
      .mockResolvedValueOnce(new Response('', { status: 403 }))
    expect(await fetchLauncherRelease(fetcher)).toEqual(expected)
    expect(await fetchLauncherRelease(fetcher)).toBeNull()
    await expect(fetchLauncherRelease(fetcher)).rejects.toThrow('403')
    expect(fetcher.mock.calls[0][0]).toMatch(LAUNCHER_MANIFEST + '?t=')
    expect(fetcher.mock.calls[1][0]).toMatch(RELEASE_API + 'v2.3.0?t=')
    expect(fetcher.mock.calls[0][1]).toMatchObject({ cache: 'no-store', headers: { Accept: 'application/vnd.github+json' } })
  })
  it('fails closed if the referenced release is not published yet', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(manifestResponse()).mockResolvedValueOnce(new Response('', { status: 404 }))
    await expect(fetchLauncherRelease(fetcher)).rejects.toThrow('404')
  })
  it('fails on offline, invalid JSON and timed-out responses', async () => {
    await expect(fetchLauncherRelease(vi.fn().mockRejectedValue(new Error('offline')))).rejects.toThrow('offline')
    await expect(fetchLauncherRelease(vi.fn().mockResolvedValue(new Response('{')))).rejects.toThrow()
    vi.useFakeTimers()
    try {
      const result = fetchLauncherRelease(vi.fn<typeof fetch>().mockImplementation((_url, options) => new Promise((_resolve, reject) => {
        options!.signal!.addEventListener('abort', () => reject(new Error('aborted')))
      })))
      const assertion = expect(result).rejects.toThrow('aborted')
      await vi.advanceTimersByTimeAsync(10_000)
      await assertion
    } finally { vi.useRealTimers() }
  })
})
