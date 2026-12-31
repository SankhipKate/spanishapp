// Pure vocabulary + scheduling engine. Timestamps are in milliseconds.
const DAY = 86400000;
export function parseCSV(text, {keepEmptyRows=false}={}) {
  const rows=[];let row=[],cell='',quoted=false;
  text=String(text).replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"') {if(quoted&&text[i+1]==='"'){cell+='"';i++;} else quoted=!quoted;}
    else if(c===','&&!quoted){row.push(cell.trim());cell='';}
    else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell.trim());if(keepEmptyRows||row.some(Boolean))rows.push(row);row=[];cell='';}
    else cell+=c;
  }
  row.push(cell.trim());if(row.some(Boolean))rows.push(row);
  return rows;
}
export function normalizeHeader(s){return String(s||'').trim().toLowerCase().replace(/[\s_\-]+/g,'');}
export function toWords(rows, {includeSheetCell=false}={}){
  const firstRow=includeSheetCell
    ? rows.findIndex(row=>row.some(cell=>String(cell??'').trim()))
    : 0;
  if(firstRow<0||!rows.length)return [];
  const header=rows[firstRow].map(normalizeHeader);
  const find=(names)=>header.findIndex(x=>names.includes(x));
  let r=find(['русский','рус','russian','ru','вопрос','question','перевод']);
  let e=find(['испанский','исп','spanish','es','ответ','answer','дубликаты']);
  // Headerless Google Sheet: A = Spanish, B = Russian.
  const hasHeader=r>=0&&e>=0&&r!==e;
  if(!hasHeader&&header.length>=2){e=0;r=1;}
  // A legacy sheet may use unrecognised column titles; avoid treating them as vocabulary.
  const unknownHeading=!hasHeader&&['palabra','word','vocabulary','meaning','translation','значение'].some(x=>header.includes(x));
  const id=find(['id','ид','идентификатор']);
  // Optional paired examples are named columns, never inferred from positions.
  // Existing IDs and the Spanish/Russian word strings are independent of them.
  const exampleEs=hasHeader?find(['examplees','примернаиспанском','примериспанский']):-1;
  const exampleRu=hasHeader?find(['exampleru','примернарусском','примеррусский']):-1;
  if(r<0||e<0||r===e)throw new Error('Нужны два столбца: испанское слово и русский перевод.');
  let column='';
  if(includeSheetCell){
    for(let n=e+1;n>0;n=Math.floor((n-1)/26)){
      column=String.fromCharCode(65+(n-1)%26)+column;
    }
  }
  const words=[],seen=new Set();
  const explicit=new Map();
  if(id>=0)for(let i=firstRow+1;i<rows.length;i++){
    const code=String(rows[i][id]??'').trim();
    if(!code)continue;
    if(explicit.has(code))throw Error('Одинаковый ID в строках '+explicit.get(code)+' и '+(i+1));
    explicit.set(code,i+1);
  }
  if([...explicit.keys()].some(code=>/^sp[a-f0-9]{16}([a-f0-9]{16})?$/.test(code))){
    for(let i=firstRow+1;i<rows.length;i++){
      const code=String(rows[i][id]??'').trim();
      const ru=String(rows[i][r]??'').trim(),es=String(rows[i][e]??'').split('/')[0].trim();
      if(code&&(!ru||!es))throw Error('Неполная карточка в строке '+(i+1)+'. Проверь текст или удали строку целиком.');
      if(ru&&es&&!/^sp[a-f0-9]{16}([a-f0-9]{16})?$/.test(code))
        throw Error('Проверь ID в строке '+(i+1)+'. Дождись заполнения столбца C и обнови словарь.');
    }
  }
  for(let i=firstRow+(hasHeader||unknownHeading?1:0);i<rows.length;i++){
    const ru=String(rows[i][r]||'').trim(),es=String(rows[i][e]||'').split('/')[0].trim();if(!ru||!es)continue;
    const key=(id>=0&&rows[i][id])?`id:${rows[i][id].trim()}`:`text:${ru.toLocaleLowerCase('ru')}|${es.toLocaleLowerCase('es')}`;
    if(seen.has(key))continue;seen.add(key);
    const word={id:key,ru,es,sheetRow:i+1};
    const esExample=String(rows[i][exampleEs]??'').trim();
    const ruExample=String(rows[i][exampleRu]??'').trim();
    if(exampleEs>=0&&exampleRu>=0&&esExample&&ruExample){
      word.exampleEs=esExample;word.exampleRu=ruExample;
    }
    if(includeSheetCell)word.sheetCell=column+word.sheetRow;
    words.push(word);
  }
  return words;
}
// Keep the stored word identity when only its Russian translation changes.
// Ambiguous Spanish spellings remain untouched to avoid mixing different words.
export function retainWordIds(nextWords, previousWords){
  const bySpanish=new Map(), nextCounts=new Map(), previousByRow=new Map(), nextRows=new Map();
  const key=w=>String(w.es||'').trim().toLocaleLowerCase('es');
  for(const w of previousWords||[]){
    const k=key(w);
    if(!k)continue;
    const entries=bySpanish.get(k)||[];
    entries.push(w);bySpanish.set(k,entries);
    if(Number.isInteger(w.sheetRow)){
      const rowKey=`${w.sheetRow}|${k}`;
      const rows=previousByRow.get(rowKey)||[];rows.push(w);previousByRow.set(rowKey,rows);
    }
  }
  for(const w of nextWords){
    const k=key(w);nextCounts.set(k,(nextCounts.get(k)||0)+1);
    if(Number.isInteger(w.sheetRow)){
      const rowKey=`${w.sheetRow}|${k}`;
      nextRows.set(rowKey,(nextRows.get(rowKey)||0)+1);
    }
  }
  return nextWords.map(w=>{
    if(w.id.startsWith('id:'))return w;
    const k=key(w), rowKey=Number.isInteger(w.sheetRow)?`${w.sheetRow}|${k}`:'', rowCandidates=previousByRow.get(rowKey)||[];
    if(rowCandidates.length===1&&nextRows.get(rowKey)===1&&rowCandidates[0].id&&!rowCandidates[0].id.startsWith('id:'))
      return {...w,id:rowCandidates[0].id};
    const candidates=bySpanish.get(k)||[];
    if(nextCounts.get(k)!==1||candidates.length!==1)return w;
    const old=candidates[0];
    if(!old.id||old.id.startsWith('id:'))return w;
    return {...w,id:old.id};
  });
}
export function parseSheetUrl(raw){
  const url=new URL(raw);
  if(url.hostname!=='docs.google.com')throw new Error('Нужна ссылка на Google Таблицу (docs.google.com).');
  const match=url.pathname.match(/^\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if(!match)throw new Error('Неверная ссылка на Google Таблицу.');
  const hashGid=new URLSearchParams(url.hash.replace(/^#/,''));
  const gid=url.searchParams.get('gid')||hashGid.get('gid')||'0';
  if(!/^\d+$/.test(gid))throw new Error('Неверный идентификатор листа.');
  return {id:match[1],gid};
}
const fresh=()=>({repetitions:0,interval:0,ease:2.3,due:0,lapses:0,updated:0,lastRating:null});
export function recordAssessment(previous,rating,now=Date.now()){
  if(!['again','hard','easy'].includes(rating))throw new Error('Unknown rating');
  return {...fresh(),...previous,updated:now,lastRating:rating};
}
export function searchKey(value){
  return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase();
}
export function recordRating(previous,rating,now=Date.now()){
  const p={...fresh(),...previous};
  if(!['again','hard','easy'].includes(rating))throw new Error('Unknown rating');
  let interval,ease=p.ease,repetitions=p.repetitions,lapses=p.lapses;
  if(rating==='again'){
    interval=0;ease=Math.max(1.3,ease-.2);repetitions=0;lapses++;
  } else if(rating==='hard'){
    interval=p.interval>0?Math.max(1,Math.round(p.interval*1.3)):1;
    ease=Math.max(1.3,ease-.12);repetitions++;
  }else{
    interval=p.interval>0?Math.max(p.interval+1,Math.round(p.interval*ease)):(repetitions?3:2);
    ease=Math.min(3.2,ease+.08);repetitions++;
  }
  // Missed cards remain due today; a separate in-session queue controls when they reappear.
  return {repetitions,interval,ease,due:now+interval*DAY,lapses,updated:now,lastRating:rating};
}
function shuffle(items,random=Math.random){
  const result=[...items];
  for(let i=result.length-1;i>0;i--){
    const j=Math.min(i,Math.max(0,Math.floor(random()*(i+1))));
    [result[i],result[j]]=[result[j],result[i]];
  }
  return result;
}
// Compare scheduled reviews by the user's local calendar date, not the exact hour.
export function localDayKey(timestamp){
  const d=new Date(timestamp);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
export function isDueOnCalendarDay(due,now=Date.now()){
  return Number.isFinite(due)&&localDayKey(due)<=localDayKey(now);
}
export function scheduledReviews(words,progress,now=Date.now()){
  const today=localDayKey(now),todayWords=[],overdue=[],future=new Map();
  for(const w of words){const p=progress[w.id];if(!p||!Number.isFinite(p.due))continue;
    const date=localDayKey(p.due);
    if(date<today)overdue.push(w.id);
    else if(date===today)todayWords.push(w.id);
    else future.set(date,(future.get(date)||0)+1);
  }
  return {today:todayWords.length,overdue:overdue.length,dates:[...future].sort((a,b)=>a[0].localeCompare(b[0]))};
}
// A missed card needs five DISTINCT intervening words. All three modes
// may borrow words from the full non-excluded dictionary when necessary.
export function createSession(words,progress,now=Date.now(),practice=true,random=Math.random,options={}){
  const due=[],newWords=[],later=[];
  for(const w of words){const p=progress[w.id];if(!p)newWords.push(w.id);else if(isDueOnCalendarDay(p.due,now))due.push(w.id);else later.push(w.id);}
  const mode=options.mode||'normal';
  const queue=mode==='normal'?[]:shuffle(words.map(w=>w.id),random);
  if(mode==='normal'){
    const reviews=shuffle(due,random);
    const fresh=shuffle(newWords,random);
    for(let i=0;i<Math.max(reviews.length,fresh.length);i++){
      if(i<reviews.length)queue.push(reviews[i]);
      if(i<fresh.length)queue.push(fresh[i]);
    }
  }
  const pool=(options.poolWords||words).map(w=>w.id);
  const hardPool=(options.poolWords||words).filter(w=>progress[w.id]?.lastRating==='hard').map(w=>w.id);
  return {queue,retry:[],done:new Set(),words:words.map(w=>w.id),pool,hardPool,later,mode,practice,random,answered:0,again:0,current:null,extra:false,filler:false,shown:new Set(),sessionRatings:new Map(Object.entries(progress||{}).filter(([,p])=>p?.lastRating).map(([id,p])=>[id,p.lastRating]))};
}
export function copySession(s){
  return {...s,queue:[...s.queue],retry:s.retry.map(x=>({...x,seen:[...x.seen]})),
    done:new Set(s.done),shown:new Set(s.shown),sessionRatings:new Map(s.sessionRatings)};
}
export function nextInSession(s,autoPost=false){
  if(s.current)return s.current;
  s.extra=false;s.filler=false;
  const pending=s.retry[0];
  if(pending&&pending.seen.length>=5){
    s.current=s.retry.shift().id;
    s.extra=s.mode==='post';
    return s.current;
  }
  // Never show the missed word, or a duplicate, among its five intervening cards.
  const allowed=id=>!pending||(id!==pending.id&&!pending.seen.includes(id));
  const queued=s.queue.findIndex(allowed);
  if(queued>=0){
    s.current=s.queue.splice(queued,1)[0];
    s.extra=s.mode==='post';
    return s.current;
  }
  if(pending&&s.mode==='repeat'){
    // Special words may not have enough remaining cards to finish the five-card gap.
    // Let the app continue the pending retries in Main instead of recycling Specials.
    s.transitionToMain=true;
    return null;
  }
  if(pending&&s.mode==='normal'&&autoPost){
    s.transitionToPost=true;
    return null;
  }
  if(pending){
    const pools=s.mode==='post'?[s.hardPool,s.pool]:[s.hardPool,s.pool];
    for(const group of pools){
      const candidates=group.filter(id=>allowed(id)&&!s.retry.some(r=>r.id===id));
      if(candidates.length){
        const unseen=candidates.filter(id=>!s.shown.has(id));
        s.current=shuffle(unseen.length?unseen:candidates,s.random)[0];
        s.extra=true;s.filler=true;
        return s.current;
      }
    }
    // A dictionary of fewer than six eligible distinct words cannot fill the gap.
    s.blocked=true;return null;
  }
  if(s.mode!=='post')return null;
  const available=s.words.filter(id=>['hard','again'].includes(s.sessionRatings.get(id)));
  if(!available.length)return null;
  const unseen=available.filter(id=>!s.shown.has(id));
  s.current=shuffle(unseen.length?unseen:available,s.random)[0];
  // Postpractice is assessment-only for hard/easy: retain existing due date.
  s.extra=true;return s.current;
}
export function rateInSession(s,rating){
  if(!s.current)throw new Error('No current word');
  if(!['again','hard','easy'].includes(rating))throw new Error('Unknown rating');
  const id=s.current,extra=!!s.extra,filler=!!s.filler;
  s.current=null;s.extra=false;s.filler=false;s.answered++;s.shown.add(id);
  for(const item of s.retry){
    if(id!==item.id&&!item.seen.includes(id))item.seen.push(id);
  }
  if(rating==='again'){
    s.again++;s.done.delete(id);
    s.retry=s.retry.filter(x=>x.id!==id);
    s.retry.push({id,seen:[]});
  }else{s.done.add(id);s.retry=s.retry.filter(x=>x.id!==id);}
  // Only saved assessments affect the postpractice selection.
  if(!filler||rating==='again')s.sessionRatings.set(id,rating);
  return {id,save:!extra||rating==='again',extra,filler};
}
export function dueCounts(words,progress,now=Date.now()){
  let due=0,freshCount=0;
  for(const w of words){const p=progress[w.id];if(!p)freshCount++;else if(isDueOnCalendarDay(p.due,now))due++;}
  return {total:words.length,due,new:freshCount};
}

export function learnedWordCount(words,progress={},flags={}){
 return (words||[]).filter(word=>!!progress[word.id]||flags[word.id]?.mastered?.enabled===true).length;
}

export function continueRetriesInMain(previousSession,words,progress,now=Date.now(),random=Math.random){
 const session=createSession(words,progress,now,false,random,{mode:'normal',poolWords:words});
 return carryRetries(previousSession,session);
}

export function continueRetriesInPost(previousSession,pool,progress,now=Date.now(),random=Math.random){
 // A miss in Specials may have no persisted rating yet.
 const pending=new Set(previousSession.retry.map(item=>item.id));
 const words=pool.filter(w=>pending.has(w.id)||['hard','again'].includes(progress[w.id]?.lastRating));
 const session=createSession(words,progress,now,false,random,{mode:'post',poolWords:pool});
 return carryRetries(previousSession,session);
}

function carryRetries(previousSession,session){
 const retries=previousSession.retry.map(item=>({...item,seen:[...item.seen]}));
 const retryIds=new Set(retries.map(item=>item.id));
 session.queue=session.queue.filter(id=>!retryIds.has(id));
 session.retry=retries;
 session.shown=new Set(previousSession.shown);
 return session;
}

export function nextModeAfterTraining(mode,blocked=false){
 return mode==='repeat'&&!blocked?'normal':null;
}

// Highlight differences without counting Spanish accent marks as mistakes.
export function compareLetters(typed, expected){
 // Levenshtein alignment keeps shared letters unmarked even when one
 // character was substituted or inserted (e.g. "chokolate" → "chocolate").
 const chars = value => Array.from(String(value).normalize('NFC'));
 const strip = c => c.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase();
 const a=chars(typed), b=chars(expected), n=a.length, m=b.length;
 const dp=Array.from({length:n+1},()=>Array(m+1).fill(0));
 for(let i=0;i<=n;i++)dp[i][0]=i;
 for(let j=0;j<=m;j++)dp[0][j]=j;
 for(let i=1;i<=n;i++)for(let j=1;j<=m;j++){
  const cost=strip(a[i-1])===strip(b[j-1])?0:1;
  dp[i][j]=Math.min(dp[i-1][j]+1,dp[i][j-1]+1,dp[i-1][j-1]+cost);
 }
 const input=[],answer=[];let i=n,j=m;
 while(i>0||j>0){
  if(i>0&&j>0){
   const error=strip(a[i-1])!==strip(b[j-1]);
   if(dp[i][j]===dp[i-1][j-1]+(error?1:0)){
    input.push({char:a[i-1],error});answer.push({char:b[j-1],error});i--;j--;continue;
   }
  }
  if(i>0&&dp[i][j]===dp[i-1][j]+1){input.push({char:a[--i],error:true});continue;}
  if(j>0){answer.push({char:b[--j],error:true});continue;}
 }
 return {input:input.reverse(),answer:answer.reverse()};
}

// Legacy versions stored the last state of each word, not individual answers.
// Keep an immutable snapshot so later answers do not double-count past reviews.
export function recoverLegacyProgress(progress,history=[]){
  const recorded=new Set((Array.isArray(history)?history:[])
    .filter(e=>e&&Number.isFinite(e.at)).map(e=>`${e.id}|${e.at}`));
  const records=Object.entries(progress||{}).filter(([id,r])=>
    r&&Number.isFinite(r.updated)&&r.updated>0&&!recorded.has(`${id}|${r.updated}`));
  const days=[...new Set(records.map(([,r])=>new Date(r.updated).toLocaleDateString('sv-SE')))].sort();
  const ratingCounts={again:0,hard:0,easy:0};
  for(const [,r] of records)if(Object.hasOwn(ratingCounts,r.lastRating))ratingCounts[r.lastRating]++;
  return {words:records.length,days,ratings:ratingCounts,
    // Each word's latest saved review proves at least one past answer, not its total.
    minimumAnswers:records.length};
}

// Use the same local-day totals in Training and in the history view.
export function todayTrainingStats(history, now=Date.now()){
  return dailyRatingStats(history).get(localDayKey(now)) || {shows:0,reviewed:0,again:0,hard:0,easy:0};
}

// Count every answer as a show and use each word's last rating for the breakdown.
export function dailyRatingStats(history){
  const days=new Map();
  for(const entry of Array.isArray(history)?history:[]){
    if(!entry||typeof entry.id!=='string'||!Number.isFinite(entry.at)||!['again','hard','easy'].includes(entry.rating))continue;
    const day=localDayKey(entry.at);
    if(!days.has(day))days.set(day,{shows:0,last:new Map()});
    const stats=days.get(day);
    stats.shows++;
    const existing=stats.last.get(entry.id);
    if(!existing||entry.at>=existing.at)stats.last.set(entry.id,entry);
  }
  const result=new Map();
  for(const [day,{shows,last}] of days){
    const stats={shows,reviewed:last.size,again:0,hard:0,easy:0};
    for(const e of last.values())stats[e.rating]++;
    result.set(day,stats);
  }
  return result;
}
