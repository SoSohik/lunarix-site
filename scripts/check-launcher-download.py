"""Local demo browser regression; run with uv run --with playwright python ... ."""
import asyncio
import json
import sys
from playwright.async_api import async_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4173/lunarix-site/"
MANIFEST = "https://raw.githubusercontent.com/SoSohik/lunarix-client/main/manifest.json"
API = "https://api.github.com/repos/SoSohik/lunarix-client/releases/tags/"
URL = "https://github.com/SoSohik/lunarix-client/releases/download/v2.3.0/Lunarix.Launcher.exe"
LAUNCHER = dict(version="2.3.0", url=URL, size=17006080, sha1="76b805dd8b211a930213eaa2fffa6c92a493daff")
RELEASE = dict(tag_name="v2.3.0", draft=False, prerelease=False, assets=[dict(name="Lunarix.Launcher.exe", size=17006080, state="uploaded", browser_download_url=URL)])


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True, args=["--no-sandbox"])
        page = await browser.new_page(reduced_motion="reduce")
        mode = "ready"
        navigations = []
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))

        async def manifest_route(route):
            if mode == "offline":
                await route.abort()
                return
            value = dict(LAUNCHER)
            if mode == "old":
                value.update(version="1.3.5", url=URL.replace("v2.3.0", "v1.3.5"))
            await route.fulfill(json={"launcher": value})

        async def asset_route(route):
            navigations.append(route.request.url)
            await route.abort()

        await page.route(MANIFEST + "*", manifest_route)
        await page.route(API + "*", lambda route: route.fulfill(json=RELEASE))
        await page.route("https://github.com/SoSohik/lunarix-client/releases/download/**", asset_route)
        await page.goto(BASE)
        await page.wait_for_function("document.querySelector('.launcher-download__status').textContent.includes('v2.3.0')")
        assert await page.locator(".launcher-download").count() == 2
        assert await page.locator(".launcher-download a[href]").count() == 0
        # A tab loaded while ready must not keep its old approved URL after channel changes.
        mode = "old"
        await page.locator(".launcher-download button").first.click()
        await page.wait_for_function("document.querySelector('.launcher-download__status').textContent.includes('ще не опублікований')")
        assert not navigations
        mode = "offline"
        await page.locator(".launcher-download button").first.click()
        await page.wait_for_function("document.querySelector('.launcher-download__status').textContent.includes('Не вдалося')")
        assert not navigations
        mode = "ready"
        await page.locator(".launcher-download button").first.click()
        await page.wait_for_timeout(250)
        assert navigations == [URL]
        await page.goto(BASE)
        await page.wait_for_function("document.querySelector('.launcher-download__status').textContent.includes('v2.3.0')")
        # The second landing control also checks the current channel before navigating.
        mode = "old"
        await page.locator(".launcher-download button").nth(1).click()
        await page.wait_for_timeout(250)
        assert navigations == [URL]
        mode = "ready"
        await page.goto(BASE)
        await page.locator(".menubtn").click()
        await page.locator(".drawer__cta").wait_for(state="visible")
        await page.wait_for_function("document.querySelector('.drawer__cta').disabled === false")
        await page.locator(".drawer__cta").click()
        await page.wait_for_timeout(250)
        assert navigations == [URL, URL]
        assert not errors, errors
        print(json.dumps({"pass": True, "stale_tab_blocked": True, "offline_blocked": True, "retry_tagged": True, "both_landing_controls": True, "drawer_click": True}))
        await browser.close()


asyncio.run(main())
