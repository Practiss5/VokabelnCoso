import asyncio, re, zipfile
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
expect.set_options(timeout=15000)
ROOT=Path(__file__).parent
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser,viewport={'width':1280,'height':1800},accept_downloads=True)
  page=await context.new_page()
  errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('console',lambda m:m.type=='error' and errors.append(m.text))
  try:
   async with page.expect_response(lambda r:'/rpc/my_list_settings' in r.url) as response_event:
    await page.goto('http://localhost:8080/enseignant',wait_until='domcontentloaded')
   response=await response_event.value
   settings=await response.json()
   assert settings
   await expect(page.get_by_role('heading',name='Mes listes',exact=True)).to_be_visible()
   await page.goto('http://localhost:8080/enseignant/listes/'+settings[0]['id'],wait_until='domcontentloaded')
   cards=page.get_by_role('region',name='Cartes à découper',exact=True)
   await expect(cards.get_by_role('button',name='Préparer les cartes Word (0)',exact=True)).to_be_disabled()
   selections=page.get_by_role('checkbox',name=re.compile(r'^Sélectionner .* pour les cartes,'))
   await expect(selections).not_to_have_count(0)
   count=await selections.count()
   # Select only the first 13, or all if this list is shorter.
   chosen=min(13,count)
   for i in range(chosen): await selections.nth(i).check()
   await cards.get_by_role('button',name=f'Préparer les cartes Word ({chosen})',exact=True).click()
   await expect(cards.get_by_role('status')).to_have_text(f'Document prêt : {(chosen+11)//12} feuille(s) recto-verso.')
   async with page.expect_download() as event:
    await cards.get_by_role('button',name='Télécharger les cartes Word',exact=True).click()
   download=await event.value
   await download.save_as(ROOT/'cards.docx')
   assert download.suggested_filename.endswith('.docx')
   assert (ROOT/'cards.docx').stat().st_size>1000
   with zipfile.ZipFile(ROOT/'cards.docx') as z:
    xml=z.read('word/document.xml').decode()
    assert 'w:val="dashed"' in xml
   await cards.screenshot(path=str(ROOT/'desktop.png'))
   # A changed selection invalidates the prepared document.
   await selections.nth(0).uncheck()
   await expect(cards.get_by_role('button',name='Télécharger les cartes Word',exact=True)).to_have_count(0)
   await page.set_viewport_size({'width':390,'height':699})
   await expect(cards.get_by_role('button',name=f'Préparer les cartes Word ({chosen-1})',exact=True)).to_be_visible()
   await cards.screenshot(path=str(ROOT/'mobile.png'))
   assert await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
   await page.get_by_role('button',name='Tout décocher',exact=True).click()
   await expect(cards.get_by_role('button',name='Préparer les cartes Word (0)',exact=True)).to_be_disabled()
   await page.get_by_role('button',name='Tout cocher',exact=True).click()
   await expect(cards.get_by_role('button',name=f'Préparer les cartes Word ({count})',exact=True)).to_be_enabled()
   assert not errors,errors
   print(f'OK: {chosen} mots sélectionnés, fichier Word téléchargé; préparation invalidée après modification; tout cocher/décocher; ordinateur et téléphone, aucune donnée changée.')
  except Exception:
   print('FAILED at',page.url)
   print(await page.locator('body').aria_snapshot())
   await page.screenshot(path=str(ROOT/'failure.png'))
   raise
  await browser.close()
asyncio.run(main())
