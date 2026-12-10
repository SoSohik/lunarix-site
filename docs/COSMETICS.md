# Web cosmetics: deliberately local fitting room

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

No code, textures or third-party asset pack has been mirrored. Asset redistribution licenses
were not verified. The two cape samples and abstract mannequin texture are generated original
pixel art, explicitly not launcher catalog items. Do not add catalog thumbnails until their
licenses and a safe versioned catalog contract have been established.

## Supported MVP

- CSS 3D cuboids with standard Minecraft base UV mapping, classic/slim arms.
- Local 64×64 PNG skins, local 64×32 PNG standard capes, max 1 MiB.
- Rotation by pointer/touch or native keyboard range, front/back presets, zoom, reset,
  sample selection and no-cape state.
- Complete UA/EN/RU text; native buttons/ranges/file inputs with focus states.
- Type browser preserves the five real client types. Wings/backpacks/pets/headwear report
  that geometry previews are unavailable, rather than showing made-up models.
- No in-game parity claim: no overlay skin layers, animated textures, client geometry,
  cape physics, emotes or skin service/account synchronization.

## Security and lifecycle

There is no URL field or remote texture fetch. Files require PNG MIME plus signature,
exact dimensions and structurally bounded chunks before image decoding. APNG, SVG, invalid
sizes, extra trailing payloads and over-limit files are rejected. The browser decoder validates
the raster; only a new canvas-encoded data URL reaches CSS, never raw user input.

Bitmaps close in `finally`. No object URLs or WebGL resources are created. Ten-second load
timeout and generation invalidation prevent pending/old decodes from overwriting reset,
newer choices or an unmounted page. Old custom output is removed when replacement begins.
Nothing is persisted; reloading clears local textures.

## Verification

`pnpm vitest run src/lib/cosmetics.test.ts` exercises the file trust boundary and translations.
`pnpm lint && pnpm typecheck && pnpm test && pnpm build` checks the whole frontend.

`scripts/browser_cosmetics.py` uses Playwright and blocks all external requests. Serve a
`VITE_MOCK=1` head build on `127.0.0.1:4173/lunarix-site/`, and a base build on port 4174
with the same base path, then run:

```
uv run --with playwright python scripts/browser_cosmetics.py
```

It captures real desktop/mobile before/after screenshots and browser video, and checks
navigation, rotation, mouse drag, real touch events, keyboard, zoom, samples, arm model,
both uploads, malicious input, loading/reset race, unavailable types, language parity,
focus return, overflow and absence of writes/console errors.

No real account, Safari/Firefox or live deployment was tested. This PR is for exact approval;
it must not trigger a production migration or identity grant.
