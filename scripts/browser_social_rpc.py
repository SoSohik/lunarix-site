"""Real Supabase adapter + synthetic HTTP responses; blocks ALL live requests.
Build normally (not VITE_MOCK=1) and run preview on :4173 before this script.
"""
import asyncio
import base64
import json
import time
from pathlib import Path
from playwright.async_api import async_playwright, expect

BASE = "http://127.0.0.1:4173/lunarix-site/"
OUT = Path("evidence")
OUT.mkdir(exist_ok=True)
UID = "10000000-0000-0000-0000-000000000001"


def token():
    encode = lambda x: base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip("=")
    return ".".join([encode({"alg": "HS256", "typ": "JWT"}), encode({
        "sub": UID, "role": "authenticated", "aud": "authenticated", "exp": int(time.time()) + 3600,
    }), "fixture-signature"])


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        context = await browser.new_context(viewport={"width": 1280, "height": 960}, device_scale_factor=2, reduced_motion="reduce")
        mode = "pending"
        calls = []
        access_token = token()
        user = {"id": UID, "email": "orbit@example.invalid", "aud": "authenticated", "role": "authenticated",
                "user_metadata": {"username": "Orbit"}, "app_metadata": {"provider": "email", "providers": ["email"]},
                "created_at": "2026-12-01T00:00:00Z"}
        async def route(r):
            nonlocal mode
            url = r.request.url
            if url.startswith("http://127.0.0.1:4173/"):
                return await r.continue_()
            # Every external request is fulfilled from fixture data or aborted.
            headers = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "content-type": "application/json"}
            if r.request.method == "OPTIONS":
                return await r.fulfill(status=200, headers=headers, body="{}")
            if "/auth/v1/token" in url:
                return await r.fulfill(headers=headers, body=json.dumps({"access_token": access_token, "refresh_token": "fixture-refresh",
                    "expires_in": 3600, "expires_at": int(time.time()) + 3600, "token_type": "bearer", "user": user}))
            if "/auth/v1/user" in url:
                return await r.fulfill(headers=headers, body=json.dumps(user))
            if "/rest/v1/plans" in url:
                return await r.fulfill(headers=headers, body="[]")
            if "/rest/v1/rpc/" in url:
                endpoint = url.split("/rpc/")[1]
                if endpoint == "site_social":
                    body = r.request.post_data_json
                    calls.append(body)
                    assert r.request.headers.get("authorization") == "Bearer " + access_token, "must send current user JWT"
                    if mode == "pending":
                        return await r.fulfill(status=404, headers=headers, body=json.dumps({"code": "PGRST202", "message": "fixture RPC absent"}))
                    if mode == "unlinked":
                        data = {"linked": False, "me": None, "requests": [], "truncated": False}
                    elif mode == "network":
                        return await r.fulfill(status=503, headers=headers, body=json.dumps({"code": "XX000", "message": "SECRET FIXTURE SERVER DETAIL"}))
                    elif mode == "locked":
                        data = {"error": "second_factor_required"}
                    elif body["p_action"] == "search":
                        data = {"players": [{"username": "Comet", "display_name": "Comet player", "bio": "<script>fixture</script>", "avatar_path": None}]}
                    elif body["p_action"] == "send":
                        # Simulates another device winning the send race.
                        mode = "existing"
                        data = {"error": "already_exists"}
                    else:
                        data = {"linked": True, "me": "Orbit", "truncated": False,
                                "requests": [{"id": "42", "sender": "Orbit", "receiver": "Comet", "status": "pending"}] if mode == "existing" else []}
                else:
                    data = {
                        "my_active_ban": None,
                        "my_2fa_state": {"totp": False, "email": False, "satisfied": True},
                        "my_subscription": {"active": False, "plan": None, "days_left": 0, "expires_at": None},
                        "my_profile": {"username": "Orbit", "display_name": None, "bio": "", "avatar_path": None, "updated_at": None},
                    }.get(endpoint)
                return await r.fulfill(headers=headers, body=json.dumps(data))
            await r.abort()
        await context.route("**/*", route)
        page = await context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        await page.goto(BASE)
        await page.evaluate("localStorage.setItem('lunarix.lang','en')")
        await page.goto(BASE + "#/auth")
        await page.reload()
        await page.get_by_label("Email", exact=True).fill("orbit@example.invalid")
        await page.get_by_label("Password", exact=True).fill("fixture-password")
        await page.get_by_role("button", name="Log in", exact=True).click()
        panel = page.locator(".friends")
        await expect(panel.get_by_role("alert")).to_contain_text("waiting for a secure server connection")
        await expect(panel.get_by_role("button", name="Find a player", exact=True)).to_have_count(0)
        await page.evaluate("document.fonts.ready")
        await panel.screenshot(path=str(OUT / "after-backend-pending.png"))
        mode = "unlinked"
        await panel.get_by_role("button", name="Refresh", exact=True).click()
        await expect(panel.get_by_role("status")).to_contain_text("not verified yet")
        await expect(panel.get_by_role("button", name="Find a player", exact=True)).to_have_count(0)
        await panel.screenshot(path=str(OUT / "after-account-unlinked.png"))
        mode = "network"
        await panel.get_by_role("button", name="Refresh", exact=True).click()
        await expect(panel.get_by_role("alert")).to_contain_text("Could not load or save data")
        assert "SECRET FIXTURE" not in await page.inner_text("body")
        mode = "locked"
        await panel.get_by_role("button", name="Refresh", exact=True).click()
        await expect(panel.get_by_role("alert")).to_contain_text("second factor")
        mode = "ready"
        await panel.get_by_role("button", name="Refresh", exact=True).click()
        await panel.get_by_role("button", name="Find a player", exact=True).click()
        await panel.get_by_label("Community username").fill("co")
        await panel.get_by_role("button", name="Search", exact=True).click()
        await expect(panel.get_by_text("@Comet", exact=True)).to_be_visible()
        await panel.get_by_text("Public profile", exact=True).click()
        await expect(panel.get_by_text("<script>fixture</script>", exact=True)).to_be_visible()
        assert await panel.locator("script").count() == 0, "bio must render as text, not HTML"
        await panel.get_by_role("button", name="Add friend", exact=True).click()
        await expect(panel.get_by_role("alert")).to_contain_text("already friends or a request exists")
        await expect(panel.get_by_text("Awaiting reply", exact=True)).to_be_visible()
        assert set(c["p_action"] for c in calls) == {"overview", "search", "send"}
        assert not errors, errors
        await context.close()
        await browser.close()
        print("PASS real-adapter browser fixtures: signed-in JWT, missing RPC pending (not empty), unlinked disabled, safe network error, server 2FA denial, public search, text-only bio/XSS, cross-device duplicate+refresh; no live traffic")


asyncio.run(main())
