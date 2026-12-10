# Web cosmetics: local fitting room and real client catalog

`#/cosmetics` is a public, unauthenticated route. It includes an in-memory fitting room and a separate sign-in-gated equipment panel.
The local mannequin never changes account state. A separate authenticated account
equipment panel can equip/unequip already-owned items through a proposed RPC.
It never grants ownership, purchases, uploads local textures or changes production data
in this task. See [COSMETICS_ACCOUNT.md](COSMETICS_ACCOUNT.md) for the review-only
contract and the explicit missing launcher/game sync.

## Source contract inspected 2026-12-10

Read-only inspection at launcher `871070e` (2026-12-09), client `b543470` (2026-12-09) of the default branches of `SoSohik/lunarix-launcher` and
`SoSohik/lunarix-client` established:

- Launcher `core/profile.py` exports `shareCosmetics` and `seeOtherCosmetics` to local
  `profile.json`. Python profile UI only edits these visibility preferences.
- Client `src/main/java/ru/mentions/cosmetics/CosmeticType.java` defines `CAPE`,
  `WINGS`, `BACKPACK`, `PET`, `HAT`. Skin is a base player texture, not an inventory type.
- `CosmeticsManager.java` scans indices 0–255, requiring matching
  `/assets/client/cosmetics/models/cosmetic_N.json` and
  `/assets/client/textures/cosmetics/cosmetic_N.png`.
- Entries include id/name/author/type, geometry, animations, transform and preview offsets;
  capes may have frame counts/sizes/times, and textures may be animated strips.
- The client stores chosen indices per type in local `cosmetics.json`. This is not an
  authenticated web inventory endpoint or evidence of ownership.

Owner-authorized client models and exact bundled PNGs now have a separate static catalog.
Explicit third-party credits and incomplete pairs are excluded. See
[COSMETICS_CLIENT_ASSETS.md](COSMETICS_CLIENT_ASSETS.md) and the machine-readable audit.
Demo/sample capes are removed. Optional local PNG upload starts with a neutral base mannequin and no cape.

## Supported MVP

- CSS 3D cuboids with standard Minecraft base UV mapping, classic/slim arms.
- Local 64×64 PNG skins, local 64×32 PNG standard capes, max 1 MiB.
- Rotation by pointer/touch or native keyboard range, front/back presets, zoom, reset,
  no-cape state.
- Complete UA/EN/RU text; native buttons/ranges/file inputs with focus states.
- Type browser preserves the five real client types. Wings/backpacks/pets/headwear report
  that geometry previews are unavailable, rather than showing made-up models.
- No in-game parity claim: no overlay skin layers, animated textures,
  cape physics, emotes or skin service/account synchronization.

## Security and lifecycle

There is no URL field. Client catalog assets load only from the site’s own pinned static paths. Files require PNG MIME plus signature,
exact dimensions and structurally bounded chunks before image decoding. APNG, SVG, invalid
sizes, extra trailing payloads and over-limit files are rejected. The browser decoder validates
the raster; only a new canvas-encoded data URL reaches CSS, never raw user input.

Local-upload bitmaps close in `finally`; local uploads do not create WebGL resources.\nThe independent client catalog disposes its own WebGL renderer, context, geometry, material,\ntexture and observer on replacement, error or unmount. Ten-second load
timeout and generation invalidation prevent pending/old decodes from overwriting reset,
newer choices or an unmounted page. Old custom output is removed when replacement begins.
Nothing is persisted; reloading clears local textures.

## Verification

`pnpm vitest run src/lib/cosmetics.test.ts` exercises the file trust boundary and translations.
`pnpm lint && pnpm typecheck && pnpm test && pnpm build` checks the whole frontend.

`scripts/browser_client_cosmetics.py` (also available through the legacy
`scripts/browser_cosmetics.py` entrypoint) uses Playwright + Pillow with all
external requests blocked before first navigation. Serve a `VITE_MOCK=1` head
build on `127.0.0.1:4173/lunarix-site/` and merged-main base on4174, then run:

```
uv run --with playwright --with pillow python scripts/browser_client_cosmetics.py
```

It captures desktop/mobile before/after and video, checks all51 textured client
items, rotation/reset, replacement/disposal, load/unmount races, malformed geometry,
texture error/timeout, WebGL fallback, no demo capes, local PNG upload and rejection,
account gate, all4 app tabs × UA/EN/RU ×320/390/768, overflow and no backend writes.
`scripts/browser_pending_tabs.py` additionally uses a normal Supabase-adapter build
with **fixture-only** URL/key on4175 and synthetic HTTP responses; no request is
forwarded to a backend. It verifies missing RPC states for all4 authenticated tabs.
See [BACKEND_READINESS.md](BACKEND_READINESS.md) for exact remaining approval scope.

No real account, Safari/Firefox or live deployment was tested for this change.
This PR is for exact approval; no production migration or identity grant is included.
