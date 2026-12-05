"""Live school-library flow. Prepare a temporary approved teacher session and a shared
list owned by another teacher; set SCHOOL_LIBRARY_SOURCE to that list ID.
Run: python3 src/test/school-library.flow.py. Uses only temporary lists.
"""
import asyncio, json, os
from pathlib import Path
from playwright.async_api import async_playwright
from lovable_playwright_defaults import signed_in_context

OUT=Path('/tmp/browser/school-library')
SOURCE=os.environ['SCHOOL_LIBRARY_SOURCE']
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser)
  page=await context.new_page()
  errors=[]
  page.on('pageerror',lambda e: errors.append(str(e)))
  requests=[]
  page.on('request',lambda r: requests.append(r) if '/rest/v1/' in r.url else None)
  await page.goto('http://localhost:8080/enseignant/',wait_until='networkidle')
  await page.get_by_role('heading',name='Mes listes',exact=True).wait_for()
  section=page.locator('section').filter(has=page.get_by_role('heading',name='Mes listes',exact=True))
  await section.get_by_placeholder('Titre (ex. La maison)').fill('TEST ÉCOLE propriétaire')
  await section.get_by_role('button',name='Créer',exact=True).click()
  await page.get_by_role('link',name='TEST ÉCOLE propriétaire').click()
  own_id=page.url.split('/')[-1]
  await page.get_by_role('button',name='9H',exact=True).click()
  await page.get_by_placeholder('Allemand (ex. das Haus)').fill('das Haus')
  await page.get_by_placeholder('Français (ex. la maison)').fill('la maison')
  await page.get_by_role('button',name='Ajouter',exact=True).click()
  await page.get_by_text('das Haus',exact=True).wait_for()
  await page.get_by_role('button',name='Partager avec l’école : TEST ÉCOLE propriétaire').click()
  await page.get_by_role('button',name='Retirer de la bibliothèque : TEST ÉCOLE propriétaire').wait_for()
  await page.goto('http://localhost:8080/enseignant/bibliotheque',wait_until='networkidle')
  await page.get_by_role('button',name='9H',exact=True).click()
  await page.get_by_role('heading',name='TEST ÉCOLE propriétaire',exact=True).wait_for()
  assert await page.get_by_role('heading',name='TEST ÉCOLE collègue',exact=True).count()==0
  await page.get_by_role('button',name='10H',exact=True).click()
  tile=page.get_by_role('listitem').filter(has=page.get_by_role('heading',name='TEST ÉCOLE collègue',exact=True))
  await tile.get_by_role('button',name='Aperçu').click()
  await page.get_by_role('dialog').get_by_text('der Hund',exact=True).wait_for()
  await page.get_by_role('dialog').screenshot(path=str(OUT/'preview.png'))
  await page.keyboard.press('Escape')
  await tile.get_by_role('button',name='Copier dans Mes listes').click()
  await tile.get_by_role('link',name='Ouvrir ma copie').click()
  copy_id=page.url.split('/')[-1]
  await page.get_by_role('button',name='A2',exact=True).wait_for()
  assert await page.get_by_role('button',name='10H',exact=True).get_attribute('aria-pressed')=='true'
  await page.get_by_text('der Hund',exact=True).wait_for()
  assert await page.get_by_role('button',name='Partager avec l’école : TEST ÉCOLE collègue').count()==1
  await page.screenshot(path=str(OUT/'copy.png'))
  req=requests[-1]
  base=req.url.split('/rest/v1/')[0]+'/rest/v1/'
  headers={k:v for k,v in (await req.all_headers()).items() if k in ['authorization','apikey']}
  headers['content-type']='application/json'
  async def rpc(name,args):
   response=await page.request.post(base+'rpc/'+name,headers=headers,data=json.dumps(args))
   return response.status,await response.json()
  # Actual server calls: a colleague cannot change the original or directly read private rows.
  status,_=await rpc('set_school_list_shared',{'_list':SOURCE,'_shared':False})
  assert status>=400
  response=await page.request.get(base+'vocab_lists?id=eq.'+SOURCE+'&select=id',headers=headers)
  assert await response.json()==[]
  response=await page.request.get(base+'words?list_id=eq.'+SOURCE+'&select=id',headers=headers)
  assert await response.json()==[]
  # Copied words can be edited independently through the normal editor.
  row=page.get_by_role('listitem').filter(has=page.get_by_text('der Hund',exact=True))
  await row.get_by_role('button',name='Modifier',exact=True).click()
  row=page.get_by_role('listitem').filter(has=page.get_by_role('button',name='OK',exact=True))
  inputs=row.locator('input')
  await inputs.nth(1).fill('mon chien')
  await row.get_by_role('button',name='OK',exact=True).click()
  status,words=await rpc('school_shared_words',{'_list':SOURCE})
  assert status==200 and words[0]['french']=='le chien' and words[0]['example_fr']=='C’est un chien.'
  # Withdrawal removes the original from the library, not the colleague's copies.
  await page.goto('http://localhost:8080/enseignant/listes/'+own_id,wait_until='networkidle')
  status,body=await rpc('copy_school_list',{'_list':own_id})
  assert status==200
  own_copy=body
  await page.get_by_role('button',name='Retirer de la bibliothèque : TEST ÉCOLE propriétaire').click()
  await page.get_by_role('button',name='Partager avec l’école : TEST ÉCOLE propriétaire').wait_for()
  status,_=await rpc('copy_school_list',{'_list':own_id})
  assert status>=400
  response=await page.request.get(base+'vocab_lists?id=eq.'+own_copy+'&select=id',headers=headers)
  assert len(await response.json())==1
  await page.goto('http://localhost:8080/enseignant/bibliotheque',wait_until='networkidle')
  await page.get_by_role('button',name='9H',exact=True).click()
  assert await page.get_by_role('heading',name='TEST ÉCOLE propriétaire',exact=True).count()==0
  await page.get_by_role('button',name='10H',exact=True).click()
  await page.screenshot(path=str(OUT/'desktop.png'))
  await page.set_viewport_size({'width':390,'height':844})
  await page.screenshot(path=str(OUT/'mobile.png'))
  assert await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
  await page.get_by_role('button',name='11H',exact=True).click()
  await page.get_by_text('Aucune liste partagée pour ce degré.',exact=True).wait_for()
  assert not errors, errors
  print('PASS : partage 9H, filtre 10H/11H, aperçu, copie réelle relue, copie privée, modification indépendante, retrait sans effacer les copies, mobile sans débordement.')
  (OUT/'created.json').write_text(json.dumps({'own':own_id,'copy':copy_id,'own_copy':own_copy}))
  await browser.close()
asyncio.run(main())
