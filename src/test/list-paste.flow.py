import asyncio,json
from pathlib import Path
from urllib.parse import urlsplit
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
ROOT=Path(__file__).parent
expect.set_options(timeout=15000)
async def main():
 errors=[]; writes=[]; fail_words=False
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser,viewport={'width':1280,'height':1800})
  def attach(page):
   page.on('pageerror',lambda e:errors.append(str(e)))
   page.on('console',lambda m:print('CONSOLE:',m.text.split('\n')[0]) if m.type=='error' else None)
   page.on('response',lambda r:errors.append(f'HTTP {r.status} {r.url}') if r.status>=400 and urlsplit(r.url).netloc=='localhost:8080' else None)
   page.on('requestfailed',lambda r:errors.append(r.failure) if urlsplit(r.url).netloc=='localhost:8080' and 'ERR_ABORTED' not in (r.failure or '') else None)
  context.on('page',attach)
  async def intercept(route):
   nonlocal fail_words
   req=route.request
   if req.method=='POST' and any(x in req.url for x in ['/rest/v1/vocab_lists','/rest/v1/words']):
    writes.append((urlsplit(req.url).path,json.loads(req.post_data)))
    if '/rest/v1/words' in req.url and fail_words:
     fail_words=False
     await route.fulfill(status=503,content_type='application/json',body=json.dumps({'message':'simulated temporary failure'}))
    else:
     await route.fulfill(status=201,content_type='application/json',body=json.dumps({'id':'11111111-1111-4111-8111-111111111111'}) if '/vocab_lists' in req.url else 'null')
   elif req.method not in ['GET','HEAD','OPTIONS'] and not any(x in req.url for x in ['/rpc/can_manage_teachers','/rpc/my_list_settings','/rpc/teacher_requests_for_me']):
    raise AssertionError('Unexpected write blocked: '+urlsplit(req.url).path)
   else:await route.continue_()
  await context.route('**/rest/v1/**',intercept)
  page=await context.new_page()
  try:
   await page.goto('http://localhost:8080/enseignant',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='Nouvelle liste',exact=True)).to_be_visible()
   for width,height in [(1280,1800),(390,630)]:
    await page.set_viewport_size({'width':width,'height':height})
    await page.get_by_role('button',name='Nouvelle liste',exact=True).click()
    dialog=page.get_by_role('dialog',name='Nouvelle liste',exact=True)
    await expect(dialog.get_by_label('Titre de la liste',exact=True)).to_be_focused()
    await dialog.get_by_label('Titre de la liste',exact=True).fill('Essai collage')
    text=dialog.get_by_label('Coller les mots (facultatif)',exact=True)
    await text.fill('Français\tAllemand\nle chien\tder Hund\nla maison\tdas Haus, ¨-er\nle chien\tder Hund\nligne à corriger')
    await expect(dialog.get_by_role('button',name='Créer',exact=True)).to_be_disabled()
    await dialog.get_by_role('button',name='Aperçu des mots',exact=True).click()
    await expect(dialog.get_by_label('Allemand · ligne 1',exact=True)).to_have_value('der Hund')
    await expect(dialog.get_by_label('Français · ligne 4',exact=True)).to_have_value('ligne à corriger')
    await expect(dialog.get_by_role('button',name='Créer',exact=True)).to_be_disabled()
    await dialog.get_by_role('button',name='Retirer la ligne 4',exact=True).click()
    await expect(dialog.get_by_role('status')).to_have_text('2 mot(s) prêt(s) à importer · 1 doublon(s) ignoré(s)')
    await dialog.get_by_role('button',name='⇄ Inverser les colonnes',exact=True).click()
    await expect(dialog.get_by_label('Allemand · ligne 1',exact=True)).to_have_value('le chien')
    await dialog.get_by_role('button',name='⇄ Inverser les colonnes',exact=True).click()
    await dialog.get_by_label('Français · ligne 2',exact=True).fill('maison')
    await dialog.screenshot(path=str(ROOT/f'preview-{width}.png'))
    box=await dialog.bounding_box();assert box['x']>=0 and box['x']+box['width']<=width
    before=len(writes)
    await dialog.get_by_role('button',name='Créer',exact=True).click()
    await expect(dialog).to_have_count(0)
    assert len(writes)==before+2,writes
    rows=writes[-1][1];assert len(rows)==2 and rows[0]['german']=='der Hund' and rows[1]['french']=='maison' and rows[1]['german']=='das Haus, ¨-er',rows
    print(f'OK {width}: aperçu, correction, inversion, blocage incomplet, doublons et un ajout groupé simulé')
   await page.get_by_role('button',name='Nouvelle liste',exact=True).click()
   await dialog.get_by_label('Titre de la liste',exact=True).fill('Essai reprise')
   await text.fill('die Katze = le chat')
   await dialog.get_by_role('button',name='Aperçu des mots',exact=True).click()
   fail_words=True; before=len(writes)
   await dialog.get_by_role('button',name='Créer',exact=True).click()
   await expect(dialog.get_by_role('button',name='Réessayer l’import',exact=True)).to_be_enabled()
   await expect(dialog.get_by_label('Allemand · ligne 1',exact=True)).to_have_value('die Katze')
   await expect(dialog.get_by_label('Titre de la liste',exact=True)).to_be_disabled()
   await dialog.get_by_role('button',name='Réessayer l’import',exact=True).click()
   await expect(dialog).to_have_count(0)
   assert len(writes)==before+3 and writes[-1][0].endswith('/words') and writes[-2][0].endswith('/words')
   print('OK: échec simulé conserve les mots, nouvelle tentative sans seconde création de liste')
   await page.get_by_role('button',name='Nouvelle liste',exact=True).click()
   await dialog.get_by_label('Titre de la liste',exact=True).fill('Liste vide')
   await text.fill('der Hund = le chien')
   await dialog.get_by_role('button',name='Aperçu des mots',exact=True).click()
   await text.fill('der Hund = le chien\ndie Katze = le chat')
   await expect(dialog.get_by_role('button',name='Créer',exact=True)).to_be_disabled()
   await text.fill('');before=len(writes)
   await dialog.get_by_role('button',name='Créer',exact=True).click()
   await expect(dialog).to_have_count(0)
   assert len(writes)==before+1
   assert not errors,errors
   print('OK: aperçu invalidé après modification et liste vide toujours possible ; aucune donnée réelle créée')
  except Exception:
   print('FAILED at',page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  finally:await browser.close()
asyncio.run(main())
