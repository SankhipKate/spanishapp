import test from 'node:test';
import assert from 'node:assert/strict';
import {newFrequencyProfile,configureFrequency,prepareBatch,refreshCatalogCards,validateCatalog,validateFrequencyProfile,duplicateKeys,candidates,frequencyAdditions,mergeFrequencyBackup,readFrequencyProfile,mutateFrequencyProfile,dailyAmount} from './frequency.mjs';
const words=Array.from({length:42},(_,i)=>({id:'freq:es:w'+(i+1),es:'w'+(i+1),ru:'перевод '+(i+1),rank:i+1}));
const catalog={id:'everyday-es',title:'Частотный',description:'Тестовый набор',version:2,words};
const active=(overrides={})=>configureFrequency(newFrequencyProfile(),{source:'frequency',...overrides});
const day='2026-12-25',tomorrow='2026-12-26',day3='2026-12-27';
const batch=(p,d=day,kind='daily')=>prepareBatch(p,catalog,{day:d,kind});
test('rank-order daily enrollment; one regular batch per day after restart',()=>{
 const first=batch(active());
 assert.deepEqual(first.added.map(w=>w.rank),[1,2,3,4,5,6,7,8,9,10]);
 const loaded=validateFrequencyProfile(JSON.parse(JSON.stringify(first.profile)));
 assert.equal(batch(loaded).added.length,0);
 const second=batch(loaded,tomorrow);
 assert.equal(second.added[0].rank,11);
 assert.equal(second.profile.cards.length,20);
});
test('manual does not automatically add; regular and extra batches are separate',()=>{
 let p=active({mode:'manual',dailyCount:3});
 assert.equal(batch(p,day,'auto').reason,'manual');
 assert.equal(batch(p,day,'extra').reason,'daily-first');
 let first=batch(p);assert.equal(first.added.length,3);
 let second=batch(first.profile,day,'extra');assert.deepEqual(second.added.map(w=>w.rank),[4,5,6]);
 let third=batch(second.profile,day,'extra');assert.deepEqual(third.added.map(w=>w.rank),[7,8,9]);
 assert.equal(batch(third.profile).reason,'done');
 assert.equal(batch(third.profile,tomorrow,'auto').reason,'manual');
 assert.deepEqual(batch(third.profile,tomorrow).added.map(w=>w.rank),[10,11,12]);
});
test('settings change does not give a second regular batch; skipped days do not accumulate',()=>{
 let p=batch(active()).profile;
 p=configureFrequency(p,{dailyCount:'4'});
 assert.equal(batch(p).added.length,0);
 assert.equal(batch(p,day3).added.length,4);
 assert.equal(batch(p,day3).profile.cards.length,14);
 assert.throws(()=>dailyAmount(0));assert.throws(()=>dailyAmount(1.5));assert.throws(()=>dailyAmount(101));
});
test('excludes existing Google Sheet cards even if casing/articled Spanish differs',()=>{
 let p=active({dailyCount:3,existingWords:[{es:'la W1',ru:'отдельный перевод'},{es:' W3 ',ru:'три'}]});
 const result=batch(p);
 assert.deepEqual(result.added.map(w=>w.rank),[2,4,5]);
 assert.equal(result.profile.excluded.length,4);
 assert.ok(result.profile.excluded.every(x=>/^[a-f0-9]{32}$/.test(x)));
 assert.ok(!JSON.stringify(result.profile.excluded).includes('отдельный перевод'));
});
test('dedup preserves accents with distinct translations and n vs ñ',()=>{
 function overlap(a,b){return duplicateKeys(a).some(k=>duplicateKeys(b).includes(k));}
 assert.equal(overlap({es:'cómo',ru:'как'},{es:'como',ru:'как'}),true);
 assert.equal(overlap({es:'sí',ru:'да'},{es:'si',ru:'если'}),false);
 assert.equal(overlap({es:'año',ru:'год'},{es:'ano',ru:'год'}),false);
 assert.equal(overlap({es:'la casa',ru:'дом'},{es:'casa',ru:'дом'}),true);
});
test('depleted pool caps batch and never repeats mastered/enrolled words',()=>{
 let result=batch(active({dailyCount:40})),p=result.profile;
 result=batch(p,day,'extra');assert.equal(result.added.length,2);
 p=result.profile;result=batch(p,day,'extra');assert.equal(result.reason,'exhausted');
 assert.equal(result.added.length,0);assert.equal(result.profile.cards.length,42);
 assert.equal(candidates(result.profile,catalog).length,0);
});
test('personal cards and IDs persist switching sheet and frequency',()=>{
 let p=batch(active()).profile;let ids=p.cards.map(w=>w.id);
 p=configureFrequency(p,{source:'sheet'});assert.throws(()=>batch(p,tomorrow));
 p=configureFrequency(p,{source:'frequency'});assert.deepEqual(p.cards.map(w=>w.id),ids);
 assert.equal(batch(p).added.length,0);
 assert.equal(batch(p,tomorrow).added.length,10);
 assert.equal(frequencyAdditions(p)[day].length,10);
});
test('backup merges membership and prevents replay of old regular day',()=>{
 const a=batch(active()).profile,b=batch(a,tomorrow).profile;
 const merged=mergeFrequencyBackup(a,b);
 assert.equal(merged.cards.length,20);assert.equal(merged.regularDay,tomorrow);
 assert.equal(batch(merged,tomorrow).added.length,0);
 assert.equal(mergeFrequencyBackup(newFrequencyProfile(),b,{activate:true}).source,'frequency');
});
test('catalog validation rejects invalid metadata, duplicated IDs/lemmas/ranks and empty pool',()=>{
 assert.equal(validateCatalog(catalog,'everyday-es'),catalog);
 for(const rows of [[],[words[0],words[0]],[words[0],{...words[1],es:words[0].es}],[words[1],words[0]],[{...words[0],ru:''}]]){
  assert.throws(()=>validateCatalog({...catalog,words:rows},'everyday-es'));
 }
 assert.throws(()=>validateFrequencyProfile({...active(),dailyCount:200}));
});
function fakeApi(initial=null){
 let row=initial?{revision:1,document:structuredClone(initial)}:null;
 let readCount=0,patchCount=0,insertCount=0;
 const clone=x=>structuredClone(x);
 async function api(path,options={}){
  if(!options.method){readCount++;return row?[clone(row)]:[];}
  const body=JSON.parse(options.body);
  if(options.method==='PATCH'){
   patchCount++;
   const expected=Number(path.match(/revision=eq\.(\d+)/)[1]);
   if(!row||row.revision!==expected)return [];
   row={revision:body.revision,document:body.document};return [clone(row)];
  }
  if(options.method==='POST'){
   insertCount++;
   if(row)return [];
   row={revision:body.revision,document:body.document};return [clone(row)];
  }
  throw Error('unexpected request');
 }
 return {api,get row(){return row},get counts(){return {readCount,patchCount,insertCount}}};
}
test('account CAS prevents concurrent regular batches on two devices',async()=>{
 const mock=fakeApi(active());
 const [a,b]=await Promise.all([mutateFrequencyProfile(mock.api,'uid',p=>batch(p)),mutateFrequencyProfile(mock.api,'uid',p=>batch(p))]);
 assert.equal(a.added.length+b.added.length,10);
 assert.equal(mock.row.document.cards.length,10);
 assert.equal(mock.row.revision,2);assert.ok(mock.counts.patchCount>=2);
});
test('account CAS prevents concurrent initial inserts from creating duplicate deck',async()=>{
 const mock=fakeApi();
 const transform=p=>batch(configureFrequency(p,{source:'frequency'}));
 const [a,b]=await Promise.all([mutateFrequencyProfile(mock.api,'uid',transform),mutateFrequencyProfile(mock.api,'uid',transform)]);
 assert.equal(a.added.length+b.added.length,10);
 assert.equal(mock.row.document.cards.length,10);
 assert.ok(mock.counts.insertCount>=2);
});
test('two deliberate extra batches are distinct on concurrent devices',async()=>{
 const mock=fakeApi(batch(active()).profile);
 const transform=p=>batch(p,day,'extra');
 const [a,b]=await Promise.all([mutateFrequencyProfile(mock.api,'uid',transform),mutateFrequencyProfile(mock.api,'uid',transform)]);
 assert.equal(a.added.length+b.added.length,20);
 assert.equal(new Set(mock.row.document.cards.map(w=>w.id)).size,30);
 assert.equal(mock.row.document.cards.length,30);
});
test('failure leaves cloud state unchanged (no fabricated successful batch)',async()=>{
 const original=active(),mock=fakeApi(original);
 const api=(path,options={})=>options.method?Promise.reject(Error('offline')):mock.api(path,options);
 await assert.rejects(mutateFrequencyProfile(api,'uid',p=>batch(p)),/offline/);
 assert.deepEqual((await readFrequencyProfile(mock.api,'uid')).profile,original);
 await assert.rejects(mutateFrequencyProfile(async(path,options={})=>options.method?[]:mock.api(path,options),'uid',p=>batch(p),{attempts:2}),/другом устройстве/);
});

test('catalog corrections preserve stable card ID, addition date and missing snapshots',()=>{
 const p=batch(active()).profile;
 const modified={...catalog,words:[{...words[0],ru:'уточнённый перевод'},...words.slice(2)]};
 const updated=refreshCatalogCards(p,modified);
 assert.equal(updated.cards[0].ru,'уточнённый перевод');
 assert.equal(updated.cards[0].id,p.cards[0].id);
 assert.equal(updated.cards[0].addedOn,day);
 assert.deepEqual(updated.cards[1],p.cards[1]); // absent entry retained
 assert.equal(updated.cards.length,p.cards.length);
 assert.equal(batch(p).added.length,0);
});

test('shipped catalog has 5000 example-complete distinct ranks and enqueues genuine first 10',async()=>{
 const {readFile}=await import('node:fs/promises');
 const data=JSON.parse(await readFile(new URL('./frequency-catalogs/everyday-es.json',import.meta.url),'utf8'));
 validateCatalog(data,'everyday-es');
 assert.equal(data.words.length,5000);
 assert.equal(data.version,3);
 assert(data.words.every(w=>w.exampleEs?.trim()&&w.exampleRu?.trim()));
 const result=prepareBatch(active(),data,{day,kind:'auto'});
 assert.deepEqual(result.added.map(w=>w.id),data.words.slice(0,10).map(w=>w.id));
 assert.equal(new Set(result.profile.cards.map(w=>w.id)).size,10);
});

test('paired examples are optional, validated and retained on enrollment',()=>{
 const sample={...catalog,words:[{...words[0],exampleEs:'La casa es grande.',exampleRu:'Дом большой.'},...words.slice(1)]};
 validateCatalog(sample,'everyday-es');
 const result=prepareBatch(active(),sample,{day,kind:'auto'});
 assert.equal(result.added[0].exampleEs,'La casa es grande.');
 assert.equal(result.added[0].exampleRu,'Дом большой.');
 assert.equal(result.added[1].exampleEs,undefined);
 assert.equal(validateFrequencyProfile(result.profile).cards[0].exampleRu,'Дом большой.');
 assert.throws(()=>validateCatalog({...sample,words:[{...words[0],exampleEs:'Solo.'},...words.slice(1)]},'everyday-es'));
});
test('old catalog revision receives examples without repeating the regular batch',()=>{
 const v1={...catalog,version:1};
 const p=prepareBatch(active(),v1,{day,kind:'auto'}).profile;
 const old={...p};delete old.catalogVersions;
 const sample={...catalog,words:[{...words[0],exampleEs:'La casa es grande.',exampleRu:'Дом большой.'},...words.slice(1)]};
 const result=prepareBatch(old,sample,{day,kind:'auto'});
 assert.equal(result.added.length,0);
 assert.equal(result.profile.regularDay,day);
 assert.equal(result.profile.cards.length,10);
 assert.equal(result.profile.cards[0].id,p.cards[0].id);
 assert.equal(result.profile.cards[0].exampleEs,'La casa es grande.');
 assert.equal(result.profile.catalogVersions['everyday-es'],2);
 const withoutExamples=refreshCatalogCards(result.profile,{...catalog,version:3});
 assert.equal(withoutExamples.cards[0].exampleEs,undefined);
 assert.equal(withoutExamples.cards[0].id,p.cards[0].id);
});
