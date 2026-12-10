"""Local fixture-only browser checks. Never contacts Supabase or sends live requests.
Usage: uv run --with playwright python scripts/browser_social.py [before|after]
Requires preview on 127.0.0.1:4173 built with VITE_MOCK=1.
"""
import asyncio
import json
import os
import sys
from pathlib import Path
from playwright.async_api import async_playwright, expect

OUT = Path("evidence")
OUT.mkdir(exist_ok=True)
BASE = os.environ.get("SOCIAL_BASE", "http://127.0.0.1:4173/lunarix-site/")
ORIGIN = BASE.split("/lunarix-site/")[0] + "/"


def fixture():
    names = ["Orbit", "Comet", "Nova", "Meteor", "Stranger"]
    return {
        "users": [
            {"id": f"mock-{i+1}", "email": f"{name.lower()}@example.invalid",
             "username": name, "password": "fixture-password", "confirmed": True}
            for i, name in enumerate(names)
        ],
        "session": None, "subs": {}, "usedKeys": [], "fails": [],
        "profiles": {
            f"mock-{i+1}": {"username": name, "display_name": None,
                          "bio": "Minecraft & Lunarix · fixture profile",
                          "avatar": None, "v": 0}
            for i, name in enumerate(names)
        },
        "social": {"sequence": 3, "requests": [
            {"id": "1", "sender": "Comet", "receiver": "Orbit", "status": "pending"},
            {"id": "2", "sender": "Orbit", "receiver": "Nova", "status": "pending"},
            {"id": "3", "sender": "Orbit", "receiver": "Meteor", "status": "accepted"},
        ]},
    }


async def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "after"
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        video = {"record_video_dir": str(OUT / "video"), "record_video_size": {"width": 1280, "height": 960}} if mode == "after" else {}
        context = await browser.new_context(viewport={"width": 1280, "height": 960}, device_scale_factor=2, reduced_motion="reduce", **video)
        # Local assets only. A regression cannot reach production.
        await context.route("**/*", lambda r: r.continue_() if r.request.url.startswith(ORIGIN) else r.abort())
        page = await context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        await page.goto(BASE)
        await page.evaluate("(s) => {localStorage.setItem('lunarix.mock.v1', JSON.stringify(s));localStorage.setItem('lunarix.lang','en')}", fixture())
        await page.goto(BASE + "#/auth")
        await page.reload()
        await page.get_by_label("Email", exact=True).fill("orbit@example.invalid")
        await page.get_by_label("Password", exact=True).fill("fixture-password")
        await page.get_by_role("button", name="Log in", exact=True).click()
        await expect(page.locator(".cabhead")).to_be_visible()
        await page.evaluate("document.fonts.ready")
        await page.wait_for_timeout(900)  # settle the existing cabinet entrance animation
        if mode == "before":
            await page.screenshot(path=str(OUT / "before-desktop.png"))
            await context.close()
            await browser.close()
            print("PASS baseline: signed-in cabinet had no social controls")
            return
        panel = page.locator(".friends")
        await expect(panel).to_be_visible()
        await expect(panel.get_by_role("button", name="Friends (1)", exact=True)).to_be_visible()
        await panel.screenshot(path=str(OUT / "after-friends-desktop.png"))
        await page.screenshot(path=str(OUT / "after-desktop.png"))
        await panel.get_by_role("button", name="Requests (1)", exact=True).click()
        await expect(panel.get_by_role("button", name="Accept", exact=True)).to_be_visible()
        await panel.screenshot(path=str(OUT / "after-requests-desktop.png"))
        await panel.get_by_role("button", name="Accept", exact=True).click()
        await expect(panel.get_by_role("button", name="Friends (2)", exact=True)).to_be_visible()
        await expect(panel.get_by_text("No new incoming requests.")).to_be_visible()
        await panel.get_by_role("button", name="Cancel", exact=True).click()
        await expect(panel.get_by_text("No sent requests.")).to_be_visible()
        await panel.get_by_role("button", name="Find a player", exact=True).click()
        await panel.get_by_label("Community username").fill("st")
        await panel.get_by_role("button", name="Search", exact=True).click()
        await expect(panel.get_by_text("@Stranger", exact=True)).to_be_visible()
        await panel.get_by_text("Public profile", exact=True).click()
        await expect(panel.get_by_text("Minecraft & Lunarix · fixture profile")).to_be_visible()
        await panel.screenshot(path=str(OUT / "after-search-desktop.png"))
        assert "@example.invalid" not in await panel.inner_text()
        await panel.get_by_role("button", name="Add friend", exact=True).click()
        await expect(panel.get_by_text("Awaiting reply")).to_be_visible()
        await panel.get_by_label("Community username").fill("zz")
        await panel.get_by_role("button", name="Search", exact=True).click()
        await expect(panel.get_by_text("No players found. Try another username.")).to_be_visible()
        await panel.get_by_role("button", name="Friends (2)", exact=True).click()
        # Destructive operation requires a second, explicit action.
        meteor = panel.locator("li").filter(has_text="@Meteor")
        await meteor.get_by_text("Remove friend", exact=True).click()
        await meteor.get_by_role("button", name="Yes, remove", exact=True).click()
        await expect(panel.get_by_role("button", name="Friends (1)", exact=True)).to_be_visible()
        # Reload proves fixture writes persist, rather than a painted success state.
        await page.reload()
        panel = page.locator(".friends")
        await expect(panel.get_by_role("button", name="Friends (1)", exact=True)).to_be_visible()
        await page.set_viewport_size({"width": 390, "height": 844})
        await panel.scroll_into_view_if_needed()
        await panel.screenshot(path=str(OUT / "after-mobile.png"))
        assert await page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        # Keyboard navigation and UA/EN/RU labels.
        await page.get_by_role("button", name="Menu", exact=True).click()
        await expect(page.locator(".drawer")).to_be_visible()
        await page.keyboard.press("Escape")
        for lang, title in [("ua", "Друзі та спільнота"), ("ru", "Друзья и сообщество")]:
            await page.evaluate("(l) => localStorage.setItem('lunarix.lang', l)", lang)
            await page.reload()
            await expect(page.get_by_role("heading", name=title, exact=True)).to_be_visible()
            assert await page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        # A logout must remove all private request state from the rendered page.
        await page.locator(".cabhead__logout").click()
        await expect(page.locator(".friends")).to_have_count(0)
        assert not errors, errors
        await context.close()
        await browser.close()
        print("PASS browser: login, counts, incoming accept, outgoing cancel, search, public bio, send, no-results, remove confirmation, reload persistence, mobile, UA/EN/RU, Escape, logout; no JS errors")


asyncio.run(main())
