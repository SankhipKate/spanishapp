// One-time bridge from the temporary placeholder IDs to current vocabulary cards.
// Only the “Знаю окончательно” flag is bridged; review progress and history stay untouched.
export const legacyServiceWords=Object.freeze([
  'a','acá','ahí','allá','allí','aquel','como','con','de','él','en','ese','este',
  'la','las','le','les','lo','los','me','mí','no','nos','nosotros','o','pero','por',
  'que','se','si','sí','te','uno','usted','vos','yo'
]);

const normEs=value=>String(value||'').trim().toLocaleLowerCase('es');

export function legacyWordTargetId(id,words){
  const prefix='text:убрать|';
  if(typeof id!=='string'||!id.startsWith(prefix))return null;
  const es=normEs(id.slice(prefix.length));
  if(!legacyServiceWords.includes(es))return null;
  const matches=(words||[]).filter(word=>normEs(word.es)===es);
  return matches.length===1?matches[0].id:null;
}

export function remapLegacyMasteredFlags(flags={},words=[]){
  const nextFlags=structuredClone(flags||{});
  let changed=false;
  for(const oldId of Object.keys(nextFlags)){
    const target=legacyWordTargetId(oldId,words);
    const mastered=nextFlags[oldId]?.mastered;
    if(!target||!mastered)continue;
    const current=nextFlags[target]||{};
    if(!current.mastered||Number(mastered.at||0)>Number(current.mastered.at||0)){
      const word=words.find(candidate=>candidate.id===target);
      current.mastered={...mastered};
      current.snapshot=word?{id:target,ru:word.ru,es:word.es,sheetRow:word.sheetRow}:(current.snapshot||nextFlags[oldId].snapshot);
      nextFlags[target]=current;
    }
    delete nextFlags[oldId].mastered;
    if(Object.keys(nextFlags[oldId]).every(key=>key==='snapshot'))delete nextFlags[oldId];
    changed=true;
  }
  return {flags:nextFlags,changed};
}
