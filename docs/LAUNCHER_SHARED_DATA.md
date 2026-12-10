# Data the site shares with the launcher and the game

The site reads and writes the **same Supabase rows** as launcher 2.2.x and the game client, so
a change in one app shows up in the other on its next refresh (friends refresh every 20 s,
chat every 8 s). These rows are reached with the public anon key, exactly like the launcher
(`launcherDb` in `src/lib/api/supabase.ts`); the user's own JWT is used for everything else.

The player's name everywhere below is the signed-in account's profile handle
(`my_profile().username`, mirrored into `user_metadata.username`, which the launcher uses).
Without a handle the site asks the player to pick one in the cabinet profile card.

## Friends: `public.friend_requests(id, sender, receiver, status)`

- Overview: rows where `sender = me or receiver = me` (up to 500), `status` `pending|accepted`.
- Send: insert `{sender: me, receiver, status: 'pending'}` after checking no row exists for the pair.
- Accept: `update status='accepted' where id=… and receiver=me and status='pending'`.
- Decline / cancel / remove: `delete where id=… and (sender=me or receiver=me)`.
- Search: public `profiles(username, display_name, bio, avatar_path)` by handle prefix. Legacy `accounts` is never read.

When the authenticated `site_social(p_action, p_target, p_id)` RPC is deployed (the migration is
owned by the launcher PR, `launcher-rust/supabase/site_social_profiles.sql`), the site uses it
automatically and stops touching the table; the response shape is identical.

## Global chat: `public.cloud_configs` rows with `name = 'global_chat'`

Read the latest 100 by `created_at`. Send inserts the launcher's row shape:
`{id: 'CHAT_<ms>_<rand>', name: 'global_chat', author, description: text, content: {message, author, created_at}, downloads: 0}`,
max 300 characters (launcher limit). A retry of the same attempt reuses the id, so no duplicate.

## Cosmetics loadout: `public.cloud_configs` row `COSMETICS_<UPPER(username)>`

```json
{"id": "COSMETICS_ORBIT", "name": "cosmetic_loadout", "author": "Orbit", "description": "cosmetic_loadout",
 "downloads": 0, "content": {"CAPE": 0, "HAT": 58, "updated_at": 1797000000}}
```

`content` minus `updated_at` is exactly the game's `cosmetics.json` (type → client index).
**Launcher side (to do in the launcher PR):** before starting the game, read this row for the
signed-in player and write `content` without `updated_at` to the client's `cosmetics.json`.
Until a loadout is saved, the site shows what the game last broadcast in
`player_status.content.cosmetics`. `updated_at` doubles as the revision: a save from a stale
page is refused (`stale_revision`).

## Security note (unchanged by this PR)

These tables are writable by the anon role, as the launcher requires today, so a modified client
can write rows under another name. Tightening that needs the coordinated launcher cutover
(`site_social` RPC) and the separate `revoke_anon_legacy.sql` proposal in the launcher PR,
which also covers anon read access to legacy `accounts` (password hashes, emails, HWIDs) and
`account_metadata` rows. Do not apply it before the authenticated launcher ships.
