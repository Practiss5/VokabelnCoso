import asyncio,json,re
from pathlib import Path
from urllib.parse import urlsplit
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
ROOT=Path(__file__).parent
expect.set_options(timeout=15000)
async def main():
 errors=[]; writes=[]
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser,viewport={'width':1280,'height':1800})
  def attach(page):
   page.on('pageerror',lambda e:errors.append(str(e)))
   page.on('response',lambda r:errors.append(f'HTTP {r.status} {r.url}') if r.status>=400 and urlsplit(r.url).netloc=='localhost:8080' else None)
   page.on('requestfailed',lambda r:errors.append(r.failure) if urlsplit(r.url).netloc=='localhost:8080' and 'ERR_ABORTED' not in (r.failure or '') else None)
  context.on('page',attach)
  async def intercept(route):
   req=route.request
   if req.method=='POST' and any(x in req.url for x in ['/rest/v1/vocab_lists','/rest/v1/list_folders','/rest/v1/rpc/copy_folder']):
    writes.append((req.url,json.loads(req.post_data)))
    await route.fulfill(status=200,content_type='application/json',body=json.dumps({'id':'11111111-1111-4111-8111-111111111111'}) if '/rest/v1/vocab_lists' in req.url else 'null')
   else: await route.continue_()
  await context.route('**/rest/v1/**',intercept)
  page=await context.new_page()
  try:
   await page.goto('http://localhost:8080/enseignant',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='Nouvelle liste',exact=True)).to_be_visible()
   await expect(page.get_by_label('Titre de la liste',exact=True)).to_have_count(0)
   await expect(page.get_by_role('searchbox',name='Rechercher dans Mes listes par titre ou thème',exact=True)).to_be_visible()
   await expect(page.get_by_role('combobox',name=re.compile('^Classeur de ')).filter(visible=True).first).to_be_visible()
   await page.screenshot(path=str(ROOT/'desktop.png'),animations='disabled')
   actions=[('Nouvelle liste','Titre de la liste','Créer','Essai présentation','title'),('Nouveau classeur','Nom du classeur','Créer','Essai classeur','name'),('Copier un classeur','Code du classeur','Copier','A1B2C3D4','_code')]
   for name,label,submit,value,key in actions:
    await page.get_by_role('button',name=name,exact=True).click()
    dialog=page.get_by_role('dialog',name=name,exact=True)
    await expect(dialog).to_be_visible()
    await expect(dialog.get_by_label(label,exact=True)).to_be_focused()
    await dialog.get_by_label(label,exact=True).fill(value)
    await dialog.get_by_role('button',name='Annuler',exact=True).click()
    await expect(dialog).to_have_count(0)
    await expect(page.get_by_role('button',name=name,exact=True)).to_be_focused()
    await page.get_by_role('button',name=name,exact=True).click()
    await expect(dialog.get_by_label(label,exact=True)).to_have_value(value)
    await dialog.get_by_role('button',name=submit,exact=True).click()
    await expect(dialog).to_have_count(0)
    assert writes[-1][1][key]==value,writes[-1]
    print('OK:',name,'ouverture, focus, annulation, envoi simulé et fermeture')
   assert len(writes)==3
   await page.set_viewport_size({'width':390,'height':699})
   await page.get_by_role('button',name='Nouvelle liste',exact=True).scroll_into_view_if_needed()
   await page.screenshot(path=str(ROOT/'mobile.png'),animations='disabled')
   for name,label,submit,value,key in actions:
    await page.get_by_role('button',name=name,exact=True).click()
    dialog=page.get_by_role('dialog',name=name,exact=True)
    await expect(dialog.get_by_label(label,exact=True)).to_have_value('')
    await dialog.get_by_role('button',name='Annuler',exact=True).scroll_into_view_if_needed()
    await expect(dialog.get_by_role('button',name='Annuler',exact=True)).to_be_in_viewport()
    await expect(dialog.get_by_role('button',name=submit,exact=True)).to_be_in_viewport()
    box=await dialog.bounding_box(); assert box['x']>=0 and box['x']+box['width']<=390
    if name=='Nouvelle liste':await page.screenshot(path=str(ROOT/'mobile-dialog.png'),animations='disabled')
    await page.keyboard.press('Escape')
    await expect(dialog).to_have_count(0)
   assert await page.evaluate('document.documentElement.scrollWidth <= innerWidth')
   assert not errors,errors
   print('OK: téléphone sans débordement, trois fenêtres, fermeture Échap ; aucune donnée créée.')
  except Exception:
   print('FAILED at',page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  finally:await browser.close()
asyncio.run(main())
