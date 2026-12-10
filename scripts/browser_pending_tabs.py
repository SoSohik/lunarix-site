"""Real site UI and Supabase adapter, synthetic HTTP only; never forward external traffic.
Normal (not VITE_MOCK) builds: head :4173, preview-only 5fb2faa :4174.
"""
import asyncio
import base64
import json
import time
from pathlib import Path
from playwright.async_api import async_playwright, expect

OUT = Path("proof-pending")
OUT.mkdir(exist_ok=True)
UID = "c0000000-0000-0000-0000-000000000001"

async def main():
    encode = lambda x: base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip("=")
    token = ".".join([encode({"alg": "HS256", "typ": "JWT"}), encode({
        "sub": UID, "role": "authenticated", "aud": "authenticated", "exp": int(time.time()) + 3600,
    }), "fixture-signature"])
    user = {"id": UID, "email": "orbit@example.invalid", "aud": "authenticated", "role": "authenticated",
            "user_metadata": {"username": "Orbit"}, "app_metadata": {"provider": "email", "providers": ["email"]},
            "created_at": "2026-12-01T00:00:00Z"}
    state = {"contract_version": 1, "revision": 0, "owned": [
        {"id": "fixture-cape", "type": "CAPE", "name": "Fixture cape", "client_index": 0, "catalog_version": "fixture-v1"},
        {"id": "fixture-hat", "type": "HAT", "name": "Fixture headwear", "client_index": 1, "catalog_version": "fixture-v1"},
    ], "equipped": []}
    mode, calls, errors = "pending", [], []
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        ctx = await browser.new_context(viewport={"width": 1280, "height": 960}, device_scale_factor=2,
                                        reduced_motion="reduce", record_video_dir=str(OUT / "video"))
        await ctx.add_init_script("localStorage.setItem('lunarix.lang','en')")
        async def route(r):
            nonlocal mode, state
            url = r.request.url
            if url.startswith(("http://127.0.0.1:4173/", "http://127.0.0.1:4174/", "http://127.0.0.1:4175/")):
                return await r.continue_()
            h = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "content-type": "application/json"}
            async def reply(data, status=200):
                await r.fulfill(status=status, headers=h, body=json.dumps(data))
            if r.request.method == "OPTIONS":
                return await reply({})
            if "/auth/v1/token" in url:
                return await reply({"access_token": token, "refresh_token": "fixture-refresh", "expires_in": 3600,
                                    "expires_at": int(time.time()) + 3600, "token_type": "bearer", "user": user})
            if "/auth/v1/user" in url:
                return await reply(user)
            if "/rest/v1/plans" in url:
                return await reply([])
            if "/rest/v1/rpc/" in url:
                endpoint = url.split("/rpc/")[1]
                if endpoint in ("site_social", "site_chat", "content_sync"):
                    calls.append({"endpoint": endpoint, "body": r.request.post_data_json})
                    return await reply({"code": "PGRST202"}, 404)
                if endpoint == "site_cosmetics":
                    body = r.request.post_data_json
                    calls.append(body)
                    assert r.request.headers.get("authorization") == "Bearer " + token
                    assert body["p_expected_uid"] == UID
                    assert set(body) == {"p_action", "p_expected_uid", "p_type", "p_item_id", "p_revision"}
                    if mode == "pending":
                        return await reply({"code": "PGRST202"}, 404)
                    if mode == "network":
                        return await reply({"code": "XX000", "message": "PRIVATE DETAIL"}, 503)
                    if mode in ("not_owned", "stale_revision", "second_factor_required", "session_changed"):
                        return await reply({"error": mode})
                    if mode == "empty":
                        return await reply({**state, "owned": [], "equipped": []})
                    if body["p_action"] != "overview":
                        assert body["p_revision"] == state["revision"]
                        state["revision"] += 1
                        state["equipped"] = [] if body["p_action"] == "unequip" else [{"type": body["p_type"], "item_id": body["p_item_id"]}]
                    return await reply(state)
                return await reply({
                    "my_active_ban": None, "my_2fa_state": {"totp": False, "email": False, "satisfied": True},
                    "my_subscription": {"active": False, "plan": None, "days_left": 0, "expires_at": None},
                    "my_profile": {"username": "Orbit", "display_name": None, "bio": "", "avatar_path": None, "updated_at": None},
                    "site_social": {"linked": False, "me": None, "requests": [], "truncated": False},
                }.get(endpoint))
            await r.abort()
        await ctx.route("**/*", route)
        page = await ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        async def login(port):
            base = f"http://127.0.0.1:{port}/lunarix-site/"
            await page.goto(base + "#/auth")
            await page.get_by_label("Email", exact=True).fill("orbit@example.invalid")
            await page.get_by_label("Password", exact=True).fill("fixture-password")
            await page.get_by_role("button", name="Log in", exact=True).click()
            await page.get_by_role("button", name="Log out", exact=True).wait_for()
            await page.get_by_role("link", name="Cosmetics", exact=True).first.click()
            await page.get_by_role("heading", name="Your look. Your orbit.").wait_for()
            await page.evaluate("document.fonts.ready")
        await login(4175)
        for lang in ['en', 'ua', 'ru']:
            await page.evaluate('scrollTo(0,0)'); await page.locator('.menubtn').click()
            await page.locator('.lang').get_by_role('button',name=lang.upper(),exact=True).click()
            await page.keyboard.press('Escape')
            for route_name, selector in [('cosmetics','.cos-account'),('cabinet','.friends'),('chat','.chat-room'),('content','.content')]:
                await page.evaluate('scrollTo(0,0)'); await page.locator('.menubtn').click()
                await page.locator(f'.drawer__item[href="#/{route_name}"]').click()
                panel=page.locator(selector)
                await expect(panel.locator('.msg--pending')).to_be_visible()
                assert await panel.locator('[role=alert]').count()==0
                if route_name=='cosmetics': assert await panel.get_by_role('button',name='Equip',exact=True).count()==0
                if route_name=='chat': await expect(page.locator('#chat-message')).to_be_disabled()
                if route_name=='content':
                    assert await panel.locator('.content__cloudRow,.content__queueRow').count()==0
                    await expect(panel.locator('#queue button').first).to_be_disabled()
                for width in [320,390,768]:
                    await page.set_viewport_size({'width':width,'height':844})
                    await panel.locator('.msg--pending').scroll_into_view_if_needed()
                    assert not await page.evaluate('document.documentElement.scrollWidth>innerWidth+1')
                if lang=='ua':
                    await page.set_viewport_size({'width':390,'height':844})
                    await panel.locator('.msg--pending').scroll_into_view_if_needed()
                    await expect(page.locator('main')).to_have_css('opacity','1')
                    await page.screenshot(path=str(OUT/f'pending-{route_name}.png'))
        assert not errors,errors
        for x in calls:
            assert x.get('p_action',x.get('body',{}).get('p_action')) in ['overview','history','status','list_configs','list_queue'],x
        (OUT/'browser.json').write_text(json.dumps({'fixtureCalls':calls,'pageErrors':errors,'productionCalls':0},indent=2))
        print('PASS missing RPCs: four authenticated tabs x UA/EN/RU x320/390/768; neutral pending, no false success/empty inventory, no equip/send/enqueue, zero real backend calls')
        await ctx.close();await browser.close()
asyncio.run(main())
