# Launcher downloads

All four download controls (hero, landing footer, drawer, cabinet) use
`LauncherDownload`; no raw URL build override is supported.

## Contract

1. Read `https://raw.githubusercontent.com/SoSohik/lunarix-client/main/manifest.json`
   with `cache: no-store` and a cache-busting query. A UTF-8 BOM is tolerated.
2. Use **only** `.launcher`, never game version, repository `/latest`, CI artifacts,
   or the unrelated `lunarix-launcher` repository's old v1.3.5 release.
3. Require stable `version: x.y.z` >= 2.3.0, positive integer `size`, valid SHA1,
   and optional valid SHA256. The URL must be exactly
   `https://github.com/SoSohik/lunarix-client/releases/download/v${version}/Lunarix.Launcher.exe`.
4. Check the public GitHub release **by that exact tag**; reject drafts,
   prereleases, missing/duplicate/unuploaded assets, URL or size mismatches.
   If the manifest includes SHA256, require the release asset digest to match it.
5. Recheck this entire chain on every click, including previously opened tabs.
   A check failure or an unavailable new version never falls back to an old URL.
   Retry remains available; both network requests share a 10-second timeout.

The manifest advances future stable versions without a new site build. Publish
and verify the exact artifact first, then advance `.launcher`. Retain SHA1 for
installed Python updater compatibility; optionally add SHA256. Never move the
manifest ahead of an uploaded public asset.

The browser navigates to GitHub's tagged asset after metadata validation. It
**does not hash the executable bytes at runtime**; SHA1 is validated for shape,
not compared to the file in browser code. Release publisher and GitHub remain
trusted. The release must contain the actual new launcher, not an old executable
renamed or relabeled as Rust. The 2.3.0 public download was independently checked:
17,006,080 bytes, SHA1 `76b805dd8b211a930213eaa2fffa6c92a493daff`, SHA256
`21697f999871271f95f4ab1e4b7af25a4a56e80c710bbaa70ee8061890e678e4`.

## Verification

```sh
pnpm test src/lib/launcher.test.ts
pnpm test
pnpm lint
pnpm typecheck
pnpm build
# Terminal 1: local demo build and server, no live account needed
VITE_MOCK=1 pnpm build && pnpm preview --host 127.0.0.1
# Terminal 2: browser regression checks with synthetic release data
uv run --with playwright python -m playwright install --with-deps chromium
uv run --with playwright python scripts/check-launcher-download.py
```

A GitHub API limit, outage, blocked CORS request, invalid manifest, or unpublished
artifact intentionally makes downloads unavailable rather than offering a stale
launcher. This is a safety/availability tradeoff, not an offline download cache.
No site deployment, release publication or database change is part of this fix.
