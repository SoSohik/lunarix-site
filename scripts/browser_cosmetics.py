"""Local fixture-only UI regression and real browser evidence; no external traffic."""
import asyncio
import base64
import json
from pathlib import Path
from playwright.async_api import async_playwright

BASE = "http://127.0.0.1:4173/lunarix-site/"
OUT = Path("proof")
OUT.mkdir(exist_ok=True)

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=["--no-sandbox"])
        errors, external, writes = [], [], []
        context = await browser.new_context(viewport={"width": 1440, "height": 1100}, reduced_motion="reduce", record_video_dir="proof/video")
        await context.add_init_script("if (!localStorage.getItem('lunarix.lang')) localStorage.setItem('lunarix.lang','en')")
        async def route(r):
            if not r.request.url.startswith(("http://127.0.0.1:", "data:")):
                external.append(r.request.url)
                await r.abort()
            else:
                if r.request.method != "GET":
                    writes.append(r.request.url)
                await r.continue_()
        await context.route("**/*", route)
        page = await context.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        # Real base build: cosmetics route did not exist; home/menu are the entrypoint.
        await page.goto(BASE.replace("4173","4174"))
        await page.get_by_role("button",name="Menu",exact=True).click()
        await page.wait_for_timeout(400)
        await page.screenshot(path="proof/before-desktop.png")
        assert await page.get_by_role("link",name="Cosmetics",exact=True).count() == 0
        await page.keyboard.press("Escape")
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_role("button",name="Menu",exact=True).click()
        await page.wait_for_timeout(400)
        await page.screenshot(path="proof/before-mobile.png")
        await page.set_viewport_size({"width":1440,"height":1100})
        await page.goto(BASE)
        # Discoverability: use product navigation rather than a deep link.
        await page.get_by_role("link",name="Cosmetics",exact=True).first.click()
        await page.get_by_role("heading",name="Your look. Your orbit.").wait_for()
        await page.wait_for_timeout(350)
        await page.screenshot(path="proof/after-desktop.png",full_page=True)
        slider = page.get_by_role("slider",name="Rotation")
        assert await slider.input_value() == "155"
        await page.get_by_role("button",name="Front",exact=True).click()
        await page.wait_for_timeout(350)
        await slider.focus()
        await page.keyboard.press("ArrowRight")
        assert await slider.input_value() == "1"
        await page.get_by_role("slider",name="Zoom").fill("1.8")
        await page.wait_for_timeout(350)
        stage = page.get_by_test_id("turntable")
        bounds = await stage.bounding_box()
        x, y = bounds["x"]+bounds["width"]/2, bounds["y"]+bounds["height"]/2
        await page.mouse.move(x,y); await page.mouse.down()
        await page.mouse.move(x-160,y,steps=24); await page.mouse.up()
        assert int(await slider.input_value()) < -100
        await page.get_by_role("button",name="Pulse sample",exact=True).click()
        await page.wait_for_timeout(350)
        await page.get_by_role("button",name="Slim arms",exact=True).click()
        assert await page.get_by_role("button",name="Slim arms",exact=True).get_attribute("aria-pressed") == "true"
        for name in ["Wings","Backpacks","Pets","Headwear"]:
            await page.get_by_role("button",name=name,exact=True).click()
            await page.get_by_text("3D preview not available on the web yet.",exact=True).wait_for()
        await page.get_by_role("button",name="Capes",exact=True).click()
        # Produce a real local PNG fixture, never download a cosmetic.
        png = await page.evaluate("""() => {const c=document.createElement('canvas');c.width=64;c.height=32;const x=c.getContext('2d');x.fillStyle='#ff5fb0';x.fillRect(0,0,64,32);return c.toDataURL().split(',')[1]}""")
        skin_png = await page.evaluate("""() => {const c=document.createElement('canvas');c.width=64;c.height=64;const x=c.getContext('2d');x.fillStyle='#c6ff3d';x.fillRect(0,0,64,64);return c.toDataURL().split(',')[1]}""")
        cape_input = page.get_by_label("Cape: Try your PNG")
        skin_input = page.get_by_label("Skin: Try your PNG")
        await cape_input.set_input_files({"name":"local.png","mimeType":"image/png","buffer":base64.b64decode(png)})
        await page.get_by_text("Your local texture",exact=True).wait_for()
        assert await page.locator(".cos-status").inner_text() == "Preview ready"
        await skin_input.set_input_files({"name":"local-skin.png","mimeType":"image/png","buffer":base64.b64decode(skin_png)})
        await page.wait_for_timeout(250)
        assert await page.locator(".cos-stage-top").inner_text() == "Local try-on only\nYour local texture"
        await cape_input.set_input_files({"name":"x.png","mimeType":"image/png","buffer":b'<svg onload="alert(1)"/>'})
        await page.get_by_text("Could not open this texture.",exact=False).wait_for()
        assert await page.get_by_role("button",name="No cape",exact=True).get_attribute("aria-pressed") == "true"
        # Deterministic pending decoder: reset/new choice invalidates late async completion.
        await page.evaluate("() => { window.realBitmap = window.createImageBitmap; window.createImageBitmap = (...a) => new Promise((ok, no) => setTimeout(() => window.realBitmap(...a).then(ok,no),600)) }")
        await cape_input.set_input_files({"name":"slow.png","mimeType":"image/png","buffer":base64.b64decode(png)})
        await page.get_by_text("Checking texture…",exact=True).wait_for()
        await page.screenshot(path="proof/loading.png")
        await page.get_by_role("button",name="Reset preview",exact=True).click()
        await page.wait_for_timeout(800)
        assert await page.get_by_role("button",name="Orbit sample",exact=True).get_attribute("aria-pressed") == "true"
        assert await slider.input_value() == "155"
        assert await page.locator(".cos-status").inner_text() == "Preview ready"
        await page.evaluate("() => { window.createImageBitmap = window.realBitmap }")
        await page.set_viewport_size({"width":390,"height":844})
        await page.reload()
        await page.get_by_role("heading",name="Your look. Your orbit.").wait_for()
        await page.evaluate("window.scrollTo(0,0)")
        await page.wait_for_timeout(300)
        await page.screenshot(path="proof/after-mobile.png",full_page=True)
        assert await page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        # Mobile navigation, language parity, focus return, and keyboard reachability.
        await page.get_by_role("button",name="Menu",exact=True).click()
        assert await page.locator(".drawer").get_by_role("link",name="Cosmetics",exact=True).count() == 1
        await page.keyboard.press("Escape")
        assert await page.get_by_role("button",name="Menu",exact=True).evaluate("(el)=>el===document.activeElement")
        for lang,title in [("ua","Твій стиль. Твоя орбіта."),("ru","Твой стиль. Твоя орбита.")]:
            await page.evaluate("(lang)=>localStorage.setItem('lunarix.lang',lang)",lang)
            await page.reload()
            await page.get_by_role("heading",name=title).wait_for()
            assert await page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        # Actual touch-capable browser context, horizontal swipe; native range remains fallback.
        touch = await browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,reduced_motion="reduce")
        await touch.route("**/*",route)
        tp = await touch.new_page(); await tp.goto(BASE+"#/cosmetics")
        await tp.locator(".cos-model").wait_for()
        session = await touch.new_cdp_session(tp)
        rect = await tp.get_by_test_id("turntable").bounding_box()
        tx,ty = rect["x"]+rect["width"]/2,rect["y"]+rect["height"]/2
        await session.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":[{"x":tx,"y":ty}]})
        await session.send("Input.dispatchTouchEvent",{"type":"touchMove","touchPoints":[{"x":tx-60,"y":ty}]})
        await session.send("Input.dispatchTouchEvent",{"type":"touchEnd","touchPoints":[]})
        assert await tp.locator('input[type=range]').first.input_value() != "155"
        await touch.close()
        assert not errors,errors
        assert not writes,writes
        result={"passed":True,"desktop_mobile":True,"languages":["ua","en","ru"],"pointer_touch_keyboard":True,"valid_png":True,"malicious_svg_blocked":True,"pending_reset_stale_blocked":True,"no_writes":True,"external_requests_blocked":len(external),"console_errors":errors}
        Path("proof/browser.json").write_text(json.dumps(result,indent=2))
        print(json.dumps(result))
        await context.close()
        await page.video.save_as("proof/interaction.webm")
        await browser.close()

asyncio.run(main())
