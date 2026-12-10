"""Local real-product control regression; external requests aborted before first page.
Mock head :4173, merged main :4174. Optional fixture-only pending build :4175.
"""
import asyncio, base64, io, json
from pathlib import Path
from playwright.async_api import async_playwright, expect
from PIL import Image
OUT=Path('proof-client');OUT.mkdir(exist_ok=True)
ROOT='http://127.0.0.1:4173/lunarix-site/'
async def main():
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(args=['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  ctx=await browser.new_context(viewport={'width':1280,'height':960},device_scale_factor=2,reduced_motion='reduce',service_workers='block',record_video_dir=str(OUT/'video'))
  await ctx.add_init_script("localStorage.setItem('lunarix.lang', 'en')")
  await ctx.add_init_script("""window.lostContexts=0;
    const original=WebGL2RenderingContext.prototype.getExtension;
    WebGL2RenderingContext.prototype.getExtension=function(name){
      const ext=original.call(this,name);
      if(name==='WEBGL_lose_context'&&ext&&!ext.__counted){
        ext.__counted=true;const lose=ext.loseContext.bind(ext);
        ext.loseContext=()=>{window.lostContexts++;lose()};
      }return ext;
    };""")
  errors=[];external=[];writes=[];mode='normal'
  async def route(r):
   if not r.request.url.startswith(('http://127.0.0.1:4173/','http://127.0.0.1:4174/','data:')):
    external.append(r.request.url);return await r.abort()
   if r.request.method!='GET':writes.append(r.request.url)
   if '/cosmetics/client/' in r.request.url:
    if mode=='broken' and r.request.url.endswith('.json'):
     return await r.fulfill(status=200,content_type='application/json',body='{"positions":[]}')
    if mode=='late' and r.request.url.endswith('.json'):
     await asyncio.sleep(1)
    if mode=='texture-timeout' and r.request.url.endswith('.png'):
     await asyncio.sleep(13)
    if mode=='texture-error' and r.request.url.endswith('.png'):return await r.abort()
   await r.continue_()
  await ctx.route('**/*',route)
  page=await ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
  async def menu_link(label):
   await page.evaluate('scrollTo(0,0)')
   await page.get_by_role('button',name='Menu',exact=True).click()
   await page.locator('.drawer__item').filter(has_text=label).click()
  async def shot(name,locator=None):
   await page.evaluate('document.fonts.ready')
   await expect(page.locator('main')).to_have_css('opacity','1')
   if locator:await locator.screenshot(path=str(OUT/name))
   else:await page.screenshot(path=str(OUT/name))
  async def no_overflow():
   overflow=await page.evaluate('document.documentElement.scrollWidth > innerWidth+1')
   if overflow:
    print('OVERFLOW',page.url,await page.evaluate("({w:innerWidth,sw:document.documentElement.scrollWidth,items:[...document.querySelectorAll('body *')].filter(e=>{let r=e.getBoundingClientRect();return r.right>innerWidth+1&&r.width>0}).map(e=>[e.tagName,e.className,e.getBoundingClientRect().right]).slice(0,25)})"),flush=True)
    await shot('overflow.png')
   assert not overflow
  async def ready():
   await expect(page.locator('.client-viewer__stage')).to_have_attribute('data-status','ready',timeout=20000)
  # Same real route/base before state.
  await page.goto(ROOT.replace('4173','4174'))
  await menu_link('Cosmetics')
  await shot('before-desktop.png',page.locator('.cos-types'))
  await page.set_viewport_size({'width':390,'height':844})
  await page.locator('.cos-types').scroll_into_view_if_needed()
  await page.evaluate("scrollBy(0,160)")
  await shot('before-mobile-cosmetics.png')
  # New route through actual navigation; no demo cape cards/default cape.
  await page.goto(ROOT)
  await menu_link('Cosmetics')
  await ready()
  assert await page.get_by_role('button',name='Orbit sample',exact=True).count()==0
  assert await page.get_by_role('button',name='Pulse sample',exact=True).count()==0
  await page.set_viewport_size({'width':1280,'height':960})
  await shot('after-desktop-cape.png',page.locator('.cos-types'))
  rendered=[]
  for label in ['Capes','Wings','Pets','Headwear']:
   await page.locator('.cos-type-buttons').get_by_role('button',name=label,exact=True).click()
   select=page.locator('.client-cosmetics select')
   values=await select.locator('option').evaluate_all('(nodes)=>nodes.map(n=>n.value)')
   for value in values:
    await select.select_option(value);await ready()
    png=await page.locator('.client-viewer__stage').screenshot()
    colors=Image.open(io.BytesIO(png)).convert('RGB').getcolors(1000000)
    assert colors and len(colors)>8,(label,value,'empty frame')
    rendered.append({'index':int(value),'colors':len(colors)})
   await shot('after-'+label.lower()+'.png',page.locator('.cos-types'))
  assert len(rendered)==51
  disposed=await page.evaluate('window.lostContexts')
  assert disposed>=50,disposed
  slider=page.get_by_role('slider',name='Rotate client item')
  await slider.focus();await page.keyboard.press('ArrowRight')
  assert await slider.input_value()=='-24'
  await page.get_by_role('button',name='Reset item rotation').click()
  assert await slider.input_value()=='-25'
  await page.locator('.cos-type-buttons').get_by_role('button',name='Backpacks',exact=True).click()
  await expect(page.locator('.client-cosmetics')).to_contain_text('No approved, complete assets')
  assert await page.locator('.client-viewer').count()==0
  await shot('after-backpacks.png',page.locator('.cos-types'))
  # Replacement/races and explicit error states.
  await page.locator('.cos-type-buttons').get_by_role('button',name='Wings',exact=True).click();await ready()
  select=page.locator('.client-cosmetics select')
  values=await select.locator('option').evaluate_all('(nodes)=>nodes.map(n=>n.value)')
  for value in values*2:await select.select_option(value)
  await ready()
  assert await page.locator('.client-viewer canvas').count()==1
  mode='broken';await select.select_option(values[0])
  await expect(page.locator('.client-viewer__stage')).to_have_attribute('data-status','error')
  await expect(page.locator('.client-viewer__fallback')).to_be_visible()
  await shot('after-fallback.png',page.locator('.cos-types'))
  mode='texture-error';await select.select_option(values[1])
  await expect(page.locator('.client-viewer__stage')).to_have_attribute('data-status','error')
  mode='late';await select.select_option(values[2]);await select.select_option(values[3]);await ready()
  assert await select.input_value()==values[3]
  await select.select_option(values[4])
  await menu_link('Global chat') # unmount while fetch is pending
  await page.wait_for_timeout(1200)
  await expect(page.get_by_role('link',name='Sign in to chat')).to_be_visible()
  mode='normal';await menu_link('Cosmetics');await ready()
  await expect(page.locator('.cos-account').get_by_role('link')).to_have_text('Log in to view your collection')
  # Keep own PNG upload, no default/sample cape.
  await page.locator('.cos-local > summary').click()
  assert await page.locator('.cos-model > .cos-cube').count()==6
  img=Image.new('RGBA',(64,32),(198,255,61,255));buf=io.BytesIO();img.save(buf,format='PNG')
  await page.locator('input[type=file]').first.set_input_files({'name':'owned-local.png','mimeType':'image/png','buffer':buf.getvalue()})
  await expect(page.locator('.cos-status')).to_have_text('Preview ready')
  assert await page.locator('.cos-model > .cos-cube').count()==7
  await page.get_by_role('button',name='No cape',exact=True).click()
  await page.get_by_role('button',name='Reset preview',exact=True).click()
  assert await page.locator('.cos-model > .cos-cube').count()==6
  await page.locator('input[type=file]').first.set_input_files({'name':'hostile.svg','mimeType':'image/svg+xml','buffer':b'<svg onload="alert(1)"/>'})
  await expect(page.locator('.cos-status')).to_contain_text('Could not open')
  assert await page.locator('.cos-model > .cos-cube').count()==6
  await page.get_by_role('button',name='Reset preview',exact=True).click()
  await page.locator('.cos-local > summary').click()
  # Local demo account created through product controls, no real identity.
  await menu_link('Log in')
  await page.get_by_role('tab',name='Sign up',exact=True).click()
  await page.locator('input[autocomplete=username]').fill('AssetFixture')
  await page.locator('input[type=email]').fill('assets@example.invalid')
  await page.locator('input[type=password]').fill('fixture-only-password')
  await page.locator('form button[type=submit]').click()
  await page.locator('input[autocomplete=one-time-code]').fill('123456')
  await page.locator('.codestep button[type=submit]').click()
  await page.wait_for_url('**/#/cabinet')
  await page.locator('.friends').wait_for()
  # Same synthetic account state for honest matched base/head mobile captures.
  fixture=await page.evaluate("localStorage.getItem('lunarix.mock.v1')")
  await page.goto(ROOT.replace('4173','4174'))
  await page.evaluate("(s)=>{localStorage.setItem('lunarix.mock.v1',s);localStorage.setItem('lunarix.lang','ua')}",fixture)
  await page.reload();await page.set_viewport_size({'width':390,'height':844})
  await page.locator('.menubtn').click()
  await page.locator('.lang').get_by_role('button',name='UA',exact=True).click()
  await page.keyboard.press('Escape')
  for route_name,target in [('cosmetics','.cos-account'),('cabinet','.friends'),('chat','.chat-room'),('content','#queue')]:
   await page.evaluate('scrollTo(0,0)');await page.locator('.menubtn').click()
   await page.locator(f'.drawer__item[href="#/{route_name}"]').click()
   await page.locator(target).scroll_into_view_if_needed();await page.evaluate('scrollBy(0,60)')
   await shot(f'before-mobile-{route_name}.png')
  await page.goto(ROOT)
  # All tabs, every supported language, phone/tablet: scroll/focus/long labels.
  for lang in ['en','ua','ru']:
   # Use actual drawer language controls.
   await page.evaluate('scrollTo(0,0)')
   await page.locator('.menubtn').click()
   await page.locator('.lang').get_by_role('button',name=lang.upper(),exact=True).click()
   await page.keyboard.press('Escape')
   for route_name,target in [('cosmetics','.cos-account'),('cabinet','.friends'),('chat','.chat-room'),('content','#queue')]:
    # Product drawer controls, identified by route href rather than translated labels.
    await page.evaluate('scrollTo(0,0)');await page.locator('.menubtn').click()
    await page.locator(f'.drawer__item[href="#/{route_name}"]').click()
    await page.locator(target).wait_for()
    for width in [320,390,768]:
     await page.set_viewport_size({'width':width,'height':844})
     await page.locator(target).scroll_into_view_if_needed()
     await page.evaluate('scrollBy(0,60)')
     await no_overflow()
     assert await page.locator('.header').evaluate('(e)=>getComputedStyle(e).position')=='relative'
     assert (await page.locator('.header').bounding_box())['y']<0
     if lang=='ua' and width==390:await shot(f'after-mobile-{route_name}.png')
    if route_name=='cosmetics':
     await expect(page.locator('.cos-account .msg--pending')).to_be_visible()
     assert await page.locator('.cos-account [role=alert]').count()==0
  # Actual WebGL creation failure has a labelled texture fallback.
  fallback=await browser.new_context(service_workers='block')
  await fallback.route('**/*',route)
  await fallback.add_init_script("""localStorage.setItem('lunarix.lang','en');
    const get=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(kind,...args){return kind.startsWith('webgl')?null:get.call(this,kind,...args)};""")
  f=await fallback.new_page();f.on('pageerror',lambda e:errors.append(str(e)))
  await f.goto(ROOT+'#/cosmetics')
  await expect(f.locator('.client-viewer__stage')).to_have_attribute('data-status','error')
  await expect(f.locator('.client-viewer__fallback')).to_be_visible()
  await fallback.close()
  # A texture that arrives after the deadline must not reset failure to ready.
  mode='texture-timeout'
  await page.goto(ROOT+'#/cosmetics')
  await expect(page.locator('.client-viewer__stage')).to_have_attribute('data-status','error',timeout=16000)
  await page.wait_for_timeout(1600)
  await expect(page.locator('.client-viewer__stage')).to_have_attribute('data-status','error')
  assert not errors,errors
  assert not writes,writes
  (OUT/'browser.json').write_text(json.dumps({'rendered':rendered,'contextsDisposedDuringCatalog':disposed,'pageErrors':errors,'externalAborted':external,'writes':writes,'mobileWidths':[320,390,768],'languages':['en','ua','ru']},indent=2))
  await ctx.close();await browser.close()
  print('PASS: all51 real textured GPU models; controls, replacement/unmount/errors, PNG, account gate; four tabs × three languages × three mobile/tablet widths; zero page errors/writes.')
asyncio.run(main())
