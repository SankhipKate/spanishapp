import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveId,validateSheet,migrate,active} from './stable.mjs';
import {readFileSync,readdirSync} from 'node:fs';
import {parseCSV,toWords,learnedWordCount,createSession} from './engine.mjs';
import {missingCloudEvents} from './sync-outbox.mjs';
import manifest from './stable-map.mjs';

test('stable keys are unique and partial imports fail closed',()=>{
 assert.equal(manifest.length,1429);
 assert.equal(new Set(manifest.map(r=>r[0])).size,1429);
 assert.equal(manifest.flat().length-1429,1542);
 const partial=[{id:'id:'+manifest[0][0]}];
 assert.ok(active(partial));
 assert.throws(()=>validateSheet(partial));
 assert.throws(()=>validateSheet([],partial));
 assert.equal(validateSheet([{id:'text:other|other'}]),false);
});
test('unknown records remain available',()=>{
 const data={progress:{other:{updated:3,due:4}},flags:{},wordAdditions:{},history:[{id:'other',at:3}]};
 assert.deepEqual(migrate(data),data);
});
const dir=process.env.SPANISHAPP_CHECK;
if(dir)test('phone snapshot: every schedule, history event and flag survives repeated imports',async()=>{
 const read=name=>readFileSync(dir+'/'+name,'utf8');
 const files=readdirSync(dir);
 const data=JSON.parse(read(files.find(x=>x.endsWith('.json'))));
 const rows=parseCSV(read(files.find(x=>x.endsWith('.csv'))));
 const raw=toWords(rows);
 const codes=read('SpanishApp-ID.txt').trim().split(/\r?\n/);
 const words=toWords(rows.map((row,i)=>[...row,codes[i]]));
 assert.ok(validateSheet(words,raw));
 assert.equal(words.length,1429);
 const switched=structuredClone(words);
 [switched[0].id,switched[1].id]=[switched[1].id,switched[0].id];
 assert.throws(()=>validateSheet(switched,raw));
 assert.ok(validateSheet(words.map(w=>({...w,ru:'edited'})),words));
 const result=migrate(data);
 assert.deepEqual(migrate(result),result);
 const {progress,history,flags}=result;
 assert.equal(Object.keys(progress).length,1408);
 assert.equal(learnedWordCount(words,progress,flags),1408);
 assert.equal(history.length,10985);
 const ids=new Set(words.map(w=>w.id));
 const expected=new Map();
 for(const [key,p] of Object.entries(data.progress)){
  const id=resolveId(key);
  assert.ok(ids.has(id));
  const es=key.split('|').at(-1);
  const exceptions={'nerviosa':'nervioso','emocionada':'emocionado','suenar':'sonar',
   'qué pena':'qué pena, qué lástima','bañera, bañadera (арг)':'bañera, bañadera'};
  assert.equal(words.find(w=>w.id===id).es.toLowerCase(),exceptions[es]||es);
  if(!expected.has(id)||p.updated>expected.get(id).updated)expected.set(id,p);
 }
 for(const [id,p] of expected)assert.deepEqual(progress[id],p);
 for(const [key,f] of Object.entries(data.flags)){
  for(const tag of ['mastered','fix','repeat'])if(f[tag]){
   const v=flags[resolveId(key)][tag];
   assert.ok(v.at>=f[tag].at);
   if(v.at===f[tag].at)assert.equal(v.enabled,f[tag].enabled);
  }
 }
 const fresh=words.filter(w=>!progress[w.id]).map(w=>w.id);
 assert.equal(fresh.length,21);
 assert.deepEqual(new Set(createSession(words,progress,0,false,Math.random,{mode:'normal'}).queue),new Set(fresh));
 const source=readFileSync(new URL('./app.js',import.meta.url),'utf8');
 const uuid=Function('return '+source.slice(source.indexOf('function eventUUID('),source.indexOf('async function migrateLocalWordState(')))();
 assert.deepEqual(history.map(uuid),data.history.map(uuid));
 assert.ok(history.every(e=>ids.has(e.id)&&progress[e.id]));
 const rowsByTable={
  word_progress:Object.entries(data.progress).reverse().map(([word_id,state])=>({word_id,state})),
  review_history:data.history.map(e=>({word_id:e.id,event_id:uuid(e),answered_at:new Date(e.at).toISOString(),rating:e.rating,extra:e.extra})),
  word_flags:Object.entries(data.flags).flatMap(([word_id,f])=>['mastered','repeat','fix'].filter(t=>f[t]).map(flag=>({word_id,flag,enabled:f[flag].enabled,updated_at:new Date(f[flag].at).toISOString()}))),
  vocabulary_additions:Object.entries(data.wordAdditions).flatMap(([added_on,a])=>a.map(word_id=>({word_id,added_on})))
 };
 const state={...structuredClone(result),words,user:{id:'test'}};
 const calls=[];
 const noop=()=>{};
 const deps={usesLegacyMap:()=>true,state,active,resolveId,eventUUID:uuid,missingCloudEvents,api:noop,syncVocabularyAdditions:noop,
  readAllRows:async(_,url)=>rowsByTable[url.split('/')[3].split('?')[0]],
  saveVerifiedCloud:noop,saveLocal:noop,renderStudy:noop,renderHistory:noop,updateFlagCounts:noop,
  pushFlag:()=>calls.push('flag'),syncEntries:(p,h)=>calls.push(Object.keys(p).length,h.length),
  markCloudRepairNeeded:noop,$:()=>({textContent:''}),
  ...(await import('./word-flags.mjs')),...(await import('./vocabulary-growth.mjs'))};
 const load=Function(...Object.keys(deps),'let cloudLoading=false,needsCloudRepair=false,cloudRetryTimer=null;const validReview=r=>Number.isFinite(r?.updated);'+source.slice(source.indexOf('function vocabularyAdditionsFromRows'),source.indexOf('async function pushFlag('))+';return loadCloud;')( ...Object.values(deps));
 for(let i=0;i<2;i++)await load({throwOnError:true});
 assert.deepEqual(calls,[0,0,0,0]);
 assert.deepEqual(state.progress,progress);
 assert.equal(state.history.length,10985);
 assert.equal(state.wordAdditionSyncError,false);
 const [id,p]=Object.entries(progress)[0];
 const freshReview={...p,updated:p.updated+10000,due:p.due+10000};
 rowsByTable.word_progress.unshift({word_id:id,state:freshReview});
 await load({throwOnError:true});
 assert.deepEqual(state.progress[id],freshReview);
 assert.equal(state.history.length,10985);
 assert.deepEqual(calls,[0,0,0,0,0,0]);
});
