import asyncio,re,json
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser,viewport={"width":1280,"height":1800})
  page=await context.new_page()
  page.on('pageerror',lambda e: print('PAGEERROR',e))
  calls=[]
  page.on('request',lambda r: calls.append(r.url) if 'class_statistics_summary' in r.url else None)
  try:
   await page.goto('http://localhost:8080/enseignant',wait_until='domcontentloaded')
   link=page.get_by_role('link',name=re.compile(r'^10I 22 élèves'))
   await expect(link).to_be_visible()
   await link.click()
   await expect(page.get_by_role('heading',name='10I',exact=True)).to_be_visible()
   trigger=page.get_by_role('button',name=re.compile('Suivi détaillé des élèves'))
   await expect(trigger).to_have_attribute('aria-expanded','false')
   await expect(page.get_by_role('columnheader',name='Réponses',exact=True)).not_to_be_visible()
   assert len(calls)==0,'Résumé chargé avant ouverture'
   async with page.expect_response(lambda r:'class_statistics_summary' in r.url) as resp:
    await trigger.click()
   response=await resp.value
   assert response.status==200
   payload=await response.json()
   assert len(payload['rows'])>0
   await expect(page.get_by_role('columnheader',name='Réponses',exact=True)).to_be_visible()
   headers={k:v for k,v in response.request.headers.items() if k in ('authorization','apikey')}
   base=response.url.split('/rpc/')[0]
   ids=','.join(r['id'] for r in payload['rows'])
   async def read_all(table,select):
    rows=[]
    for offset in range(0,1000000,1000):
     r=await context.request.get(base+'/'+table,headers=headers,params={'select':select,'student_id':'in.('+ids+')','order':'student_id','offset':str(offset),'limit':'1000'})
     assert r.status==200
     part=await r.json();rows+=part
     if len(part)<1000:return rows
    raise AssertionError('Trop de lignes')
   reviews=await read_all('reviews','student_id,correct')
   steps=await read_all('skill_progress','student_id,word_id,skill,step')
   times=await read_all('study_time','student_id,list_id,seconds')
   for student in payload['rows']:
    rs=[r for r in reviews if r['student_id']==student['id']]
    assert student['total']==len(rs)
    if rs:assert student['rate']==int(100*sum(r['correct'] for r in rs)/len(rs)+0.5)
    words={r['word_id'] for r in steps if r['student_id']==student['id']}
    mastered=0
    for word in words:
     ws={r['skill']:r['step'] for r in steps if r['student_id']==student['id'] and r['word_id']==word}
     mastered+=ws.get('writing',0)>=3 and max(ws.get('recognition',0),ws.get('translation',0))>=3
    assert student['seen']==len(words) and student['mastered']==mastered
    assert {t['list']:t['seconds'] for t in student['time']}=={t['list_id']:t['seconds'] for t in times if t['student_id']==student['id']}
   denied=await context.request.post(response.url,headers=headers,data={'_class':'00000000-0000-0000-0000-000000000000'})
   assert denied.status==403
   print('OK: mêmes totaux, réussites et maîtrises que les données brutes; autre classe refusée')
   await page.screenshot(path='/tmp/browser/class-panel/desktop.png')
   await trigger.click()
   await trigger.click()
   await expect(page.get_by_role('columnheader',name='Réponses',exact=True)).to_be_visible()
   assert len(calls)==1,'Cache non réutilisé'
   await page.set_viewport_size({'width':390,'height':699})
   await trigger.click()
   await expect(trigger).to_have_attribute('aria-expanded','false')
   await trigger.focus()
   await page.keyboard.press('Enter')
   await expect(trigger).to_have_attribute('aria-expanded','true')
   await expect(page.get_by_role('combobox',name='Temps passé sur',exact=True)).to_be_visible()
   await page.screenshot(path='/tmp/browser/class-panel/mobile.png')
   assert await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'),'Débordement horizontal de la page'
   print('OK: 10I réelle, suivi fermé, résumé sur demande, cache, clavier, ordinateur et téléphone; aucune donnée modifiée')
   print('Résumé: élèves=',len(payload['rows']),'octets=',len(json.dumps(payload)))
   fail={'on':True}
   async def failed_rpc(route):
    if fail['on']:await route.fulfill(status=503,content_type='application/json',body='{"message":"Test de coupure"}')
    else:await route.continue_()
   await page.route('**/rpc/class_statistics_summary',failed_rpc)
   await page.reload(wait_until='domcontentloaded')
   await expect(page.get_by_role('heading',name='10I',exact=True)).to_be_visible()
   await page.get_by_role('button',name=re.compile('Suivi détaillé des élèves')).click()
   retry=page.get_by_role('button',name='Réessayer le suivi',exact=True)
   await expect(retry).to_be_visible()
   await expect(page.get_by_role('heading',name='📅 Devoirs',exact=True)).to_be_visible()
   fail['on']=False
   await retry.click()
   await expect(page.get_by_role('columnheader',name='Réponses',exact=True)).to_be_visible()
   print('OK: coupure simulée, devoirs accessibles et reprise du suivi sans quitter la page')
  except:
   print(await page.locator('body').aria_snapshot())
   raise
  await browser.close()
asyncio.run(main())
