import asyncio,json,os
from pathlib import Path
from playwright.async_api import async_playwright,expect
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  page=await browser.new_page(viewport={'width':390,'height':630} if os.environ.get('INP_MOBILE') else {'width':1280,'height':1800})
  page.on('pageerror',lambda e: print('PAGEERROR',e))
  cdp=await page.context.new_cdp_session(page)
  await cdp.send('Emulation.setCPUThrottlingRate',{'rate':4})
  await page.add_init_script("""window.timings=[];new PerformanceObserver(list=>{for(const e of list.getEntries())if(e.interactionId)window.timings.push({name:e.name,duration:e.duration,processing:e.processingEnd-e.processingStart});}).observe({type:'event',buffered:true,durationThreshold:16});""")
  try:
   await page.goto('http://localhost:8080/auth',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='Lecture facile (dyslexie) : désactivée',exact=True)).to_be_visible()
   await page.get_by_role('button',name='🧑‍🏫 Enseignant',exact=True).click()
   await expect(page.get_by_role('heading',name='Connexion enseignant',exact=True)).to_be_visible()
   for i in range(5):
    await page.get_by_label('Identifiant (ou e-mail)',exact=True).fill('')
    await page.get_by_label('Identifiant (ou e-mail)',exact=True).press_sequentially('test-enseignant')
    await page.get_by_label('Mot de passe',exact=True).fill('')
    await page.get_by_label('Mot de passe',exact=True).press_sequentially('mot-de-passe-test')
   await expect(page.get_by_label('Identifiant (ou e-mail)',exact=True)).to_have_value('test-enseignant')
   submitted=[]
   async def refuse_test_login(route):
    data=route.request.post_data_json
    submitted.append(data)
    await route.fulfill(status=400,content_type='application/json',body=json.dumps({'code':'invalid_credentials','message':'Invalid login credentials'}))
   await page.route('**/auth/v1/token?**',refuse_test_login)
   await page.get_by_role('button',name='Se connecter',exact=True).click()
   await expect(page.get_by_text('Identifiant ou mot de passe incorrect.',exact=True)).to_be_visible()
   assert len(submitted)==1 and submitted[0]['password']=='mot-de-passe-test'
   assert submitted[0]['email'].startswith('t-test-enseignant@')
   await expect(page.get_by_label('Mot de passe',exact=True)).to_have_value('mot-de-passe-test')
   await page.get_by_role('button',name='Créer un compte enseignant',exact=True).click()
   await expect(page.get_by_label("Prénom et nom (affiché dans l'application)",exact=True)).to_be_visible()
   await page.get_by_role('button',name="J'ai déjà un compte",exact=True).click()
   await expect(page.get_by_role('heading',name='Connexion enseignant',exact=True)).to_be_visible()
   await page.get_by_role('button',name='🎒 Élève',exact=True).click()
   await expect(page.get_by_role('heading',name='Connexion élève',exact=True)).to_be_visible()
   await page.get_by_label("Ton code personnel (donné par l'enseignant)",exact=True).press_sequentially('k7m9p2x4')
   await expect(page.get_by_label("Ton code personnel (donné par l'enseignant)",exact=True)).to_have_value('K7M9P2X4')
   await page.get_by_role('button',name='Lecture facile (dyslexie) : désactivée',exact=True).click()
   await expect(page.get_by_role('button',name='Lecture facile (dyslexie) : activée',exact=True)).to_be_visible()
   await page.screenshot(path='/tmp/browser/inp/auth.png')
   events=await page.evaluate('window.timings')
   print(json.dumps({'events':len(events),'max_duration':max([e['duration'] for e in events],default=0),'processing_total':sum(e['processing'] for e in events),'events_over_200':sum(e['duration']>200 for e in events)},indent=2))
   print('OK: saisie enseignant, inscription, retour et code élève; aucun compte créé')
  except Exception:
   print(await page.locator('body').aria_snapshot());raise
  await browser.close()
asyncio.run(main())
