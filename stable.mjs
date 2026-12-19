// The manifest contains fingerprints only. No review data or account identifiers.
import manifest from './stable-map.mjs';
export function fingerprint(text){
 let a=2166136261,b=5381,c=0x9e3779b9,d=0x85ebca6b;
 for(let i=0;i<text.length;i++){
  const x=text.charCodeAt(i);
  a=Math.imul(a^x,16777619); b=Math.imul(b,33)^x;
  c=Math.imul(c^x,0x85ebca6b); d=Math.imul(d+x,0xc2b2ae35);
 }
 return [a,b,c,d].map(n=>(n>>>0).toString(16).padStart(8,'0')).join('');
}
const aliases=new Map(), originals=new Map();
for(const [code,first,...others] of manifest){
 const target='id:'+code;
 originals.set(target,first);
 for(const hash of [first,...others]){
  if(aliases.has(hash))throw Error('Конфликт ID словаря');
  aliases.set(hash,target);
 }
}
const cache=new Map();
export function resolveId(id){
 if(!id?.startsWith('text:'))return id;
 if(!cache.has(id))cache.set(id,aliases.get(fingerprint(id))||id);
 return cache.get(id);
}
const permanent=id=>/^id:sp[a-f0-9]{16}([a-f0-9]{16})?$/.test(id);
export const active=words=>words?.some(w=>permanent(w.id));
export function removedCards(words,previous){
 const ids=new Set(words.map(w=>w.id));
 return previous.filter(w=>permanent(w.id)&&!ids.has(w.id));
}
export function validateSheet(words,previous=[],legacy=true){
 if(!active(words)&&!active(previous)){
  if(legacy&&previous.some(w=>originals.has(resolveId(w.id)))&&words.some(w=>w.id.startsWith('id:sp')))
   throw Error('Проверь столбец ID. Сохранён прежний словарь.');
  return false;
 }
 const ids=new Set(words.map(w=>w.id));
 const bootstrap=legacy&&!active(previous)&&previous.length>0;
 if(!words.length||ids.size!==words.length||words.some(w=>!permanent(w.id))||
    (bootstrap&&[...originals.keys()].some(id=>!ids.has(id))))
  throw Error('Неполный набор постоянных ID. Сохранён прежний словарь.');
 const initial=bootstrap;
 const wasActive=active(previous);
 const existing=new Map(previous.map(w=>[w.id,w]));
 const owners=new Map(previous.map(w=>[JSON.stringify([w.es,w.ru]),w.id]));
 for(const w of words){
  const owner=owners.get(JSON.stringify([w.es,w.ru]));
  if(wasActive&&owner&&owner!==w.id&&!existing.has(w.id))
   throw Error('Изменён ID существующего слова '+w.es+'. Проверь столбец C.');
  if(wasActive&&owner&&owner!==w.id&&existing.get(w.id)?.es!==w.es)
   throw Error('Проверь сортировку всех трёх столбцов для '+w.es);
  const key='text:'+w.ru.trim().toLowerCase()+'|'+w.es.trim().toLowerCase();
  const target=legacy?resolveId(key):key;
  if((initial&&originals.has(w.id)&&originals.get(w.id)!==fingerprint(key))||
     (target!==key&&target!==w.id))
   throw Error('ID не соответствует слову '+w.es+'. Сохранён прежний словарь.');
 }
 if(initial)for(const w of previous){
  if(!ids.has(resolveId(w.id)))throw Error('Требуется сверка карточки '+w.es);
 }
 return true;
}
export function migrate(data){
 const progress={},flags={},wordAdditions={};
 for(const [raw,p] of Object.entries(data.progress||{})){
  const id=resolveId(raw),old=progress[id];
  if(id!==raw&&(!Number.isFinite(p?.updated)||!Number.isFinite(p?.due)))
   throw Error('Отсутствует срок повторения '+id);
  if(old&&p.updated===old.updated&&p.due!==old.due)throw Error('Конфликт сроков '+id);
  if(!old||p.updated>old.updated)progress[id]=p;
 }
 for(const [raw,f] of Object.entries(data.flags||{})){
  const id=resolveId(raw),out=flags[id]??={};
  for(const tag of ['mastered','repeat','fix']){
   if(f[tag]&&(!out[tag]||f[tag].at>out[tag].at))out[tag]=f[tag];
  }
  if(f.snapshot)out.snapshot={...f.snapshot,id};
 }
 const seen=new Set();
 for(const day of Object.keys(data.wordAdditions||{}).sort()){
  for(const raw of data.wordAdditions[day]){
   const id=resolveId(raw);
   if(!seen.has(id))(wordAdditions[day]??=[]).push(id);
   seen.add(id);
  }
 }
 const history=(data.history||[]).map(e=>{
  const id=resolveId(e.id);
  return id===e.id?e:{...e,id,originalId:e.originalId||e.id};
 });
 return {progress,flags,wordAdditions,history};
}
