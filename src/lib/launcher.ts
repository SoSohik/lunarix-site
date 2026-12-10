/** Shared launcher manifest + exact public release; never use CI or game latest. */
export const RELEASES_URL = 'https://github.com/SoSohik/lunarix-client/releases'
export const RELEASE_API = 'https://api.github.com/repos/SoSohik/lunarix-client/releases/tags/'
export const LAUNCHER_MANIFEST = 'https://raw.githubusercontent.com/SoSohik/lunarix-client/main/manifest.json'
export const MIN_LAUNCHER_VERSION = [2, 3, 0] as const
export const LAUNCHER_ASSET = 'Lunarix.Launcher.exe'

export type LauncherRelease = { version: string; url: string; size: number; sha1: string; sha256?: string }

type RecordValue = Record<string, unknown>
function record(value: unknown): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The game and launcher share a repo, not a release channel. Read .launcher only. */
export function selectLauncherManifest(value: unknown): LauncherRelease | null {
  if (!record(value) || !record(value.launcher)) return null
  const launcher = value.launcher
  if (typeof launcher.version !== 'string') return null
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(launcher.version)
  if (!match) return null
  const parts = match.slice(1).map(Number)
  if (!parts.every(Number.isSafeInteger)) return null
  let comparison = 0
  for (let i = 0; i < 3 && comparison === 0; i++) comparison = Math.sign(parts[i] - MIN_LAUNCHER_VERSION[i])
  if (comparison < 0 || typeof launcher.size !== 'number' || !Number.isSafeInteger(launcher.size) || launcher.size <= 0) return null
  const version = `v${launcher.version}`
  const url = `https://github.com/SoSohik/lunarix-client/releases/download/${version}/${LAUNCHER_ASSET}`
  if (launcher.url !== url || typeof launcher.sha1 !== 'string' || !/^[a-f0-9]{40}$/i.test(launcher.sha1)) return null
  if (launcher.sha256 !== undefined && (typeof launcher.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(launcher.sha256))) return null
  return { version, url, size: launcher.size, sha1: launcher.sha1.toLowerCase(),
    ...(typeof launcher.sha256 === 'string' ? { sha256: launcher.sha256.toLowerCase() } : {}) }
}

/** Fail closed if the exact manifest target is missing, draft, prerelease or mismatched. */
export function selectLauncherRelease(value: unknown, expected: LauncherRelease): LauncherRelease | null {
  if (!record(value) || value.draft !== false || value.prerelease !== false || value.tag_name !== expected.version || !Array.isArray(value.assets)) return null
  const assets = value.assets.filter((a: unknown) => record(a) && a.name === LAUNCHER_ASSET)
  if (assets.length !== 1) return null
  const asset = assets[0] as RecordValue
  if (asset.state !== 'uploaded' || asset.size !== expected.size || asset.browser_download_url !== expected.url) return null
  if (expected.sha256 && asset.digest !== `sha256:${expected.sha256}`) return null
  return expected
}

/** Recheck on every click; never retain a previous URL after a failed check. */
export async function fetchLauncherRelease(fetcher: typeof fetch = fetch): Promise<LauncherRelease | null> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 10_000)
  try {
    const options: RequestInit = {
      cache: 'no-store', signal: controller.signal,
      headers: { Accept: 'application/vnd.github+json' },
    }
    const stamp = Date.now()
    const manifest = await fetcher(`${LAUNCHER_MANIFEST}?t=${stamp}`, options)
    if (!manifest.ok) throw new Error(`Manifest check failed: ${manifest.status}`)
    const expected = selectLauncherManifest(JSON.parse((await manifest.text()).replace(/^\uFEFF/, '')))
    if (!expected) return null
    const response = await fetcher(`${RELEASE_API}${expected.version}?t=${stamp}`, options)
    if (!response.ok) throw new Error(`Release check failed: ${response.status}`)
    return selectLauncherRelease(await response.json(), expected)
  } finally {
    clearTimeout(timeout)
  }
}
