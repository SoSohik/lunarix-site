# New tabs: remaining backend approval scope

**Inspection only; nothing below is approved or executed by this PR.**
This is a code/documentation audit, not a claim about production schema contents.
No Supabase request was made to inspect or change production. A frontend merge alone
does not connect these features. Missing RPCs remain visible as pending, never empty
inventories or successful saves. Local drafts/uploads and static asset previews work
without backend enablement.

| Tab | Exact proposed operation for separate review/approval | Remaining risk / prerequisite |
| --- | --- | --- |
| Friends (`/cabinet`) | Review `supabase/migrations/20261210120000_site_social.sql` and `supabase/apply_live_social.sql`: private owner bindings, authenticated `site_social`, precise grants/revokes. Approve a coordinated legacy cutover separately. | These files revoke old anonymous social access and can break old launchers. Approve compatible authenticated launcher rollout first; independently verify UID↔legacy-name ownership before any explicitly approved binding insert. Never bind by matching usernames. No binding insert is part of this frontend PR. |
| Cosmetics | Separately approve exact DDL/ACL/RLS/RPC in `supabase/review_only/site_cosmetics.sql`, requiring existing Supabase Auth and `second_factor_ok()`. | Empty private catalog/ownership is intentional. Previewed assets do not grant ownership. A trusted catalog source and ownership-issuance policy would need a separate decision and separate, explicit data-write approval; no seed/self-grant/purchase is proposed here. Authenticated launcher/client loadout consumer is still missing; current game reads local `cosmetics.json`. |
| Chat | Separately approve `supabase/review/site_chat.sql` (`site_chat`, UID-owned store and its exact privileges). | Agree retention/moderation and limits; existing proposal bounds history reads but does not purge retained messages automatically. Stage Auth/MFA, two browsers, reconnect and nonce retry first. Do not import spoofable legacy `cloud_configs(name=global_chat)` authors, blanket-revoke cloud_configs, or require social cutover. Launcher secure-chat consumer remains a separate follow-up. |
| Content/configs/mods/resource packs | Separately review/apply `supabase/review/content_sync.sql` (`content_sync` plus trusted-resolver contract); separately approve deploying `supabase/functions/content-queue`, `verify_jwt=true`, exact `CONTENT_QUEUE_ALLOWED_ORIGINS` and owner-managed server-only credentials; only later approve enabling its private queue gate. | SQL alone is insufficient. Validate compatible launcher consumer/native Windows, Auth/MFA and staged synthetic accounts, source/version/MC+loader validation, hash/size/path bounds, no-overwrite/ACK replay. Service role must remain server-side. CurseForge remains disabled without an owner-managed integration. No legacy cloud_configs rights or data should change. |

## Safe approval sequence to present to the owner

1. Review each exact SQL file and privilege diff against the current production
   schema using a **separately authorized read-only inspection**, plus backup,
   staged test/rollback and compatibility plan. Do not run all `apply_live*` files
   blindly. Existing profile/Auth/MFA dependencies must be checked, not assumed.
2. Owner chooses individual contracts to approve; production DDL/ACL changes,
   Edge deployment, social identity bindings, catalog/ownership writes and queue
   enablement are separate consequential scopes, not implied by “fix mobile”.
3. Stage approved code on disposable/test infrastructure with synthetic users.
   Native Windows and authenticated end-to-end game uptake are not proven here.
4. Only after exact approval apply that narrow operation; verify as the owner using
   designated test accounts. No real chat message, grant, purchase, seed or binding
   is an appropriate incidental smoke test.

Subscription constraints and custom bans remain paused and unchanged.
