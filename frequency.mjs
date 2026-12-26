// Frequency dictionaries are static, ranked catalogs. Users own only enrolled cards.
// A stable lemma ID is shared between catalogs; it never contains rank or translation.
import {fingerprint} from './stable.mjs?v=3';
export const FREQUENCY_CATALOGS=Object.freeze([
  {id:'everyday-es',title:'Разговорный — общий испанский',version:3,url:'./frequency-catalogs/everyday-es.json?v=3'}
]);
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const ID=/^freq:es:[^|\s][^|]*$/u;
const clean=value=>String(value??'').normalize('NFC').trim().replace(/\s+/g,' ');
const lemma=value=>clean(value).toLocaleLowerCase('es').replace(/^(el|la|los|las|un|una|unos|unas)\s+/u,'');
const gloss=value=>clean(value).toLocaleLowerCase('ru');
const accentFold=value=>value.normalize('NFD').replace(/\u0301/g,'').normalize('NFC');
const validDate=value=>typeof value==='string'&&DAY.test(value);
const checkId=value=>typeof value==='string'&&ID.test(value);
const hasExamples=w=>typeof w?.exampleEs==='string'&&!!w.exampleEs.trim()&&typeof w?.exampleRu==='string'&&!!w.exampleRu.trim();
const validExamples=w=>((w?.exampleEs===undefined&&w?.exampleRu===undefined)||hasExamples(w));
const exampleFields=w=>hasExamples(w)?{exampleEs:w.exampleEs,exampleRu:w.exampleRu}:{};

export const catalogInfo=id=>FREQUENCY_CATALOGS.find(item=>item.id===id);
export function dailyAmount(value){
  const n=Number(value);
  if(!Number.isInteger(n)||n<1||n>100)throw Error('Выбери от 1 до 100 новых слов в день.');
  return n;
}
export function duplicateKeys(word){
  const l=lemma(word?.es);
  if(!l)return [];
  // Exact lemma always counts as already present. Acute-only spelling variants
  // count as duplicates only when the translation also matches. Never fold ñ.
  return ['es:'+l,'sense:'+accentFold(l)+'|'+gloss(word?.ru)];
}
const exclusions=words=>words.flatMap(duplicateKeys).map(fingerprint);
export function validateCatalog(data,id){
  if(!catalogInfo(id)||data?.id!==id||typeof data.title!=='string'||
     typeof data.description!=='string'||!data.description.trim()||
     !Number.isInteger(data.version)||data.version<1||!Array.isArray(data.words)||!data.words.length)throw Error('Частотный словарь недоступен или пуст.');
  const ids=new Set(),keys=new Set();let lastRank=0;
  for(const w of data.words){
    if(!checkId(w?.id)||!clean(w.es)||!clean(w.ru)||!validExamples(w)||!Number.isInteger(w.rank)||w.rank<=lastRank||
       ids.has(w.id)||duplicateKeys(w).some(key=>keys.has(key)))throw Error('Частотный словарь содержит ошибку в рангах или карточках.');
    ids.add(w.id);for(const key of duplicateKeys(w))keys.add(key);lastRank=w.rank;
  }
  return data;
}
export function newFrequencyProfile(){
  return {schema:1,source:'sheet',catalogId:FREQUENCY_CATALOGS[0].id,mode:'auto',dailyCount:10,
    regularDay:'',cards:[],excluded:[],catalogVersions:{}};
}
export function validateFrequencyProfile(p){
  if(p===null||p===undefined)return newFrequencyProfile();
  if(p.schema!==1||!['sheet','frequency'].includes(p.source)||!catalogInfo(p.catalogId)||
    !['auto','manual'].includes(p.mode)||!Array.isArray(p.cards)||!Array.isArray(p.excluded)||
    (p.regularDay!==''&&!validDate(p.regularDay)))throw Error('Не удалось прочитать сохранённый частотный словарь.');
  dailyAmount(p.dailyCount);
  if(p.catalogVersions!==undefined&&(!p.catalogVersions||Array.isArray(p.catalogVersions)||typeof p.catalogVersions!=='object'||Object.entries(p.catalogVersions).some(([id,v])=>!catalogInfo(id)||!Number.isInteger(v)||v<1)))throw Error('Некорректная версия каталога.');
  const ids=new Set();
  for(const w of p.cards){
    if(!checkId(w?.id)||!clean(w.es)||!clean(w.ru)||!validExamples(w)||!validDate(w.addedOn)||!catalogInfo(w.catalogId)||ids.has(w.id))
      throw Error('Некорректная карточка в частотном словаре.');
    ids.add(w.id);
  }
  if(p.excluded.some(x=>typeof x!=='string'||!(/^[a-f0-9]{32}$/.test(x))))throw Error('Некорректный список исключений.');
  return p;
}
export function configureFrequency(p,{source,catalogId,mode,dailyCount,existingWords=[]}){
  p=validateFrequencyProfile(p);
  const next={...p,source:source??p.source,catalogId:catalogId??p.catalogId,mode:mode??p.mode,
    dailyCount:dailyCount===undefined?p.dailyCount:dailyAmount(dailyCount)};
  // Never delete cards or reset intervals when switching source/settings.
  next.excluded=[...new Set([...p.excluded,...exclusions(existingWords)])];
  return validateFrequencyProfile(next);
}
export function candidates(profile,catalog,existingWords=[]){
  const p=validateFrequencyProfile(profile);
  const ids=new Set(p.cards.map(w=>w.id));
  const excluded=new Set(p.excluded);
  const keys=new Set([...p.cards.flatMap(duplicateKeys),...existingWords.flatMap(duplicateKeys)]);
  const result=[];
  for(const w of catalog.words){
    const ws=duplicateKeys(w);
    if(ids.has(w.id)||ws.some(k=>keys.has(k)||excluded.has(fingerprint(k))))continue;
    result.push(w);
    for(const key of ws)keys.add(key);
    ids.add(w.id);
  }
  return result;
}
export function refreshCatalogCards(profile,catalog){
  const p=validateFrequencyProfile(profile);
  // Keep a snapshot when a catalog entry disappears; update edited entries
  // without changing the card's stable ID, addition date or review history.
  const byId=new Map(catalog.words.map(w=>[w.id,w]));
  let changed=p.catalogVersions?.[catalog.id]!==catalog.version;
  const cards=p.cards.map(card=>{
    const updated=card.catalogId===catalog.id?byId.get(card.id):null;
    if(!updated||(card.es===updated.es&&card.ru===updated.ru&&card.rank===updated.rank&&card.exampleEs===updated.exampleEs&&card.exampleRu===updated.exampleRu))return card;
    const {exampleEs,exampleRu,...rest}=card;
    changed=true;return {...rest,es:updated.es,ru:updated.ru,rank:updated.rank,...exampleFields(updated)};
  });
  return changed?{...p,cards,catalogVersions:{...p.catalogVersions,[catalog.id]:catalog.version}}:p;
}
export function prepareBatch(profile,catalog,{day,kind='daily',existingWords=[]}){
  const p=refreshCatalogCards(profile,catalog);
  if(!validDate(day)||!['auto','daily','extra'].includes(kind))throw Error('Некорректная дата или режим пополнения.');
  if(p.source!=='frequency'||catalog.id!==p.catalogId)throw Error('Сначала выбери частотный словарь.');
  if(kind==='auto'&&p.mode!=='auto')return {profile:p,added:[],reason:'manual'};
  if(kind!=='extra'&&p.regularDay>=day)return {profile:p,added:[],reason:'done'};
  if(kind==='extra'&&p.regularDay<day)return {profile:p,added:[],reason:'daily-first'};
  const available=candidates(p,catalog,existingWords);
  const added=available.slice(0,p.dailyCount).map(w=>({id:w.id,es:w.es,ru:w.ru,rank:w.rank,catalogId:catalog.id,addedOn:day,...exampleFields(w)}));
  const next={...p,cards:[...p.cards,...added],
    regularDay:kind==='extra'?p.regularDay:day,
    excluded:[...new Set([...p.excluded,...exclusions(existingWords)])]};
  return {profile:next,added,reason:added.length?'added':'exhausted'};
}
export function frequencyAdditions(profile){
  const added={};
  for(const w of validateFrequencyProfile(profile).cards)(added[w.addedOn]??=[]).push(w.id);
  return added;
}
export function mergeFrequencyBackup(current,incoming,{activate=false}={}){
  const a=validateFrequencyProfile(current),b=validateFrequencyProfile(incoming);
  const cards=new Map(a.cards.map(w=>[w.id,w])),catalogVersions={...a.catalogVersions};
  for(const w of b.cards)if(!cards.has(w.id)){cards.set(w.id,w);delete catalogVersions[w.catalogId];}
  return validateFrequencyProfile({...a,...(activate?{source:b.source,catalogId:b.catalogId,mode:b.mode,dailyCount:b.dailyCount}:{}),
    cards:[...cards.values()],catalogVersions,excluded:[...new Set([...a.excluded,...b.excluded])],
    regularDay:a.regularDay>b.regularDay?a.regularDay:b.regularDay});
}
const pathFor=uid=>'/rest/v1/frequency_profiles?user_id=eq.'+encodeURIComponent(uid);
export async function readFrequencyProfile(api,uid){
  const rows=await api(pathFor(uid)+'&select=revision,document');
  if(!Array.isArray(rows)||rows.length>1)throw Error('Некорректный ответ настроек частотного словаря.');
  if(!rows.length)return null;
  const {revision,document}=rows[0];
  if(!Number.isInteger(revision)||revision<1)throw Error('Некорректная версия частотного словаря.');
  return {revision,profile:validateFrequencyProfile(document)};
}
// Optimistic compare-and-swap. In particular, regular daily batches are
// re-evaluated against the latest membership on each conflict.
export async function mutateFrequencyProfile(api,uid,transform,{attempts=5}={}){
  for(let i=0;i<attempts;i++){
    const row=await readFrequencyProfile(api,uid);
    const current=row?.profile||newFrequencyProfile();
    const result=transform(current);
    const document=validateFrequencyProfile(result.profile);
    if(row&&JSON.stringify(document)===JSON.stringify(current))return result;
    let rows;
    if(row){
      rows=await api(pathFor(uid)+'&revision=eq.'+row.revision,{method:'PATCH',
        headers:{Prefer:'return=representation'},
        body:JSON.stringify({revision:row.revision+1,document})});
    }else{
      rows=await api('/rest/v1/frequency_profiles?on_conflict=user_id',{method:'POST',
        headers:{Prefer:'resolution=ignore-duplicates,return=representation'},
        body:JSON.stringify({user_id:uid,revision:1,document})});
    }
    if(Array.isArray(rows)&&rows.length===1)return result;
    if(!Array.isArray(rows)||rows.length>1)throw Error('Не удалось подтвердить сохранение частотного словаря.');
  }
  throw Error('Словарь обновляется на другом устройстве. Повтори попытку.');
}
