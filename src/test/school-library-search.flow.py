"""Live school search regression using a temporary approved teacher session.
Creates temporary lists and deletes only their returned IDs.
"""
import asyncio,json,uuid
from pathlib import Path
from playwright.async_api import async_playwright
from lovable_playwright_defaults import signed_in_context
OUT=Path('/tmp/browser/school-search')
OUT.mkdir(parents=True,exist_ok=True)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser)
  page=await context.new_page()
  requests=[]; errors=[]
  page.on('request',lambda r: requests.append(r) if '/rest/v1/' in r.url else None)
  page.on('pageerror',lambda e: errors.append(str(e)))
  await page.goto('http://localhost:8080/enseignant/bibliotheque',wait_until='networkidle')
  await page.get_by_role('heading',name='Bibliothèque de l’école',exact=True).wait_for()
  req=requests[-1]
  root=req.url.split('/rest/v1/')[0]
  headers={k:v for k,v in (await req.all_headers()).items() if k in ['authorization','apikey']}
  headers['content-type']='application/json'
  user_response=await page.request.get(root+'/auth/v1/user',headers=headers)
  user=await user_response.json()
  assert user_response.ok
  marker='recherche'+uuid.uuid4().hex[:8]
  ids=[]
  async def rpc(search,grade=None,offset=0):
   args={'_search':search,'_offset':offset}
   if grade: args['_grade']=grade
   response=await page.request.post(root+'/rest/v1/rpc/school_search_shared_lists',headers=headers,data=json.dumps(args))
   assert response.ok, response.status
   return await response.json()
  try:
   rows=[{'teacher_id':user['id'],'title':marker+' Maison '+str(n),'description':marker+' animaux','school_grade':'9H','is_shared':True} for n in range(25)]
   rows.extend([{'teacher_id':user['id'],'title':marker+' Maison 10H','description':'Autre thème','school_grade':'10H','is_shared':True},{'teacher_id':user['id'],'title':marker+' Privée','description':'','school_grade':'9H','is_shared':False},{'teacher_id':user['id'],'title':marker+' % _','description':'','school_grade':'11H','is_shared':True}])
   response=await page.request.post(root+'/rest/v1/vocab_lists?select=id',headers={**headers,'prefer':'return=representation'},data=json.dumps(rows))
   assert response.ok, (response.status,await response.text())
   ids=[r['id'] for r in await response.json()]
   first=await rpc('  '+marker.upper()+' MAISON  ','9H')
   second=await rpc(marker+' maison','9H',24)
   assert len(first)==24 and len(second)==1
   assert not set(r['id'] for r in first)&set(r['id'] for r in second)
   assert len(await rpc(marker+' animaux','9H',24))==1
   assert len(await rpc(marker+' maison','10H'))==1
   profile_response=await page.request.get(root+'/rest/v1/profiles?id=eq.'+user['id']+'&select=full_name',headers=headers)
   profiles=await profile_response.json()
   author=profiles[0]['full_name'] if profiles else ''
   if author and marker not in author.lower():
    assert not set(ids)&set(row['id'] for row in await rpc(author))
   assert await rpc(marker+' Privée')==[]
   assert len(await rpc(marker+' % _'))==1
   field=page.get_by_role('searchbox',name='Rechercher par titre ou thème')
   await field.fill(marker.upper()+' MAISON')
   await page.get_by_role('button',name='9H',exact=True).click()
   await page.get_by_role('heading',level=2).first.wait_for()
   await page.get_by_role('button',name='Suivant',exact=True).click()
   await page.get_by_text('Page 2',exact=True).wait_for()
   assert await page.get_by_role('heading',level=2).count()==1
   await field.fill(marker+' animaux')
   await page.get_by_text('Page 1',exact=True).wait_for()
   await page.get_by_role('heading',level=2).first.wait_for()
   await page.get_by_role('button',name='10H',exact=True).click()
   await page.get_by_text('Aucune liste ne correspond à votre recherche pour ce degré.',exact=True).wait_for()
   await page.screenshot(path=str(OUT/'desktop-empty.png'))
   await page.get_by_role('button',name='Effacer la recherche',exact=True).first.click()
   assert await field.input_value()==''
   await page.get_by_role('heading',name=marker+' Maison 10H',exact=True).wait_for()
   await field.fill(marker+' maison')
   await page.get_by_role('heading',name=marker+' Maison 10H',exact=True).wait_for()
   await page.locator('[aria-busy=false]').wait_for()
   assert await page.get_by_role('heading',level=2).count()==1
   await page.screenshot(path=str(OUT/'desktop.png'))
   await page.set_viewport_size({'width':390,'height':844})
   await page.screenshot(path=str(OUT/'mobile.png'))
   assert await page.evaluate('document.documentElement.scrollWidth <= innerWidth')
   await page.reload(wait_until='networkidle')
   await page.get_by_role('searchbox',name='Rechercher par titre ou thème').fill(marker+' maison')
   await page.get_by_role('heading',level=2).first.wait_for()
   assert not errors, errors
   print('PASS : recherche réelle par titre et description, casse/espaces, auteur exclu, listes privées exclues, 9H/10H, pagination et retour page 1, effacement, ordinateur et téléphone sans débordement.')
  finally:
   if ids:
    response=await page.request.delete(root+'/rest/v1/vocab_lists?id=in.('+','.join(ids)+')',headers=headers)
    assert response.ok, response.status
    response=await page.request.get(root+'/rest/v1/vocab_lists?id=in.('+','.join(ids)+')&select=id',headers=headers)
    assert await response.json()==[]
    print('Listes temporaires supprimées et suppression vérifiée.')
   await browser.close()
asyncio.run(main())
