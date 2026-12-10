# Account equipment — review-only backend, not yet in-game sync

Approved scope (2026-12-10): equip/unequip items ALREADY owned by the authenticated
Supabase UID. No purchases, ownership grants, free-item issuance, nickname binding,
third-party assets or production changes.

## What the current launcher/client trusts

Read main launcher `871070e` and client `b543470` (2026-12-09), rechecked 2026-12-10:

- Launcher `core/profile.py` handles local visibility flags (`shareCosmetics`,
  `seeOtherCosmetics`); it is not an account equipment store.
- Client `CosmeticsManager` discovers up to 256 embedded model/texture pairs, supports
  CAPE/WINGS/BACKPACK/PET/HAT, and toggles locally available entries. It has no
  authenticated ownership check in that selection path.
- `save()` writes `{ "CAPE": <numeric index>, ... }` to the config directory's
  `cosmetics.json`. `readSelection()` restores entries by local index; it does not
  fetch a Supabase UID loadout. Legacy local selection is NOT proof of web ownership.
- No existing account-equipment RPC/table integration was found in these paths.
  This task made NO live Supabase calls; absence of a live inventory schema was not
  asserted. Existing production inventory, if any, requires owner-reviewed mapping.

## Proposed authenticated contract

`supabase/review_only/site_cosmetics.sql` is deliberately OUTSIDE migrations and
all apply_live scripts. Requires existing `second_factor_ok()` and Supabase Auth.
Do not apply without approval of its exact DDL/grants/cutover.

Private schema `lunarix_cosmetics` stores catalog, UID ownership, one equipped item
per UID/type, and a revision. No production seed/catalog/ownership insert exists.
No user may self-grant. Existing ownership must be authoritatively verified and
mapped by the owner in a SEPARATELY approved operation before any item is offered.
Local preview samples and uploaded skins/capes are never account items.
The reviewed catalog must pin licensed item ID, type, client index and version;
indices alone are unsafe across client versions. At most 256 catalog slots.

The only API is JWT `public.site_cosmetics(p_action, p_expected_uid, p_type,
p_item_id, p_revision)`. `overview`, `equip`, `unequip` are the entire action set.
`auth.uid()` is the ONLY owner selector; expected UID is an equality assertion
against account switches, never an owner parameter. Anonymous EXECUTE is revoked,
all direct tables denied/RLS-enabled, MFA enforced using the existing gate.
An ownership FK and active catalog check prevent unauthorised/type-mismatched equip;
revocation cascades equipment. UID transaction locks + expected revision prevent
lost updates. Concurrent ownership/catalog changes are row-locked on equip.
Overview returns `{contract_version:1, revision, owned:[{id,type,name,client_index,
catalog_version}], equipped:[{type,item_id}]}`; no email/nickname/foreign UID.

The UI shows sign-in, loading, empty inventory, missing backend, ownership revoked,
stale revision, MFA and uncertain-save states. No optimistic success, no automatic
mutation retry, and no retained write controls after a failed save. Refresh is explicit.
Demo mode never invents ownership or pretends to save real equipment.

## What is still needed for the game

This PR stores account equipment only AFTER separate backend approval/application.
It DOES NOT make today's game read it. UI states this even after successful save.
Before claiming in-game sync, a launcher/client change must:

1. Use the same authenticated Supabase UID and a sealed RPC action, never anon
   nickname auth. Never export access/refresh tokens to config/command-line/game.
2. Fetch overview at authenticated startup/account switch; validate contract,
   catalog version, slot types and allowlisted embedded client indices.
3. Use an explicit cloud-vs-local conflict policy; preserve/backup existing local
   cosmetics.json instead of silently overwriting the user's local choices.
4. Safely deliver the validated loadout to the running game (or import at next
   launch), apply removal as well as equip, recheck revocation, and isolate accounts.
   Current game local toggles must not be mistaken for authoritative cloud ownership.
5. Test same-UID site → launcher → actual client rendering, version mismatch,
   MFA/session expiry, offline startup, account switches and Windows behavior.

## Verification

`pnpm vitest run src/lib/api/cosmetics.test.ts src/lib/cosmetics.test.ts`.
`PG_BIN=/usr/lib/postgresql/17/bin bash supabase/tests/run.sh` creates a disposable,
socket-only PG17 database, runs review SQL, isolation/MFA/revocation assertions and
concurrent compare-and-swap tests. No production URL or credentials are used.
Browser HTTP fixtures exercise real JWT adapter + real UI without live requests.
