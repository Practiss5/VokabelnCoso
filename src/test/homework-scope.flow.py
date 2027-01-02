import asyncio,re,json
from pathlib import Path
from urllib.parse import urlsplit,parse_qs
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context

async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  ctx=await signed_in_context(browser,viewport={'width':1280,'height':1800})
  page=await ctx.new_page();errors=[];calls=[];rows=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('console',lambda m:print('CONSOLE:',m.text[:250]) if m.type=='error' else None)
  page.on('requestfailed',lambda r:errors.append(r.url) if 'ERR_ABORTED' not in (r.failure or '') else None)
  async def response(r):
   if '/rest/v1/' in r.url and r.status>=400 and not (r.status==403 and '/rest/v1/reviews?' in r.url and intercept['fail']):errors.append(f'HTTP {r.status} {r.url}')
   if '/rest/v1/reviews?' in r.url and r.status==200:rows.extend(await r.json())
  page.on('response',response)
  gate=asyncio.Event();intercept={'block':True,'fail':False}
  async def reviews(route):
   calls.append(parse_qs(urlsplit(route.request.url).query))
   if intercept['fail']:
    await route.fulfill(status=403,content_type='application/json',body='{"message":"Lecture refusée simulée"}');return
   if intercept['block']:await gate.wait()
   await route.continue_()
  await page.route('**/rest/v1/reviews?*',reviews)
  classes=[('9I','63c1238b-ffcc-4d4d-8f41-b3301b9a917b'),('10I','020d9bce-6d63-4b8d-bc9b-4aa0211fb82f'),('10H','14f09f55-d871-4c29-8127-000b051380bd')]
  try:
   for name,cid in classes:
    calls.clear();rows.clear()
    await page.goto('http://localhost:8080/enseignant/classes/'+cid,wait_until='domcontentloaded')
    await expect(page.get_by_role('heading',name=name,exact=True)).to_be_visible()
    await expect(page.get_by_role('button',name='Donner en devoir',exact=True)).to_be_visible()
    if intercept['block']:
     await expect(page.get_by_text('Chargement du suivi…',exact=True).first).to_be_visible()
     print('OK: titres et formulaire visibles avant le retour des réponses')
     intercept['block']=False;gate.set()
    await expect(page.get_by_text(re.compile(r'\d+/\d+ élèves? (ont|a) fait le devoir')).first).to_be_visible()
    assert calls,'Aucune requête de suivi'
    assert all('or' in c and 'homework_id.in.' in c['or'][0] and '2026-10' not in c['or'][0] and '2026-11' not in c['or'][0] for c in calls),calls
    await page.screenshot(path=f'/tmp/browser/homework-scope/{name}.png')
    print('OK:',name,'suivi chargé,',len(rows),'réponses, filtres ciblés décembre; aucun suivi archivé au démarrage')
    if name=='10H':
     n=len(calls)
     await page.get_by_role('button',name=re.compile('Voir les devoirs archivés')).click()
     await expect(page.get_by_text(re.compile(r'\d+/\d+ élèves? (ont|a) fait le devoir')).first).to_be_visible()
     assert len(calls)>n
     assert any('2026-11' in c.get('or',[''])[0] for c in calls[n:])
     print('OK: anciennes réponses chargées seulement à l’ouverture des archives')
     await page.get_by_role('button',name='Voir les devoirs en cours',exact=True).click()
     await expect(page.get_by_text(re.compile(r'\d+/\d+ élèves? (ont|a) fait le devoir')).first).to_be_visible()
     assert len(calls)>n
   await page.set_viewport_size({'width':390,'height':630})
   intercept['fail']=True
   await page.reload(wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='Réessayer le suivi des devoirs',exact=True)).to_be_visible()
   await expect(page.get_by_role('button',name='Donner en devoir',exact=True)).to_be_visible()
   await expect(page.get_by_text(re.compile(r'\d+/\d+ élèves? (ont|a) fait le devoir'))).to_have_count(0)
   intercept['fail']=False
   await page.get_by_role('button',name='Réessayer le suivi des devoirs',exact=True).click()
   await expect(page.get_by_text(re.compile(r'\d+/\d+ élèves? (ont|a) fait le devoir')).first).to_be_visible()
   await page.screenshot(path='/tmp/browser/homework-scope/mobile.png')
   print('OK: téléphone, refus de lecture sans faux zéro, formulaire accessible et reprise du suivi')
   assert not errors,errors
  except:
   print('FAILED at',page.url);print(await page.locator('body').aria_snapshot())
   await page.screenshot(path='/tmp/browser/homework-scope/failure.png');raise
  finally:
   gate.set();await browser.close()
asyncio.run(main())
