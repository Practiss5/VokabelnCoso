import asyncio,re
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
expect.set_options(timeout=15000)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser,viewport={'width':1280,'height':1800})
  page=await context.new_page()
  page.on('pageerror',lambda e:print('PAGEERROR',e))
  page.on('console',lambda m:m.type=='error' and print('CONSOLE ERROR',m.text))
  try:
   async with page.expect_response(lambda r:'/rpc/my_list_settings' in r.url) as event:
    await page.goto('http://localhost:8080/enseignant',wait_until='domcontentloaded')
   response=await event.value
   assert response.status==200
   settings=await response.json()
   assert settings
   await expect(page.get_by_role('heading',name='Mes listes',exact=True)).to_be_visible()
   buttons=page.get_by_role('button',name=re.compile(r'^(Partager avec l’école|Retirer de la bibliothèque) :'))
   await expect(buttons).to_have_count(len(settings))
   headers={k:v for k,v in response.request.headers.items() if k in ('authorization','apikey')}
   base=response.url.split('/rpc/')[0]
   visible=await context.request.get(base+'/vocab_lists?select=id,title',headers=headers)
   assert visible.status==200
   rows=await visible.json()
   chosen=next(r for r in rows if r['id']==settings[0]['id'])
   for column in ['school_grade','is_shared']:
    denied=await context.request.get(base+'/vocab_lists?select='+column,headers=headers)
    assert denied.status==403
   unavailable=await context.request.post(base+'/rpc/my_list_settings',headers=headers,data={'_list':'00000000-0000-0000-0000-000000000000'})
   assert unavailable.status==200 and await unavailable.json()==[]
   print('OK: accès direct aux deux réglages refusé; titres conservés; réglages enseignants chargés; liste étrangère absente')
   await page.screenshot(path='/tmp/browser/list-settings/desktop.png')
   await page.goto('http://localhost:8080/enseignant/listes/'+chosen['id'],wait_until='domcontentloaded')
   group=page.get_by_role('group',name='Degré scolaire',exact=True)
   await expect(group).to_be_visible()
   grade=settings[0]['school_grade'] or 'Non classée'
   await expect(group.get_by_role('button',name=grade,exact=True)).to_have_attribute('aria-pressed','true')
   share=('Retirer de la bibliothèque' if settings[0]['is_shared'] else 'Partager avec l’école')+' : '+chosen['title']
   await expect(page.get_by_role('button',name=share,exact=True)).to_be_visible()
   await page.reload(wait_until='domcontentloaded')
   await expect(group.get_by_role('button',name=grade,exact=True)).to_have_attribute('aria-pressed','true')
   await page.set_viewport_size({'width':390,'height':699})
   await expect(page.get_by_role('button',name=share,exact=True)).to_be_visible()
   await page.screenshot(path='/tmp/browser/list-settings/mobile.png')
   print('OK: degré et partage identiques avant/après rechargement, ordinateur et téléphone; aucune donnée modifiée')
  except Exception:
   print('FAILED at',page.url)
   print(await page.locator('body').aria_snapshot())
   await page.screenshot(path='/tmp/browser/list-settings/failure.png')
   raise
  await browser.close()
asyncio.run(main())
