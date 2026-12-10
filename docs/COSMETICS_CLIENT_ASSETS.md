# Real client cosmetic previews

## Provenance and exclusions

Source: `SoSohik/lunarix-client` at `b543470fd45527a44744f0a5e94fdf5104fffe64`.
Gosha confirmed ownership and permission for website previews in app chat on
2026-12-10 at 09:13 UTC. This is permission for this site, **not a claim that these
assets have an open-source redistribution license**.

`docs/COSMETICS_ASSET_AUDIT.json` records every included index/name, canonical
sorted-JSON source SHA-256, exact bundled PNG SHA-256/dimensions and exclusions.
There are 51 complete approved pairs: 14 CAPE, 10 WINGS, 6 PET and 21 HAT.
All 72 entries with `author: LuckyVIP` are excluded conservatively. Index63
(`Goyard Crossbody`) has no matching bundled PNG and is excluded, just as the
client loader requires a matching model and PNG. Therefore BACKPACK is empty.
No replacement, invented backpack, ownership grant or external hotlink is used.
Some source entries are duplicates; source indices and names remain intact.

## Conversion and deliberate limits

Source models live under `src/main/java/assets/client/cosmetics/models/cosmetic_N.json`.
The **actual** PNG used is under `src/main/java/assets/client/textures/cosmetics/cosmetic_N.png`,
not a possibly stale embedded texture. Embedded mismatches are recorded in the audit.
`scripts/bake_client_cosmetic.py input.json output.json` reproduces geometry offline
using the standard library. Baked JSON contains only bounded positions, UVs and triangle
indices; there is no executable model code or arbitrary runtime model loader.
Bone hierarchy/rest rotations, pivots, cube inflate/mirror/box and per-face UVs,
and explicit quad meshes are baked. Capes are a static flat cloth plane using the
actual texture. Animated strips use only their first frame.

This is a **static item-only turntable**, not the Minecraft renderer:
no player attachment, game transforms/offsets, physics, animated bones/textures,
layered skins, lighting or game-equivalence claim. It is intentionally separate
from the original PNG-upload mannequin and authenticated account equipment.
Public preview availability does not mean ownership and cannot equip an item.
The account catalog/ownership must still come from its independently reviewed
backend; no mapping, seed, migration, grant or Supabase call is added.

## Loading and lifecycle

Three.js is dynamically loaded only for an available selected item. Only its own
same-origin baked model and PNG are requested, using fixed integer-index paths.
Geometry is bounded and validated before creating GPU buffers. Textures are
nearest-filtered, alpha-tested and double-sided. Rendering occurs only on load,
resize or a rotation control change, not a continuous animation loop.
Selection changes/unmount abort model loading and dispose renderer/context,
geometry, material, texture and resize observer. Timeout, texture/model errors,
WebGL failure and context loss show a labelled real-texture-only fallback.
Late loads cannot change the selected item or turn a failed item into success.
Keyboard range and reset remain native controls; there is no required motion.

## Verification

`pnpm exec vitest run src/lib/clientCosmetics.test.ts` validates all included
PNG hashes/dimensions, geometry limits, first-frame UV bounds, audit/exclusions,
type counts, translations and invalid decoder inputs.
`python -m unittest discover -s scripts -p 'test_bake_client_cosmetic.py'`
checks transform/UV/cape fixtures. `scripts/browser_client_cosmetics.py` walks
all51 items through real controls, checks nonempty GPU frames, rapid replacement,
rotation/reset, honest BACKPACK state, fallback/error/late-load/unmount,
PNG upload, account gate, UA/EN/RU and mobile, with external traffic blocked
before first navigation. Serve mock builds on4173(head)/4174(base).

No production backend, real-account ownership, native game/Windows, Firefox or
Safari testing is claimed. This change needs review and exact merge/deploy approval.
