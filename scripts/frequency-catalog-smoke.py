#!/usr/bin/env python3
"""Optional real-catalog smoke and screenshots. Runs locally, guest-only."""
import json, os, hashlib, tempfile, threading
from functools import partial
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from datetime import datetime, timezone
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
file=root/'frequency-catalogs'/'everyday-es.json'
data=json.loads(file.read_text())
assert len(data['words'])==5000 and data['version']==3
assert all(w.get('exampleEs') and w.get('exampleRu') for w in data['words'])
screens=Path(os.environ.get('PREVIEW_DIR') or tempfile.mkdtemp(prefix='spanishapp-real-preview-'))
screens.mkdir(parents=True,exist_ok=True)
print('Catalog SHA256:',hashlib.sha256(file.read_bytes()).hexdigest(),flush=True)
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_address[1]}/'
clock="""(() => {const RealDate=Date; class TestDate extends RealDate{
 constructor(...a){super(...(a.length?a:[TestDate.now()]));} static now(){return Number(localStorage.getItem('test-date'))||RealDate.now();}
 } window.Date=TestDate;})()"""
def date(day):return int(datetime(2026,12,day,12,tzinfo=timezone.utc).timestamp()*1000)
def read_profile(page):
 return page.evaluate("""() => new Promise((res,rej)=>{const req=indexedDB.open('spanishapp-local-data',1);
 req.onsuccess=()=>{const db=req.result;const read=db.transaction('records','readonly').objectStore('records').get('palabras:v1:guest:frequency');
 read.onsuccess=()=>{res(read.result);db.close()};read.onerror=rej};req.onerror=rej})""")
with sync_playwright() as pw:
 browser=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
 for width,height in [(1280,900),(390,844)]:
  c=browser.new_context(viewport={'width':width,'height':height},timezone_id='UTC',service_workers='block')
  c.route('**/config.js',lambda route:route.fulfill(status=200,content_type='application/javascript',body='window.APP_CONFIG={};'))
  c.add_init_script(clock)
  p=c.new_page();errors=[];p.on('pageerror',lambda error:errors.append(str(error)))
  p.goto(url);expect(p.locator('#startup')).to_be_hidden(timeout=10000)
  p.evaluate('(d)=>localStorage.setItem("test-date",String(d))',date(25))
  p.screenshot(path=str(screens/f'onboarding-{width}.png'))
  p.locator('#go-frequency').click();p.screenshot(path=str(screens/f'settings-{width}.png'))
  p.locator('#frequency-save').click();expect(p.locator('#frequency-progress-count')).to_contain_text('Всего в словаре: 10',timeout=10000)
  profile=read_profile(p)
  assert [w['id'] for w in profile['cards']]==[w['id'] for w in data['words'][:10]]
  assert [w['ru'] for w in profile['cards']]==[w['ru'] for w in data['words'][:10]]
  assert [(w.get('exampleEs'),w.get('exampleRu')) for w in profile['cards']]==[(w.get('exampleEs'),w.get('exampleRu')) for w in data['words'][:10]]
  p.evaluate('window.scrollTo(0,0)');p.screenshot(path=str(screens/f'study-{width}.png'),full_page=True)
  expect(p.locator('#frequency-add')).to_be_hidden()
  p.locator('[data-page=history]').click();p.evaluate('window.scrollTo(0,0)');expect(p.locator('#frequency-add')).to_be_visible();p.screenshot(path=str(screens/f'progress-{width}.png'),full_page=True)
  p.locator('[data-page=words]').click();p.evaluate('window.scrollTo(0,0)')
  expect(p.locator('#words-table tr')).to_have_count(10)
  expect(p.locator('#words-table .word-example')).to_have_count(0)
  p.locator('[data-page=study]').click()
  expect(p.locator('#prompt-example')).to_be_visible()
  expect(p.locator('#answer-example')).to_be_hidden()
  p.locator('#reveal').click()
  expect(p.locator('#answer-example')).to_be_visible()
  p.screenshot(path=str(screens/f'card-answer-{width}.png'),full_page=True)
  p.locator('[data-page=words]').click()
  assert p.locator('#page-words .table-wrap').evaluate('el=>el.scrollWidth<=el.clientWidth+1')
  p.screenshot(path=str(screens/f'dictionary-{width}.png'),full_page=True)
  p.locator('[data-page=settings]').click();p.locator('#frequency-panel').scroll_into_view_if_needed()
  expect(p.locator('#frequency-provenance')).to_contain_text('5000')
  p.screenshot(path=str(screens/f'active-settings-{width}.png'),full_page=True)
  for _ in range(3):
   p.reload();expect(p.locator('#startup')).to_be_hidden(timeout=10000)
   expect(p.locator('#frequency-progress-count')).to_contain_text('Всего в словаре: 10')
  p.evaluate('(d)=>localStorage.setItem("test-date",String(d))',date(26))
  p.reload();expect(p.locator('#startup')).to_be_hidden(timeout=10000)
  expect(p.locator('#frequency-progress-count')).to_contain_text('Всего в словаре: 20',timeout=10000)
  profile=read_profile(p)
  assert [w['id'] for w in profile['cards']]==[w['id'] for w in data['words'][:20]]
  assert p.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
  assert not errors, errors
  print(f'{width}px: actual first 10 examples and next-day 10, exact IDs/translations/examples, 3 repeat opens no extra grant, no page errors.',flush=True)
  c.close()
 browser.close()
print('Screenshots:',screens)
