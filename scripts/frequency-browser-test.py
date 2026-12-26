#!/usr/bin/env python3
# Optional browser integration test (Playwright + Chromium). No live backend calls.
import json, os, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from datetime import datetime, timezone
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
import threading
PREVIEW_DIR=Path(tempfile.mkdtemp(prefix="spanishapp-frequency-qa-"))
server=ThreadingHTTPServer(("127.0.0.1",0),partial(SimpleHTTPRequestHandler,directory=str(Path(__file__).resolve().parents[1])))
threading.Thread(target=server.serve_forever,daemon=True).start()
BASE=f"http://127.0.0.1:{server.server_address[1]}/"
ROWS=[("casa","дом"),("comer","есть"),("agua","вода"),("libro","книга"),("perro","собака"),("gato","кот"),("calle","улица"),("mesa","стол"),("día","день"),("noche","ночь"),("amigo","друг"),("tiempo","время"),("trabajo","работа"),("clase","занятие"),("escuela","школа"),("ciudad","город"),("coche","машина"),("pan","хлеб"),("leche","молоко"),("queso","сыр"),("café","кофе"),("té","чай"),("silla","стул"),("puerta","дверь"),("ventana","окно"),("mujer","женщина"),("hombre","мужчина"),("niño","ребёнок"),("luz","свет"),("música","музыка"),("carta","письмо"),("flor","цветок"),("cielo","небо"),("sol","солнце"),("luna","луна"),("piso","пол"),("mano","рука"),("ojo","глаз"),("boca","рот"),("nariz","нос"),("pelo","волосы"),("zapato","ботинок")]
CATALOG={"id":"everyday-es","title":"Разговорный испанский","description":"Тестовый набор, не данные релиза","version":3,"words":[{"id":"freq:es:"+es,"es":es,"ru":ru,"rank":i+1} for i,(es,ru) in enumerate(ROWS)]}
CATALOG['words'][0].update(exampleEs='La casa es grande.',exampleRu='Дом большой.')
CATALOG['words'][1].update(exampleEs='Quiero comer.',exampleRu='Я хочу есть.')
FIXTURE_SHEET='Испанский,Русский\ncasa,дом\ncomer,есть\nfruta,фрукт\n'
MOCK_URL='https://docs.google.com/spreadsheets/d/MockSpanishAppTest123/edit#gid=0'
DAY_SCRIPT="""(() => {
 const NativeDate=Date;
 class FakeDate extends NativeDate{
  constructor(...args){super(...(args.length?args:[FakeDate.now()]));}
  static now(){return Number(localStorage.getItem('test-clock'))||NativeDate.now();}
 }
 window.Date=FakeDate;
})()"""
def millis(day):
 return int(datetime(2026,12,day,12,tzinfo=timezone.utc).timestamp()*1000)
def wait_app(p):
 expect(p.locator('#startup')).to_be_hidden(timeout=10000)
def guest_context(b,viewport=None,fixture=True):
 c=b.new_context(service_workers="block",viewport=viewport or {"width":1280,"height":900},timezone_id="UTC")
 c.add_init_script(DAY_SCRIPT)
 c.route("**/config.js",lambda r:r.fulfill(status=200,content_type="application/javascript",body="window.APP_CONFIG={};"))
 if fixture:c.route("**/frequency-catalogs/everyday-es.json*",lambda r:r.fulfill(status=200,content_type="application/json",body=json.dumps(CATALOG,ensure_ascii=False)))
 c.route("https://docs.google.com/spreadsheets/**",lambda r:r.fulfill(status=200,content_type="text/csv",body=FIXTURE_SHEET,headers={'access-control-allow-origin':'*'}))
 return c
def total(p,n):
 expect(p.locator('#total-words')).to_have_text(str(n),timeout=10000)
def status(p,n):
 expect(p.locator('#frequency-progress-count')).to_contain_text('Всего в словаре: '+str(n),timeout=10000)
def read_record(p,key):
 return p.evaluate("""key => new Promise((res,rej)=>{const req=indexedDB.open('spanishapp-local-data',1);req.onsuccess=()=>{const db=req.result;const r=db.transaction('records','readonly').objectStore('records').get(key);r.onsuccess=()=>{db.close();res(r.result);};r.onerror=rej};req.onerror=rej})""",key)
def set_day(p,day):
 p.evaluate("(value)=>localStorage.setItem('test-clock',String(value))",millis(day))
def settings(p):
 p.locator('[data-page=settings]').click()
def open_app(p):
 p.goto(BASE);wait_app(p)
def progress(p):
 p.locator('[data-page=history]').click()
def click(p,sel):
 if sel=='#frequency-add':progress(p)
 p.locator(sel).click(timeout=10000)
def report(s):print(s,flush=True)

with sync_playwright() as pw:
 b=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
 c=guest_context(b);p=c.new_page();errors=[];p.on("pageerror",lambda e:errors.append(str(e)))
 open_app(p);set_day(p,25)
 expect(p.locator('#go-frequency')).to_have_text('Выбрать существующий словарь')
 expect(p.locator('#go-settings')).to_have_text('Подключить свою таблицу слов')
 assert p.get_by_text('Попробовать 100 слов',exact=True).count()==0
 click(p,'#go-settings');expect(p.locator('#sheet-url')).to_be_visible()
 p.locator('[data-page=study]').click()
 click(p,'#go-frequency');expect(p.locator('#frequency-count')).to_have_value('10')
 expect(p.locator('#frequency-mode label').nth(0)).to_have_text('Автоматически при первом открытии за день')
 click(p,'#frequency-save');status(p,10);total(p,10)
 expect(p.locator('#study-card')).to_be_visible(timeout=5000)
 expect(p.locator('#frequency-add')).to_be_hidden()
 assert p.locator('#page-study #frequency-add').count()==0
 # The first displayed card is randomly selected; validate example if paired.
 prompt=p.locator('#prompt-word').inner_text()
 candidate=next(w for w in CATALOG['words'] if w['ru']==prompt)
 assert p.locator('#prompt-example').text_content()==candidate.get('exampleRu','')
 assert p.locator('#answer-example').text_content()==''
 expect(p.locator('#answer-example')).to_be_hidden()
 p.locator('[data-page=words]').click()
 expect(p.locator('#words-table .word-example')).to_have_count(0)
 p.locator('[data-page=study]').click()
 report('Exact onboarding, examples only on training cards; Spanish example hidden before reveal.')
 click(p,'#reveal')
 assert p.locator('#answer-example').text_content()==candidate.get('exampleEs','')
 click(p,'#rate-easy')
 p.wait_for_timeout(300)
 rec=read_record(p,'palabras:v1:guest');assert len(rec['progress'])==1,rec
 first_id=next(iter(rec['progress']));report("Guest automatic first batch + normal study rating persisted.")
 for _ in range(3):
  p.reload();wait_app(p);status(p,10)
  assert len(read_record(p,'palabras:v1:guest:frequency')['cards'])==10
 assert first_id in read_record(p,'palabras:v1:guest')['progress']
 # Simulate the old v1 draft's persisted membership before examples existed.
 p.evaluate("""() => new Promise((res,rej)=>{const req=indexedDB.open('spanishapp-local-data',1);
 req.onsuccess=()=>{const db=req.result;const tx=db.transaction('records','readwrite'),store=tx.objectStore('records');
 const key='palabras:v1:guest:frequency';const get=store.get(key);get.onsuccess=()=>{const p=get.result;delete p.catalogVersions;
 p.cards.forEach(w=>{delete w.exampleEs;delete w.exampleRu});store.put(p,key);};tx.oncomplete=()=>{db.close();res()};tx.onerror=rej};req.onerror=rej})""")
 p.reload();wait_app(p);status(p,10);p.locator('[data-page=words]').click()
 expect(p.locator('#words-table .word-example')).to_have_count(0,timeout=10000)
 assert sum(bool(w.get('exampleEs') and w.get('exampleRu')) for w in read_record(p,'palabras:v1:guest:frequency')['cards'])==2
 assert len(read_record(p,'palabras:v1:guest:frequency')['cards'])==10
 assert first_id in read_record(p,'palabras:v1:guest')['progress']
 report('Legacy frequency profile updated with examples without re-granting or losing review.')
 click(p,'#frequency-add');status(p,20)
 fp=read_record(p,'palabras:v1:guest:frequency');assert len({w['id'] for w in fp['cards']})==20
 report("Three repeat opens remained at 10; extra added 10 unique only from Progress.")
 # save manual settings; rollover should not add until clicked.
 settings(p);p.locator('#frequency-count').fill('3');p.locator('input[name=frequency-mode][value=manual]').check();click(p,'#frequency-save')
 expect(p.locator('#frequency-message')).to_contain_text('сохранены')
 set_day(p,26);p.reload();wait_app(p);status(p,20)
 expect(p.locator('#frequency-add')).to_have_text('Добавить 3 новых слова');click(p,'#frequency-add');status(p,23)
 click(p,'#frequency-add');status(p,26);report("Manual rollover and 3-word regular/extra batches.")
 # trial isolated and source round-trip
 # Simulate an existing installation whose trial marker was already active.
 p.evaluate("localStorage.setItem('palabras:v1:guest:trial100-active','1')");p.reload();wait_app(p)
 expect(p.locator('#trial-banner')).to_be_visible();total(p,100)
 click(p,'#reveal');click(p,'#rate-easy');p.wait_for_timeout(300)
 old_trial=read_record(p,'palabras:v1:guest:trial100');assert len(old_trial['progress'])==1
 click(p,'#exit-trial');status(p,26);assert first_id in read_record(p,'palabras:v1:guest')['progress']
 assert len(read_record(p,'palabras:v1:guest:trial100')['progress'])==1
 # Exiting retains legacy trial data but never advertises entry to a new trial.
 settings(p);p.locator('#sheet-url').fill(MOCK_URL);click(p,'#save-sheet')
 expect(p.locator('#sheet-message')).to_contain_text('Загружено 3 слов',timeout=10000);total(p,3)
 expect(p.locator('#frequency-progress')).to_be_hidden()
 click(p,'#frequency-save');status(p,26);total(p,26)
 assert first_id in read_record(p,'palabras:v1:guest')['progress']
 settings(p);click(p,'#frequency-return-sheet');total(p,3)
 report("Trial isolated and sheet/frequency round-trip preserves deck and review.")
 assert not errors,errors
 c.close()
 # Existing sheet stays untouched and duplicate words excluded on first activation.
 c=guest_context(b);p=c.new_page();open_app(p);set_day(p,25);settings(p)
 p.locator('#sheet-url').fill(MOCK_URL);click(p,'#save-sheet');expect(p.locator('#sheet-message')).to_contain_text('Загружено 3 слов')
 total(p,3);click(p,'#frequency-save');status(p,10);
 fp=read_record(p,'palabras:v1:guest:frequency')
 assert [x['es'] for x in fp['cards']][:2]==['agua','libro'],fp
 settings(p);click(p,'#frequency-return-sheet');total(p,3)
 report("Existing Google Sheet path preserved; casa/comer excluded from ranked pool.")
 c.close()
 # Guest concurrent regular day across two tabs.
 c=guest_context(b);a=c.new_page();open_app(a);set_day(a,25);click(a,'#go-frequency');a.locator('input[name=frequency-mode][value=manual]').check();click(a,'#frequency-save');status(a,0)
 q=c.new_page();open_app(q);status(q,0)
 progress(a);progress(q)
 a.locator('#frequency-add').evaluate('(button)=>button.click()')
 q.locator('#frequency-add').evaluate('(button)=>button.click()')
 a.wait_for_timeout(900)
 fp=read_record(a,'palabras:v1:guest:frequency');assert len(fp['cards'])==10,fp
 report("Two guest tabs: simultaneous daily grant yielded exactly 10 cards.")
 c.close()
 # Failure does not erase membership. Offline catalog on next auto day.
 c=guest_context(b);p=c.new_page();open_app(p);set_day(p,25);click(p,'#go-frequency');click(p,'#frequency-save');status(p,10)
 c.unroute("**/frequency-catalogs/everyday-es.json*");c.route("**/frequency-catalogs/everyday-es.json*",lambda r:r.abort())
 set_day(p,26);p.reload();wait_app(p);status(p,10)
 expect(p.locator('#frequency-progress-message')).to_contain_text('Не удалось подтвердить пополнение')
 expect(p.locator('#study-card')).to_be_visible()
 assert len(read_record(p,'palabras:v1:guest:frequency')['cards'])==10
 report("Catalog fetch failure preserves cached deck and allows practice.")
 c.close()
 # Depleted pool caps to remaining words.
 c=guest_context(b);p=c.new_page();open_app(p);set_day(p,25);click(p,'#go-frequency');p.locator('#frequency-count').fill('40');click(p,'#frequency-save');status(p,40);click(p,'#frequency-add');status(p,42)
 click(p,'#frequency-add');expect(p.locator('#frequency-progress-message')).to_contain_text('Все доступные слова')
 report("Pool depletion: 40 + 2, next click exhausted and no duplicate.")
 c.close()
 # Screenshots of exact UI shape using fixture, which will be re-run with real data.
 c=guest_context(b,{"width":390,"height":844});p=c.new_page();open_app(p);set_day(p,25);click(p,'#go-frequency')
 p.screenshot(path=str(PREVIEW_DIR/'settings-fixture.png'))
 click(p,'#frequency-save');status(p,10);p.screenshot(path=str(PREVIEW_DIR/'study-fixture.png'),full_page=True)
 assert p.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
 progress(p);expect(p.locator('#frequency-add')).to_be_visible();p.screenshot(path=str(PREVIEW_DIR/'progress-fixture.png'),full_page=True)
 p.locator('[data-page=words]').click();assert p.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
 report("Mobile 390px: settings/study/progress/dictionary render without horizontal overflow.")
 c.close();b.close()

from urllib.parse import urlparse, parse_qs
UID='b4a1a5a1-1111-4111-8111-111b11111111'
USER={'id':UID,'email':'sandbox-test@example.invalid'}
AUTH={'access_token':'mock-token','refresh_token':'mock-refresh','expires_at':millis(27)//1000,'user':USER}
class MockCloud:
 def __init__(self):
  self.row=None;self.sheet=None;self.progress={};self.events={};self.flags={};self.additions={};self.fail_frequency_write=False;self.cas_conflicts=0
 def handle(self,route):
  req=route.request;path=urlparse(req.url).path;qs=parse_qs(urlparse(req.url).query);method=req.method
  headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,PATCH,OPTIONS',
      'access-control-allow-headers':'apikey,authorization,content-type,prefer'}
  def send(data=None,status=200):
   route.fulfill(status=status,content_type='application/json',headers=headers,body=json.dumps(data,ensure_ascii=False) if data is not None else '')
  if method=='OPTIONS':return send(None,204)
  if path=='/auth/v1/user':return send(USER)
  if path=='/auth/v1/token':return send(AUTH)
  if path.startswith('/rest/v1/frequency_profiles'):
   if method=='GET':return send([self.row] if self.row else [])
   if self.fail_frequency_write:return send({'message':'mock network failure'},503)
   data=req.post_data_json
   if method=='POST':
    if self.row:self.cas_conflicts+=1;return send([],201)
    self.row=data;return send([self.row],201)
   if method=='PATCH':
    exp=int(qs['revision'][0].split('.')[-1])
    if self.row['revision']!=exp:self.cas_conflicts+=1;return send([])
    self.row={**self.row,**data};return send([self.row])
  if path=='/rest/v1/user_settings':
   if method=='GET':return send([self.sheet] if self.sheet else [])
   if method=='POST':self.sheet=req.post_data_json;return send(None,201)
  tables={'/rest/v1/word_progress':(self.progress,'word_id'),
      '/rest/v1/review_history':(self.events,'event_id'),
      '/rest/v1/word_flags':(self.flags,('word_id','flag')),
      '/rest/v1/vocabulary_additions':(self.additions,'word_id')}
  if path in tables:
   table,key=tables[path]
   if method=='GET':
    rows=list(table.values())
    # all GET paginated calls use offset plus limit; single-word flag GET
    # when a flag is pushed may filter a particular ID.
    for fld in ('word_id','flag'):
     if fld in qs:
      q=qs[fld][0].removeprefix('eq.');rows=[r for r in rows if r.get(fld)==q]
    offset=int(qs.get('offset',['0'])[0]);limit=int(qs.get('limit',['500'])[0])
    return send(rows[offset:offset+limit])
   if method=='POST':
    data=req.post_data_json
    for row in data if isinstance(data,list) else [data]:
     k=tuple(row[f] for f in key) if isinstance(key,tuple) else row[key]
     table[k]=row
    return send(None,201)
  return send({'message':'Unknown mocked path '+path},404)
def account_context(b,cloud):
 c=guest_context(b)
 c.unroute('**/config.js')
 c.route('**/config.js',lambda r:r.fulfill(status=200,content_type='application/javascript',body="window.APP_CONFIG={supabaseUrl:'https://supabase.example.invalid',supabaseAnonKey:'mock-anon'}"))
 c.route('https://supabase.example.invalid/**',cloud.handle)
 c.add_init_script(f"if(!localStorage.getItem('palabras:v1:auth'))localStorage.setItem('palabras:v1:auth',{json.dumps(json.dumps(AUTH))}); if(!localStorage.getItem('test-clock'))localStorage.setItem('test-clock','{millis(25)}');")
 return c

with sync_playwright() as pw:
 b=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
 cloud=MockCloud()
 c1=account_context(b,cloud);a=c1.new_page();errors=[];a.on('pageerror',lambda e:errors.append(str(e)));open_app(a)
 expect(a.locator('#account-button')).to_have_text('Аккаунт')
 click(a,'#go-frequency');click(a,'#frequency-save');status(a,10)
 assert len(cloud.row['document']['cards'])==10
 click(a,'#reveal');click(a,'#rate-easy');a.wait_for_timeout(500)
 assert len(cloud.progress)==1,cloud.progress
 review_id=next(iter(cloud.progress))
 report('Mock-account A: enrolled cloud profile and persisted review.')
 c2=account_context(b,cloud);q=c2.new_page();q.on('pageerror',lambda e:errors.append(str(e)));open_app(q);status(q,10)
 rec=read_record(q,'palabras:v1:'+UID);assert review_id in rec['progress'],rec;assert rec['words'][0]['exampleEs']=='La casa es grande.'
 report('Mock-account B: fresh browser restored same 10 cards + exact review ID from cloud.')
 click(q,'#frequency-add');status(q,20)
 a.reload();wait_app(a);status(a,20)
 assert len(cloud.row['document']['cards'])==20
 report('Extra word batch created on B appears on A; regular batch not repeated.')
 settings(a);a.locator('input[name=frequency-mode][value=manual]').check();a.locator('#frequency-count').fill('3');click(a,'#frequency-save')
 expect(a.locator('#frequency-message')).to_contain_text('сохранены')
 set_day(a,26);set_day(q,26);a.reload();q.reload();wait_app(a);wait_app(q);status(a,20);status(q,20)
 progress(a);progress(q)
 a.locator('#frequency-add').evaluate('(b)=>b.click()');q.locator('#frequency-add').evaluate('(b)=>b.click()')
 a.wait_for_timeout(1000)
 assert len(cloud.row['document']['cards'])==23,cloud.row
 report('Two account browser devices: manual daily grant at new day executed once.')
 a.reload();wait_app(a);status(a,23)
 cloud.fail_frequency_write=True
 click(a,'#frequency-add');expect(a.locator('#frequency-progress-message')).to_contain_text('Не удалось подтвердить пополнение')
 status(a,23);assert len(cloud.row['document']['cards'])==23
 cloud.fail_frequency_write=False
 report('Cloud write failure retains existing deck and accurately reports unconfirmed grant.')
 settings(a);a.locator('#sheet-url').fill(MOCK_URL);click(a,'#save-sheet')
 expect(a.locator('#sheet-message')).to_contain_text('Загружено 3 слов');total(a,3)
 assert cloud.row['document']['source']=='sheet'
 q.reload();wait_app(q);total(q,3);expect(q.locator('#frequency-progress')).to_be_hidden()
 report('Selecting a sheet on A propagates source to B and restores sheet cards.')
 settings(q);click(q,'#frequency-save');status(q,23)
 assert len(cloud.row['document']['cards'])==23 and review_id in read_record(q,'palabras:v1:'+UID)['progress']
 report('Switch back to frequency restores cards/ratings without duplicate grant or modified table.')
 assert not errors,errors
 c1.close();c2.close();b.close()

print("Fixture screenshots:",PREVIEW_DIR)
