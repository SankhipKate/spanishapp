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
