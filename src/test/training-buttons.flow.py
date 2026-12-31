import asyncio,json
from pathlib import Path
from urllib.parse import urlsplit
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
ROOT=Path(__file__).parent
expect.set_options(timeout=15000)
LABELS=['Cartes','QCM','Prononciation','Écriture','Phrases à trou','Dictée','QCM audio','Cartes à relier','Wort-Tetris']
async def main():
 errors=[]
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser,viewport={'width':1280,'height':1800})
  def attach(page):
   page.on('pageerror',lambda e:errors.append(str(e)))
   page.on('console',lambda m:print('CONSOLE ERROR:',m.text.split('\n')[0]) if m.type=='error' else None)
   page.on('response',lambda r:errors.append(f'HTTP {r.status} {r.url}') if r.status>=400 and urlsplit(r.url).netloc=='localhost:8080' else None)
   page.on('requestfailed',lambda r:errors.append(r.failure) if urlsplit(r.url).netloc=='localhost:8080' and 'ERR_ABORTED' not in (r.failure or '') else None)
  context.on('page',attach)
  async def mock(route):
   req=route.request; path=urlsplit(req.url).path; data=[]
   if path.endswith('/profiles'):
    data={'full_name':'Présentation élève','class_id':'11111111-1111-4111-8111-111111111111','outfit':{}}
   elif path.endswith('/list_assignments'):
    data=[{'created_at':f'2026-12-{20+i}T10:00:00Z','list_id':f'22222222-2222-4222-8222-22222222222{i}','vocab_lists':{'id':f'22222222-2222-4222-8222-22222222222{i}','title':name,'words':[]}} for i,name in enumerate(['La maison','À l’école'])]
   elif '/rpc/' in path:data=False if path.endswith('/duels_enabled') else None if path.endswith('/quiz_for_me') else []
   elif req.method not in ['GET','HEAD']:raise AssertionError('Unexpected write '+path)
   await route.fulfill(status=200,content_type='application/json',body=json.dumps(data),headers={'content-range':'0-0/0'})
  await context.route('**/rest/v1/**',mock)
  page=await context.new_page()
  try:
   await page.goto('http://localhost:8080/eleve',wait_until='domcontentloaded')
   await expect(page.get_by_role('heading',name='Choisir mon entraînement',exact=True)).to_be_visible()
   section=page.locator('section').filter(has=page.get_by_role('heading',name='Choisir mon entraînement',exact=True))
   for width,height in [(1280,1800),(390,699)]:
    await page.set_viewport_size({'width':width,'height':height})
    heights=[]
    for label in LABELS:
     button=section.get_by_role('button',name=label,exact=True)
     await expect(button).to_be_visible()
     heights.append((await button.bounding_box())['height'])
     icon=button.locator('svg'); await expect(icon).to_have_count(1)
     box=await icon.bounding_box(); assert box['width']==20 and box['height']==20,box
     await button.click()
     dialog=page.get_by_role('dialog',name=label+' — quelle liste ?',exact=True)
     await expect(dialog).to_be_visible()
     await expect(dialog.get_by_role('button',name='La maison',exact=True)).to_be_visible()
     await page.keyboard.press('Escape'); await expect(dialog).to_have_count(0)
    assert max(heights)-min(heights)<1,heights
    assert await page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    await section.screenshot(path=str(ROOT/f'training-{width}.png'))
    print(f'OK {width}: neuf boutons, même hauteur, icônes 20 px, choix des listes et fermeture Échap, sans débordement.')
   assert not errors,errors
  except Exception:
   print('FAILED at',page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  finally:await browser.close()
asyncio.run(main())
