import {retainWordIds} from './engine.mjs?v=374';
import {active,validateSheet} from './stable.mjs?v=3';

// Automatic checks only append cards. Full edits and removals use manual refresh.
export function planSheetAdditions(incoming,previous,legacy=false){
  if(!incoming.length)throw Error('Таблица не содержит слов.');
  if(active(incoming)&&!active(previous))
    throw Error('Для перехода на постоянные ID требуется ручное обновление.');
  validateSheet(incoming,previous,legacy);
  const seen=new Set(previous.map(word=>word.id));
  return retainWordIds(incoming,previous).filter(word=>{
    if(!word.id||seen.has(word.id))return false;
    seen.add(word.id);
    return true;
  });
}

// Background reads may refresh example metadata on an existing card only if
// both its stable identity and both word strings still match. Translation
// edits, removals and ordering remain a manual refresh, as before.
export function refreshSheetExamples(incoming,previous){
  const byId=new Map(retainWordIds(incoming,previous).map(word=>[word.id,word]));
  let changed=false;
  const words=previous.map(word=>{
    const updated=byId.get(word.id);
    if(!updated||updated.ru!==word.ru||updated.es!==word.es)return word;
    const es=String(updated.exampleEs??'').trim(),ru=String(updated.exampleRu??'').trim();
    const {exampleEs,exampleRu,...rest}=word;
    if(es&&ru){
      if(es===exampleEs&&ru===exampleRu)return word;
      changed=true;
      return {...rest,exampleEs:es,exampleRu:ru};
    }
    if(exampleEs===undefined&&exampleRu===undefined)return word;
    changed=true;
    return rest;
  });
  return {words:changed?words:previous,changed};
}
