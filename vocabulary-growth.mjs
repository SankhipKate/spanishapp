const DATE_KEY=/^\d{4}-\d{2}-\d{2}$/;

// Count older text IDs by their Spanish entry. Previous releases included the
// Russian prompt in the ID, so editing a translation could look like an addition.
export function uniqueVocabularyAdditionCount(ids){
 const seen=new Set();
 for(const id of Array.isArray(ids)?ids:[]){
  if(typeof id!=='string'||!id)continue;
  const separator=id.lastIndexOf('|');
  const key=id.startsWith('text:')&&separator>=5
    ? `text:${id.slice(separator+1).trim().toLocaleLowerCase('es')}`
    : id;
  seen.add(key);
 }
 return seen.size;
}

export function mergeWordAdditionMaps(...maps){
 const merged={},seenIds=new Set();
 for(const map of maps){
  if(!map||typeof map!=='object'||Array.isArray(map))continue;
  for(const [day,ids] of Object.entries(map)){
   if(!DATE_KEY.test(day)||!Array.isArray(ids))continue;
   const current=merged[day]||[];
   for(const id of ids)if(typeof id==='string'&&id&&!seenIds.has(id)){current.push(id);seenIds.add(id);}
   if(current.length)merged[day]=current;
  }
 }
 return merged;
}

export function newlySeenWordIds(previousWords,nextWords,additionMap={}){
 const previous=new Set((previousWords||[]).map(word=>word?.id).filter(Boolean));
 const alreadyRecorded=new Set(Object.values(mergeWordAdditionMaps(additionMap)).flat());
 const result=[],seen=new Set(previous);
 for(const word of nextWords||[]){
  const id=word?.id;
  if(typeof id!=='string'||!id||seen.has(id)||alreadyRecorded.has(id))continue;
  seen.add(id);result.push(id);
 }
 return result;
}

export function percentageOf(part,total){
 return Number.isFinite(part)&&Number.isFinite(total)&&total>0?Math.round(part/total*100):null;
}
