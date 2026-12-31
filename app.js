import {planSheetAdditions,refreshSheetExamples} from './sheet-scan.mjs?v=2';
import {trialWords} from './trial-vocabulary.mjs?v=1';
import {usesLegacyMap,checkedSheet,writeProfile,restoreProfile} from './sheet-profile.mjs?v=2';
import {active,resolveId,validateSheet,migrate,removedCards} from './stable.mjs?v=3';
import {parseCSV,toWords,parseSheetUrl,recordRating,recordAssessment,searchKey,createSession,copySession,nextInSession,rateInSession,learnedWordCount,continueRetriesInMain,continueRetriesInPost,nextModeAfterTraining,compareLetters,recoverLegacyProgress,retainWordIds,localDayKey,isDueOnCalendarDay,scheduledReviews,todayTrainingStats,dailyRatingStats} from './engine.mjs?v=375';
import {legacyWordTargetId,remapLegacyMasteredFlags} from './word-identity.mjs?v=1';
import {readApiResponse,readAllRows} from './cloud-api.mjs?v=32';
import {mergeReviewMaps,mergeHistoryEvents as mergeHistoryEventsCore} from './sync-merge.mjs?v=32';
import {mergeFlagMaps} from './word-flags.mjs?v=34';
import {missingCloudEvents} from './sync-outbox.mjs?v=32';
import {getLocalRecord,setLocalRecord,updateLocalRecord} from './local-store.mjs?v=2';
import {FREQUENCY_CATALOGS,catalogInfo,validateCatalog,newFrequencyProfile,validateFrequencyProfile,configureFrequency,prepareBatch,refreshCatalogCards,frequencyAdditions,mergeFrequencyBackup,readFrequencyProfile,mutateFrequencyProfile,candidates,dailyAmount} from './frequency.mjs?v=3';
import {mergeWordAdditionMaps,newlySeenWordIds,percentageOf,uniqueVocabularyAdditionCount} from './vocabulary-growth.mjs?v=2';
const $=id=>document.getElementById(id), cfg=window.APP_CONFIG||{};
const APP_VERSION='1.36.34';
async function fetchPublishedVersion(){
 const response=await fetch(`./version.json?check=${Date.now()}`,{cache:'no-store'});
 if(!response.ok)throw new Error(`HTTP ${response.status}`);
 const data=await response.json();
 if(!/^\d+\.\d+\.\d+$/.test(data.version||''))throw new Error('Некорректная версия');
 return data.version;
}
async function checkAppUpdate(){
 const output=$('update-message');output.textContent='Проверяю обновления…';
 try{
  if('serviceWorker' in navigator){const registration=await navigator.serviceWorker.getRegistration();if(registration)await registration.update();}
  const current=await fetchPublishedVersion();
  if(current===APP_VERSION){output.textContent=`Установлена актуальная версия ${APP_VERSION}.`;return;}
  output.replaceChildren();
  const label=document.createElement('span');label.textContent=`Доступна версия ${current}. `;
  const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent='Обновить сейчас';
  button.addEventListener('click',async()=>{try{
    if('serviceWorker' in navigator){const registration=await navigator.serviceWorker.getRegistration();if(registration){await registration.update();if(registration.waiting)registration.waiting.postMessage({type:'SKIP_WAITING'});}}
    location.reload();
  }catch(e){output.textContent=`Не удалось обновить: ${e.message}`;}});
  output.append(label,button);
 }catch(e){output.textContent=`Проверка не удалась: ${e.message}`;}
}
$('check-app-update').addEventListener('click',checkAppUpdate);

const KEY='palabras:v1';

let refreshTimer;
const state={words:[],progress:{},sheet:'',range:'',session:null,displayedId:null,lastAnswer:null,correction:null,accessToken:null,user:null,supabaseSession:null,googleToken:null,source:'',saving:null,history:[],legacy:null,flags:{},wordAdditions:{},wordAdditionSyncError:false,studyMode:'repeat',wordFilter:'all',openedAt:Date.now()};
const hasBackend=!!(cfg.supabaseUrl&&cfg.supabaseAnonKey);
let cloudLoading=false;
let needsCloudRepair=false;
let cloudRetryTimer=null;
function scheduleCloudRepair(delay=60000){
 if(!state.user)return;
 if(cloudRetryTimer!==null)clearTimeout(cloudRetryTimer);
 cloudRetryTimer=setTimeout(()=>{
   cloudRetryTimer=null;
   if(!state.user)return;
   if(cloudLoading){scheduleCloudRepair();return;}
   loadCloud();
 },delay);
}
function markCloudRepairNeeded(message){
 needsCloudRepair=true;
 $('study-notice').textContent=message;
 $('study-notice').classList.remove('hidden');
 scheduleCloudRepair();
}
window.addEventListener('online',()=>{if(needsCloudRepair&&state.user)scheduleCloudRepair(0);});
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState==='visible'&&needsCloudRepair&&state.user)scheduleCloudRepair(0);
});
const jsonHeaders=()=>({'apikey':cfg.supabaseAnonKey,'Content-Type':'application/json',...(state.accessToken?{'Authorization':`Bearer ${state.accessToken}`}:{})});
const localKey=()=>`${KEY}:${state.user?.id||'guest'}`;
const trialKey=()=>localKey()+':trial100';
const trialMarker=()=>localKey()+':trial100-active';
const inTrial=()=>state.source==='trial';
const inFrequency=()=>state.source==='frequency';
const frequencyKey=()=>localKey()+':frequency';
const protectedKey=uid=>`${KEY}:verified-cloud:${uid}`;
const mergeHistoryEvents=(oldEvents,newEvents)=>mergeHistoryEventsCore(oldEvents,newEvents,eventUUID);
function saveVerifiedCloud(){
  if(!state.user?.id||inTrial())return Promise.resolve();
  const key=protectedKey(state.user.id);
  return (async()=>{
    try{
      const previous=await getLocalRecord(key)||JSON.parse(localStorage.getItem(key)||'{}');
      await setLocalRecord(key,{progress:mergeReviewMaps(previous.progress,state.progress),history:mergeHistoryEvents(previous.history,state.history)});
      localStorage.removeItem(key);
    }catch(e){
      console.warn('Verified cloud cache unavailable',e);
      try{const previous=JSON.parse(localStorage.getItem(key)||'{}');localStorage.setItem(key,JSON.stringify({progress:mergeReviewMaps(previous.progress,state.progress),history:mergeHistoryEvents(previous.history,state.history)}));}
      catch(storageError){console.warn('Verified cloud fallback unavailable',storageError);}
    }
  })();
}
async function restoreVerifiedCloud(){
  if(!state.user?.id)return;
  const key=protectedKey(state.user.id);
  try{const previous=await getLocalRecord(key)||JSON.parse(localStorage.getItem(key)||'{}');
    state.progress=mergeReviewMaps(state.progress,previous.progress);
    state.history=mergeHistoryEvents(state.history,previous.history);
    await setLocalRecord(key,{progress:state.progress,history:state.history});
    localStorage.removeItem(key);
  }catch(e){console.warn('Verified cloud cache unavailable',e);}
}
async function saveLocal(){
 const key=inTrial()?trialKey():localKey(),snapshot={chosenSheet:state.chosenSheet,progress:state.progress,sheet:state.sheet,range:state.range,source:state.source,words:state.words,history:state.history,legacy:state.legacy,flags:state.flags,wordAdditions:state.wordAdditions,frequency:state.frequency,sheetWords:state.sheetWords};
 try{await setLocalRecord(key,snapshot);localStorage.removeItem(key);}
 catch(e){
  console.warn('Local database save failed',e);
  try{localStorage.setItem(key,JSON.stringify(snapshot));}
  catch(storageError){console.warn('Local save failed',storageError);const notice=$('study-notice');if(notice){notice.textContent='Не удалось сохранить данные на устройстве. Проверь свободное место и повтори синхронизацию.';notice.classList.remove('hidden');}}
 }
}
async function loadLocal(key=localKey()){
  let s;
 try{s=await getLocalRecord(key);if(s)localStorage.removeItem(key);}
 catch(e){console.warn('Local database read failed',e);}
 if(!s){try{s=JSON.parse(localStorage.getItem(key)||'{}');}catch{s={};}
  if(s&&Object.keys(s).length)try{await setLocalRecord(key,s);localStorage.removeItem(key);}catch(e){console.warn('Local data migration to IndexedDB failed',e);}
 }
  s=s||{};
  // Ignore unattended downloads of the former default on unused installations.
  if(usesLegacyMap(s.sheet)&&!s.chosenSheet&&!s.history?.length&&
     !Object.keys(s.progress||{}).length&&!Object.keys(s.flags||{}).length){
    s={...s,sheet:'',range:'',source:'',words:[]};
  }
  state.chosenSheet=!!s.chosenSheet;
  state.progress=s.progress||{};state.sheet=s.sheet||'';state.range=s.range||'';state.source=s.source||'';state.words=s.words||[];state.history=Array.isArray(s.history)?s.history:[];state.flags=mergeFlagMaps({},s.flags);state.wordAdditions=mergeWordAdditionMaps({},s.wordAdditions);state.wordAdditionSyncError=false;
  state.frequency=s.frequency||null;state.sheetWords=Array.isArray(s.sheetWords)?s.sheetWords:[];
  // One-time migration from the existing per-word progress (without changing it).
  state.legacy=s.legacy||recoverLegacyProgress(state.progress,state.history);
  if(!s.legacy&&key===localKey())await saveLocal();
  state.session=null;state.displayedId=null;state.lastAnswer=null;state.correction=null;}
function note(id,message){$(id).textContent=message;}
function focusAnswer(){
  // Wait for the current card to be inserted and visible.
  requestAnimationFrame(()=>{const field=$('typed-answer');if(document.querySelector('#page-study.active')&&!field.readOnly&&!$('study-card').classList.contains('hidden'))field.focus({preventScroll:true});});
}
function showPage(page){for(const el of document.querySelectorAll('.page'))el.classList.toggle('active',el.id===`page-${page}`);for(const b of document.querySelectorAll('[data-page]'))b.classList.toggle('active',b.dataset.page===page);if(page==='study'){renderStudy();focusAnswer();}if(page==='words')renderWords();if(page==='settings')renderSettings();if(page==='history')renderHistory();}
for(const b of document.querySelectorAll('[data-page]'))b.addEventListener('click',()=>showPage(b.dataset.page));
$('copy-id-script').onclick=async()=>{
  const field=$('id-script');
  try{
    await navigator.clipboard.writeText(field.value);
    note('copy-id-status','Скрипт скопирован.');
  }catch{
    field.focus();
    field.select();
    note('copy-id-status','Код выделен. Выбери «Копировать» в меню устройства.');
  }
};
$('go-settings').onclick=()=>{showPage('settings');$('sheet-panel').scrollIntoView({block:'start'});};
function renderSettings(){renderTrialControls();renderFrequencySettings();$('sheet-url').value=state.sheet;$('google-sheet-auth').classList.toggle('hidden',!cfg.googleOAuthClientId);}
function flagActive(id,flag){return !!state.flags[id]?.[flag]?.enabled;}
function flagWord(id){return state.words.find(w=>w.id===id)||state.flags[id]?.snapshot||null;}
function flagButton(word,flag,label){const button=document.createElement('button');button.type='button';button.className='flag-button'+(flagActive(word.id,flag)?' selected':'');button.textContent=flag==='fix'?'✎':flag==='repeat'?'↻':'✓';button.setAttribute('aria-label',`${flagActive(word.id,flag)?'Убрать из':'Добавить в'} ${label}: ${word.ru}`);button.title=label;button.setAttribute('aria-pressed',String(flagActive(word.id,flag)));button.onclick=()=>toggleFlag(word,flag);return button;}
async function openWordInSheet(word, sheetUrl){
  const tab=window.open('about:blank','_blank');
  if(!tab){window.alert('Разрешите открытие новой вкладки для Google Таблицы.');return;}
  tab.opener=null;
  try{
    const sheet=parseSheetUrl(sheetUrl);
    const {words,gid}=await readSheetWords(sheet,{locateCell:true});
    const current=words.find(candidate=>candidate.id===word.id);
    if(!current)throw new Error('Слово не найдено в таблице. Возможно, его изменили или удалили.');
    tab.location.replace(`https://docs.google.com/spreadsheets/d/${sheet.id}/edit?gid=${gid}#gid=${gid}&range=${current.sheetCell}`);
  }catch(error){
    tab.close();
    window.alert(error.message);
  }
}
function sheetEditLink(word){
  if(!state.sheet||inFrequency()||inTrial())return null;
  const sheetUrl=state.sheet;
  const link=document.createElement('a');
  link.href=sheetUrl;
  link.target='_blank';
  link.rel='noopener noreferrer';
  link.textContent='Открыть таблицу ↗';
  link.className='sheet-edit-link';
  link.title='Найти и исправить слово в Google Таблице';
  link.addEventListener('click',event=>{
    event.preventDefault();
    void openWordInSheet(word,sheetUrl);
  });
  return link;
}
const spanishOrder=new Intl.Collator('es',{sensitivity:'base'});
function currentFlagFilter(){const ids=inFrequency()?new Set(state.words.map(w=>w.id)):null;return id=>ids?ids.has(id):!id.startsWith('freq:es:');}
function renderWords(){ $('page-words').classList.toggle('frequency-words',inFrequency());const currentFlagId=currentFlagFilter(),q=searchKey($('word-search').value.trim());const list=state.wordFilter==='all'?state.words:Object.entries(state.flags).filter(([id,v])=>currentFlagId(id)&&v[state.wordFilter]?.enabled).map(([id])=>flagWord(id)).filter(Boolean);
 const filtered=list.filter(w=>!q||searchKey(`${w.ru} ${w.es}`).includes(q));
 if(state.wordFilter==='fix')filtered.sort((a,b)=>spanishOrder.compare(a.es,b.es));
 $('words-empty').classList.toggle('hidden',!!filtered.length);const body=$('words-table');body.replaceChildren();
 for(const w of filtered.slice(0,1000)){
  const tr=document.createElement('tr');
  const ru=tr.insertCell(),es=tr.insertCell();
  ru.textContent=w.ru;
  const play=document.createElement('button');
  play.type='button';play.className='word-audio';play.textContent=w.es;
  play.setAttribute('aria-label','Озвучить слово '+w.es);
  play.onclick=()=>speakSpanish(w.es);
  es.append(play);
  const actions=document.createElement('td');actions.className='word-actions';actions.append(flagButton(w,'fix','Fix me'),flagButton(w,'repeat','Повторить'),flagButton(w,'mastered','Знаю окончательно'));
  if(state.wordFilter==='fix'){const link=sheetEditLink(w);if(link)actions.append(link);}
  tr.append(actions);body.append(tr);
 }
 updateFlagCounts();
}
function updateFlagCounts(){const currentFlagId=currentFlagFilter(),repeat=Object.keys(state.flags).filter(id=>currentFlagId(id)&&flagActive(id,'repeat')).length;const fix=Object.keys(state.flags).filter(id=>currentFlagId(id)&&flagActive(id,'fix')).length;const mastered=state.words.filter(w=>flagActive(w.id,'mastered')).length;
 $('fix-count').textContent=fix;$('repeat-count').textContent=repeat;$('mastered-count').textContent=mastered;
 $('repeat-training-count').textContent=repeat;
}
for(const button of document.querySelectorAll('[data-word-filter]'))button.addEventListener('click',()=>{state.wordFilter=button.dataset.wordFilter;for(const b of document.querySelectorAll('[data-word-filter]'))b.classList.toggle('active',b===button);renderWords();});
async function toggleFlag(word,tag){const old=state.flags[word.id]?.[tag];const was=!!old?.enabled;state.flags[word.id]??={};state.flags[word.id].snapshot={id:word.id,ru:word.ru,es:word.es,sheetRow:word.sheetRow};state.flags[word.id][tag]={enabled:!was,at:Date.now()};await saveLocal();if(tag==='mastered'){renderHistory();}updateFlagCounts();renderWords();renderStudyFlags();if(state.user)try{await pushFlag(word.id,tag);}catch(err){console.warn('Failed to sync flag',err);$('study-notice').textContent='Отметка сохранена на этом устройстве; синхронизация не удалась.';$('study-notice').classList.remove('hidden');}}
function renderStudyFlags(){
 const word=flagWord(state.session?.current);
 const fix=$('study-flags'),repeat=$('study-repeat');
 fix.replaceChildren();repeat.replaceChildren();
 if(word){fix.append(flagButton(word,'fix','Fix me'),flagButton(word,'mastered','Знаю окончательно'));repeat.append(flagButton(word,'repeat','Повторить'));}
 $('previous-word').disabled=!state.lastAnswer||!!state.correction||cloudLoading;
}
function formatPrompt(value){
 const el=$('prompt-word');el.replaceChildren();
 const text=String(value||'').trim();
 const slash=text.indexOf('/');
 const lead=document.createElement('span');
 lead.className='prompt-lead';
 lead.textContent=slash===-1?text:text.slice(0,slash);
 if(slash!==-1){
   const rest=document.createElement('span');
   rest.className='prompt-rest';
   rest.textContent=text.slice(slash);
   lead.append(rest);
 }
 el.append(lead);
}
function setCardExample(id,value){
 const el=$(id);el.textContent=value||'';el.classList.toggle('hidden',!value);
}
function showAnswerExample(word){
 setCardExample('answer-example',word?.exampleEs&&word?.exampleRu?word.exampleEs:'');
}
function setStudyMode(mode,sessionOverride=null){
 state.studyMode=mode;state.session=sessionOverride;state.displayedId=null;state.lastAnswer=null;state.correction=null;state.postInitialIds=null;state.postShownIds=new Set();
 for(const [id,value] of [['normal-training','normal'],['repeat-training','repeat'],['post-training','post']])$(id).classList.toggle('active',mode===value);
 renderStudy();
}
$('normal-training').onclick=()=>setStudyMode('normal');$('repeat-training').onclick=()=>setStudyMode('repeat');$('post-training').onclick=()=>setStudyMode('post');
$('back-normal').onclick=()=>setStudyMode('normal');
$('word-search').oninput=renderWords;
let lastStatsDay=localDayKey(Date.now());
setInterval(()=>{
 const day=localDayKey(Date.now());
 if(day!==lastStatsDay){
  lastStatsDay=day;
  if(inFrequency())renderFrequencyProgress();
  if(document.querySelector('#page-history.active'))renderHistory();
  else if(document.querySelector('#page-study.active'))renderStats();
 }
},60000);
// The Postpractice counter tracks FIRST DISPLAY of the starting cohort, not ratings or retries.
 state.postInitialIds??=null;state.postShownIds??=new Set();
function renderStats(){
 const scheduled=scheduledReviews(state.words.filter(w=>!flagActive(w.id,'mastered')),state.progress);
 $('study-due-today').textContent=scheduled.today+scheduled.overdue;
 $('total-words').textContent=state.words.length;

 const learned=learnedWordCount(state.words,state.progress,state.flags);
 const newCount=state.words.length-learned;
 $('new-words').textContent=newCount;
  $('study-new-words').textContent=newCount;
 $('study-shows').textContent=todayTrainingStats(state.history).shows;
 $('study-post-remaining').textContent=state.studyMode==='post'&&state.postInitialIds?state.postInitialIds.size-state.postShownIds.size:0;
}
function renderStudy(){
 renderTrialControls();renderFrequencyProgress();
 $('go-settings').classList.toggle('hidden',inFrequency());
 $('go-frequency').classList.toggle('hidden',inFrequency()||!!state.words.length);
 $('go-progress').classList.toggle('hidden',!inFrequency()||!!state.words.length);
 renderStats();
 const pool=state.words.filter(w=>!flagActive(w.id,'mastered'));
 const postWords=pool.filter(w=>['hard','again'].includes(state.progress[w.id]?.lastRating));
 const trainingWords=state.studyMode==='repeat'?pool.filter(w=>flagActive(w.id,'repeat')):state.studyMode==='post'?postWords:pool;
 const active=trainingWords.length>0||!!(state.studyMode==='post'&&state.session?.retry.length);
 if(!active){
   const title=!state.words.length?(inFrequency()?'Добавь первые слова':'Подключи словарь'):state.studyMode==='repeat'?'Список «Особенные слова» пуст':state.studyMode==='post'?'Нет слов для Постпрактики':state.words.length?'На сегодня всё':'Подключи словарь';
   $('study-empty').querySelector('h2').textContent=title;
   $('study-empty').querySelector('p').textContent=!state.words.length?(inFrequency()?'Добавь дневную порцию во вкладке «Прогресс».':'Выбери частотный словарь или подключи свою Google Таблицу.'):state.studyMode==='repeat'?'Добавь слова через ↻ на карточке или в словаре.':state.studyMode==='post'?'Для Постпрактики нужны слова с оценками «Сомневаюсь» или «Не знаю».':'Словарь можно обновить в настройках.';
 }
 $('study-empty').classList.toggle('hidden',active);
 $('study-card').classList.toggle('hidden',!active);
 if(!active){$('repeat-finished').classList.add('hidden');return;}
 if(!state.session||!Array.isArray(state.session.queue)){
   state.session=createSession(trainingWords,state.studyMode==='repeat'?{}:state.progress,Date.now(),false,Math.random,{mode:state.studyMode,poolWords:pool});
   if(state.studyMode==='repeat'){
     state.session.hardPool=pool.filter(w=>state.progress[w.id]?.lastRating==='hard').map(w=>w.id);
   }
 }
 if(state.studyMode==='post'&&!state.postInitialIds){
   state.postInitialIds=new Set(state.session.words);state.postShownIds=new Set();renderStats();
 }
 const id=nextInSession(state.session,true);
 if(!id&&state.session.transitionToPost){
   setStudyMode('post',continueRetriesInPost(state.session,pool,state.progress));return;
 }
 if(!id){
   if(state.studyMode==='repeat'&&state.session.transitionToMain){
     setStudyMode('normal',continueRetriesInMain(state.session,pool,state.progress,Date.now(),Math.random));return;
   }
   if(state.studyMode==='normal'&&!state.session.blocked&&postWords.length){setStudyMode('post');return;}
   const nextMode=nextModeAfterTraining(state.studyMode,state.session.blocked);
   if(nextMode){setStudyMode(nextMode);return;}
   $('study-card').classList.add('hidden');$('repeat-finished').classList.remove('hidden');
   $('repeat-finished').querySelector('h2').textContent=state.session.blocked?'Недостаточно разных слов для повторения':state.studyMode==='repeat'?'Особенные слова завершены':'На сегодня всё';
   return;
 }
 $('repeat-finished').classList.add('hidden');
 const word=state.words.find(w=>w.id===id);
 if(!word){state.session=null;state.displayedId=null;renderStudy();return;}
 renderStudyFlags();
 if(state.displayedId===id){
    // When a background Sheet scan updates only examples, keep the typed
    // answer/reveal state and refresh only the corresponding displayed metadata.
    if(state.source==='sheet'){
      setCardExample('prompt-example',word.exampleEs&&word.exampleRu?word.exampleRu:'');
      if($('revealed-area').classList.contains('hidden'))setCardExample('answer-example','');
      else showAnswerExample(word);
    }
    return;
  }
 state.displayedId=id;
 if(state.studyMode==='post'&&state.postInitialIds?.has(id)&&!state.postShownIds.has(id)){state.postShownIds.add(id);renderStats();}
  formatPrompt(word.ru);$('answer-word').textContent=word.es;
  setCardExample('prompt-example',word.exampleEs&&word.exampleRu?word.exampleRu:'');
  setCardExample('answer-example','');
 $('typed-answer').readOnly=false;$('typed-answer').value='';$('answer-compare').replaceChildren();$('answer-compare').classList.add('hidden');$('revealed-area').classList.add('hidden');$('reveal').classList.remove('hidden');focusAnswer();
}
function beginNew(){state.session=null;state.displayedId=null;state.lastAnswer=null;state.correction=null;state.postInitialIds=null;state.postShownIds=new Set();renderStudy();}
function renderLetterDiff(typed,expected){
 const ref=$('answer-word');ref.replaceChildren();
 if(!typed){ref.textContent=expected;return;}
 const diff=compareLetters(typed,expected);
 // Errors highlighted on the reference; accents are ignored by compareLetters.
 for(const part of diff.answer){const span=document.createElement('span');span.textContent=part.char;if(part.error)span.className='answer-error';ref.append(span);}
}
const synth=window.speechSynthesis;
const voiceKey='spanishapp.voice.es';
let preferredVoice='';
try{preferredVoice=localStorage.getItem(voiceKey)||'';}catch{}
const voiceId=v=>JSON.stringify([v.lang,v.name,v.voiceURI]);
const locale=v=>v.lang.replaceAll('_','-').toLowerCase();
function spanishVoices(){
  try{return (synth?.getVoices()||[]).filter(v=>/^es(-|$)/.test(locale(v)));}
  catch{return [];}
}
function chooseVoice(list){
  return list.find(v=>voiceId(v)===preferredVoice)||
    list.find(v=>locale(v)==='es-ar')||list[0];
}
function renderVoiceDiagnostics(){
  let voices=[];
  try{voices=synth?.getVoices()||[];}catch{}
  $('voice-diagnostics-count').textContent=
    'Всего голосов: '+voices.length+
    '. Испанских: '+spanishVoices().length;
  $('voice-diagnostics-list').textContent=voices.map(
    (v,i)=>(i+1)+'. '+v.name+' · '+v.lang
  ).join('\n');
}
$('voice-refresh').onclick=()=>refreshVoices();
function refreshVoices(){
  renderVoiceDiagnostics();
  const menu=$('spanish-voice'), list=spanishVoices(), voice=chooseVoice(list);
  menu.replaceChildren(new Option('Автоматически (приоритет Аргентины)',''));
  for(const v of list)menu.add(new Option(v.name+' · '+v.lang,voiceId(v)));
  const missing=preferredVoice&&(!voice||voiceId(voice)!==preferredVoice);
  if(missing)menu.add(new Option('Сохранённый голос недоступен',preferredVoice));
  menu.value=preferredVoice;
  menu.disabled=$('voice-test').disabled=!synth;
  $('voice-info').textContent=!synth?'Озвучка недоступна в этом браузере.':
    (missing?'Временно включён автоматический выбор. ':'')+
    (voice?'Выбран голос '+voice.name+' ('+voice.lang+').':'Браузер выбирает голос по запросу es-AR.');
}
$('spanish-voice').onchange=e=>{
  preferredVoice=e.target.value;
  refreshVoices();
  try{localStorage.setItem(voiceKey,preferredVoice);}
  catch{$('voice-info').textContent+=' Выбор действует до перезагрузки страницы.';}
};
synth?.addEventListener?.('voiceschanged',refreshVoices);
window.addEventListener('pageshow',refreshVoices);
refreshVoices();
function speakSpanish(text){
  if(!synth||!text)return;
  try{
    synth.cancel();
    const utter=new SpeechSynthesisUtterance(text);
    const voice=chooseVoice(spanishVoices());
    utter.lang=voice?.lang||'es-AR';
    if(voice)utter.voice=voice;
    utter.rate=.88;
    synth.speak(utter);
  }catch(err){console.warn('Озвучка недоступна',err);}
}
$('voice-test').onclick=()=>speakSpanish('Yo me llamo Juan. La calle es amarilla.');
$('answer-word').onclick=()=>speakSpanish($('answer-word').textContent);
$('reveal').onclick=()=>{const value=$('typed-answer').value.trim();const word=state.words.find(w=>w.id===state.session?.current);if(!word)return;
 $('answer-word').textContent=word.es;renderLetterDiff(value,word.es);$('typed-answer').readOnly=true;$('reveal').classList.add('hidden');$('revealed-area').classList.remove('hidden');showAnswerExample(word);speakSpanish(word.es);
};
// Enter reveals the answer first; after reveal Enter means "Знаю".
// Handle keyboard from the input and rating controls without double-triggering.
document.addEventListener('keydown',e=>{
 if(e.key!=='Enter'||e.repeat||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
 if(!document.querySelector('#page-study.active')||$('study-card').classList.contains('hidden'))return;
 if(e.target.closest('button')&& !e.target.matches('#reveal, #rate-easy'))return;
 e.preventDefault();
 if(!$('reveal').classList.contains('hidden'))$('reveal').click();
 else if(!$('revealed-area').classList.contains('hidden'))$('rate-easy').click();
});
function returnToPrevious(){
 const last=state.lastAnswer;
 if(!last||cloudLoading||state.correction)return;
 state.correction=last;state.lastAnswer=null;
 state.session=copySession(last.beforeSession);state.displayedId=null;
 renderStudy();
 if(state.session?.current!==last.id)return;
 $('typed-answer').value=last.typed;
 $('answer-word').textContent=last.expected;
 renderLetterDiff(last.typed,last.expected);
 $('typed-answer').readOnly=true;
 $('reveal').classList.add('hidden');$('revealed-area').classList.remove('hidden');showAnswerExample(state.words.find(w=>w.id===last.id));
}
$('previous-word').onclick=returnToPrevious;
let progressSyncQueue=Promise.resolve(),pendingRating=Promise.resolve();
async function rate(rating){
 if(cloudLoading||switchingTrial)return;
 const trialAnswer=inTrial();
 const s=state.session;if(!s?.current)return;
 const correction=state.correction;
 const beforeSession=copySession(s);
 const id=s.current;
 const beforeProgress=correction?correction.beforeProgress:state.progress[id];
 const typed=correction?correction.typed:$('typed-answer').value.trim();
 const word=state.words.find(w=>w.id===id);
 const at=Math.max(Date.now(),(correction?.at||0)+1,(state.progress[id]?.updated||0)+1);
 const result=rateInSession(s,rating),special=state.studyMode==='repeat';
 const firstExcludedKnownAnswer=state.studyMode==='normal'&&!beforeProgress&&rating==='easy';
 const save=!special&&(!result.filler||rating==='again')&&(!flagActive(id,'mastered')||rating==='again'||firstExcludedKnownAnswer);
 if(save)state.progress[id]=result.extra&&rating!=='again'?recordAssessment(beforeProgress,rating,at):recordRating(beforeProgress,rating,at);
 const event={at,id,rating,extra:special||result.extra};
 state.history.push(event);
 state.correction=null;
 state.lastAnswer={id,beforeSession,beforeProgress,typed,expected:word?.es||'',at,saved:save};
 state.displayedId=null;
 await saveLocal();renderStudy();
 if(trialAnswer)return;
 // Serialize cloud writes: an earlier slow request must not overwrite a correction.
 const progress=save?{[id]:{...state.progress[id]}}:{};
 progressSyncQueue=progressSyncQueue.catch(()=>{}).then(async()=>{
   if(!state.user)return;
   await syncEntries(progress,[event]);await saveVerifiedCloud();
 }).catch(err=>{
   console.warn('Cloud sync failed:',err);
   markCloudRepairNeeded('Облачная запись временно недоступна. Локальные ответы сохранены; повторная отправка запланирована.');
 });
 await progressSyncQueue;
}
$('rate-again').onclick=()=>pendingRating=rate('again');$('rate-hard').onclick=()=>pendingRating=rate('hard');$('rate-easy').onclick=()=>pendingRating=rate('easy');
function renderDateRows(id,rows,createRow,emptyMessage){
 const root=$(id);
 const button=$(`${id}-toggle`);
 const collapse=$(`${id}-collapse`);
 const count=Math.min(rows.length,Number(button.dataset.limit||3));
 const more=Math.min(10,rows.length-count);
 button.dataset.limit=String(Math.max(3,count));
 button.classList.toggle('hidden',!more);
 collapse.classList.toggle('hidden',count<=3);
 button.setAttribute('aria-expanded',String(count>3));
 button.textContent='Показать ещё '+more;
 root.replaceChildren(...rows.slice(0,count).map(createRow));
 if(!rows.length){
   const label=document.createElement('p');label.className='muted';label.textContent=emptyMessage;
   root.append(label);
 }
}
for(const id of ['history-list','schedule-list']){
 const button=$(`${id}-toggle`);
 button.onclick=()=>{
   button.dataset.limit=String(Number(button.dataset.limit||3)+10);
   renderHistory();
 };
 $(`${id}-collapse`).onclick=()=>{
   button.dataset.limit='3';
   renderHistory();
 };
}
function renderHistory(){renderFrequencyProgress();
 renderStats();updateFlagCounts();
 const currentWordIds=new Set(state.words.map(w=>w.id));
 const reviewed=Object.entries(state.progress).filter(([id,r])=>currentWordIds.has(id)&&r&&Number.isFinite(r.updated)&&r.updated>0);
 const ratings={again:0,hard:0,easy:0};
 for(const [,r] of reviewed)if(Object.hasOwn(ratings,r.lastRating))ratings[r.lastRating]++;
 const journal=(state.history||[]).filter(x=>x&&Number.isFinite(x.at));
 const dayKey=ts=>localDayKey(ts);
 const daily=dailyRatingStats(journal);
 const buckets=new Map();
 const getDay=key=>{if(!buckets.has(key))buckets.set(key,{legacy:new Set(),summary:daily.get(key)||null,added:0});return buckets.get(key)};
 for(const key of daily.keys())getDay(key);
 for(const [key,ids] of Object.entries(state.wordAdditions))getDay(key).added=uniqueVocabularyAdditionCount(ids);
 // Retain recoverable old-day evidence without double-counting later journal entries.
 const recorded=new Set(journal.map(e=>`${e.id}|${e.at}`));
 for(const [id,r] of reviewed){
   if(recorded.has(`${id}|${r.updated}`)||journal.some(e=>e.id===id&&Math.abs(e.at-r.updated)<2000))continue;
   getDay(dayKey(r.updated)).legacy.add(id);
 }
 for(const oldDay of state.legacy?.days||[])getDay(oldDay);

 const learned=learnedWordCount(state.words,state.progress,state.flags);
 const total=state.words.length;
 const percentLabel=count=>{const percent=percentageOf(count,total);return percent===null?'—':`${percent}%`;};
 $('p-total-percent').textContent=percentLabel(total);
 $('p-learned').textContent=learned;
 $('p-learned-percent').textContent=percentLabel(learned);
 $('new-words').textContent=total-learned;
 $('p-new-percent').textContent=percentLabel(total-learned);
 $('p-easy').textContent=ratings.easy;
 $('p-easy-percent').textContent=percentLabel(ratings.easy);
 $('p-hard').textContent=ratings.hard;
 $('p-hard-percent').textContent=percentLabel(ratings.hard);
 $('p-again').textContent=ratings.again;
 $('p-again-percent').textContent=percentLabel(ratings.again);
 const trainingDays=[...buckets.values()].filter(day=>day.summary||day.legacy.size).length;
 $('p-days').textContent=`${trainingDays} ${plural(trainingDays,'день','дня','дней')} занятий`;
 const sorted=[...buckets].sort((a,b)=>b[0].localeCompare(a[0]));
 const niceDate=s=>s.split('-').reverse().join('.');
 renderDateRows('history-list',sorted,([key,d])=>{
   const line=document.createElement('div');line.className='progress-history-row';
   const date=document.createElement('strong');date.textContent=niceDate(key);
   const details=document.createElement('span');
   const summary=d.summary;
   if(summary){
     const {shows,reviewed,again,hard,easy}=summary;
     details.textContent=`Показов ${shows}, слов ${reviewed}, из них не знаю ${again}, сомневаюсь ${hard}, знаю ${easy}`;
     if(d.legacy.size)details.textContent+=` · ещё ${d.legacy.size} ${plural(d.legacy.size,'слово','слова','слов')} без полной истории`;
     if(d.added)details.textContent+=` · Добавлено ${d.added} ${plural(d.added,'новое слово','новых слова','новых слов')}`;
   }else if(d.legacy.size){
     details.textContent=`Показов —, ${d.legacy.size} ${plural(d.legacy.size,'изученное слово','изученных слова','изученных слов')}`;
     if(d.added)details.textContent+=` · Добавлено ${d.added} ${plural(d.added,'новое слово','новых слова','новых слов')}`;
   }else if(d.added){
     details.textContent=`Добавлено ${d.added} ${plural(d.added,'новое слово','новых слова','новых слов')}`;
   }else{
     details.textContent=`Показов — · Ранее занимались · подробности не сохранились`;
   }
   line.append(date,details);
   return line;
 },'После первой тренировки здесь появятся результаты.');
 $('history-note').textContent=state.wordAdditionSyncError?'Добавления слов пока не синхронизируются. Для синхронизации между устройствами нужно применить vocabulary-additions-migration.sql в Supabase.':'';
 const scheduled=scheduledReviews(state.words.filter(w=>!flagActive(w.id,'mastered')),state.progress);
 const today=localDayKey(Date.now());
 const items=[[today,scheduled.today+scheduled.overdue],...scheduled.dates];
 renderDateRows('schedule-list',items,([key,num])=>{
   const line=document.createElement('div');line.className='schedule-row';
   const left=document.createElement('span');left.textContent=key===today?'Сегодня':niceDate(key);
   const right=document.createElement('strong');right.textContent=`${num} ${plural(num,'слово','слова','слов')}`;
   line.append(left,right);
   return line;
 });
}
function plural(n,one,few,many){const m=Math.abs(n)%100,k=m%10;return m>=11&&m<=14?many:k===1?one:k>=2&&k<=4?few:many;}
// Trial data lives in a separate local record for each account and device.
function renderTrialControls(){
  $('trial-banner').classList.toggle('hidden',!inTrial());
  $('legacy-trial-panel').classList.toggle('hidden',!inTrial());
}
let switchingTrial=false;
// The frequency profile is independent of the trial and Google Sheet snapshots.
// Signed-in mutations are evaluated against the cloud's current revision.
let frequencyBusy=false;
const catalogCache=new Map();
async function loadFrequencyCatalog(id){
  const info=catalogInfo(id);
  if(!info)throw Error('Такого частотного словаря пока нет.');
  if(!catalogCache.has(id)){
    const promise=fetch(info.url).then(async r=>{
      if(!r.ok)throw Error('Не удалось загрузить частотный словарь. Проверь интернет.');
      const catalog=validateCatalog(await r.json(),id);
      if(catalog.version!==info.version)throw Error('Каталог обновляется. Попробуй открыть приложение позже.');
      return catalog;
    }).catch(e=>{catalogCache.delete(id);throw e;});
    catalogCache.set(id,promise);
  }
  return catalogCache.get(id);
}
function frequencyNotice(message){
  note('frequency-message',message);
  note('frequency-progress-message',message);
}
function renderFrequencySettings(){
  const p=state.frequency||newFrequencyProfile();
  const select=$('frequency-catalog');
  if(!select.options.length)for(const item of FREQUENCY_CATALOGS)select.add(new Option(item.title,item.id));
  select.value=p.catalogId;
  $('frequency-count').value=p.dailyCount;
  document.querySelector(`input[name=frequency-mode][value=${p.mode}]`).checked=true;
  $('frequency-save').textContent=inFrequency()?'Сохранить настройки':'Выбрать существующий словарь';
  $('frequency-source-status').textContent=inFrequency()?'Сейчас выбран частотный словарь.':p.cards.length?'Частотный словарь сохранён. Можно вернуться к нему.':'Частотный словарь пока не выбран.';
  $('frequency-return-sheet').classList.toggle('hidden',!inFrequency());
  if(inFrequency())void loadFrequencyCatalog(p.catalogId).then(catalog=>{if(inFrequency()&&state.frequency?.catalogId===catalog.id)$('frequency-provenance').textContent=catalog.description+' Всего доступно: '+catalog.words.length+' слов.';}).catch(()=>{});
  renderFrequencyProgress();
}
function renderFrequencyProgress(){
  const p=state.frequency;
  $('frequency-progress').classList.toggle('hidden',!inFrequency());
  $('frequency-save').disabled=frequencyBusy||readingSheet||switchingTrial;
  $('frequency-return-sheet').disabled=frequencyBusy||readingSheet||switchingTrial;
  $('frequency-add').disabled=frequencyBusy||readingSheet||switchingTrial;
  if(!inFrequency()||!p)return;
  const today=localDayKey(Date.now()),regular=p.regularDay>=today;
  const count=p.cards.filter(w=>w.addedOn===today).length;
  $('frequency-progress-count').textContent='Сегодня добавлено: '+count+' · Всего в словаре: '+p.cards.length;
  $('frequency-progress-title').textContent=catalogInfo(p.catalogId)?.title||'Частотный словарь';
  $('frequency-add').textContent=regular?'Добавить ещё '+p.dailyCount+' '+plural(p.dailyCount,'слово','слова','слов'):'Добавить '+p.dailyCount+' '+plural(p.dailyCount,'новое слово','новых слова','новых слов');
  $('frequency-add').dataset.kind=regular?'extra':'daily';
  if(frequencyBusy)$('frequency-add').textContent='Обновляем…';
}
function previousSheetWords(){return inFrequency()?state.sheetWords||[]:state.source==='sheet'?state.words:state.sheetWords||[];}
async function mutateFrequency(transform){
  if(state.user)return mutateFrequencyProfile(api,state.user.id,transform);
  const key=frequencyKey();
  // IndexedDB serializes transactions even in simultaneous tabs. Only fall
  // back to localStorage when IndexedDB is not available at all.
  let existing;
  try{existing=await getLocalRecord(key);}
  catch(error){
    if(globalThis.indexedDB)throw error;
    const update=()=>{
      const old=JSON.parse(localStorage.getItem(key)||'null')||state.frequency;
      const result=transform(validateFrequencyProfile(old));validateFrequencyProfile(result.profile);
      localStorage.setItem(key,JSON.stringify(result.profile));return result;
    };
    return navigator.locks?navigator.locks.request(key,update):update();
  }
  let fallback=null;
  if(!existing){try{fallback=JSON.parse(localStorage.getItem(key)||'null');}catch{}}
  const result=await updateLocalRecord(key,old=>transform(validateFrequencyProfile(old||fallback||state.frequency)));
  localStorage.removeItem(key);
  return result;
}
async function storedFrequency(){
  if(state.user){
    const row=await readFrequencyProfile(api,state.user.id);
    return row?.profile||null;
  }
  let p;try{p=await getLocalRecord(frequencyKey());}catch(error){
    if(globalThis.indexedDB)throw error;
  }
  if(!p){try{p=JSON.parse(localStorage.getItem(frequencyKey())||'null');}catch{}}
  return p?validateFrequencyProfile(p):null;
}
async function applyFrequencyProfile(profile){
  const p=validateFrequencyProfile(profile);
  const wasFrequency=inFrequency();
  if(p.source==='frequency'&&!wasFrequency&&state.source==='sheet')state.sheetWords=state.words;
  state.frequency=p;
  if(p.source==='frequency'){
    const oldIds=new Set(wasFrequency?state.words.map(w=>w.id):[]);
    const words=p.cards.map(({id,es,ru,exampleEs,exampleRu})=>({id,es,ru,...(exampleEs&&exampleRu?{exampleEs,exampleRu}:{})}));
    const nextIds=new Set(words.map(w=>w.id));
    const additions=words.filter(w=>!oldIds.has(w.id));
    state.source='frequency';state.words=words;
    state.wordAdditions=mergeWordAdditionMaps(state.wordAdditions,frequencyAdditions(p));
    if(!wasFrequency||[...oldIds].some(id=>!nextIds.has(id))){
      state.session=null;state.displayedId=null;state.lastAnswer=null;state.correction=null;
      state.postInitialIds=null;state.postShownIds=new Set();
    }else if(state.session&&additions.length){
      const ids=additions.map(w=>w.id);
      state.session.pool.push(...ids);
      if(state.studyMode==='normal'){
        state.session.words.push(...ids);state.session.queue.push(...ids);
      }
    }
  }else if(wasFrequency){
    state.words=state.sheetWords||[];state.sheetWords=[];
    state.source=state.words.length?'sheet':'';
    state.session=null;state.displayedId=null;state.lastAnswer=null;state.correction=null;
  }
  await saveLocal();
}
async function restoreFrequencySelection(){
  if(inTrial())return;
  const owner=localKey();
  try{
    const p=await storedFrequency();
    if(owner!==localKey()||inTrial())return;
    if(p)await applyFrequencyProfile(p);
    if(inFrequency()&&state.user&&!state.sheet){
      // Keep the old Google Sheet address available for switching back, without
      // loading its cards or overwriting the active frequency dictionary.
      try{
        const rows=await api('/rest/v1/user_settings?user_id=eq.'+encodeURIComponent(state.user.id)+'&select=sheet_url,sheet_range');
        if(owner===localKey()&&rows?.[0]?.sheet_url){
          checkedSheet(rows[0].sheet_url);
          state.sheet=rows[0].sheet_url;state.range=rows[0].sheet_range||'';await saveLocal();
        }
      }catch(e){console.warn('Saved Google Sheet lookup:',e);}
    }
  }catch(e){
    // Missing optional migration must not break existing Google Sheet users.
    if(inFrequency())frequencyNotice('Синхронизация словаря недоступна. Сохранёнными словами можно заниматься.');
    console.warn('Frequency profile unavailable:',e);
  }
}
async function importFrequencyBackup(incoming){
  const backup=validateFrequencyProfile(incoming);
  const activate=!state.words.length&&!state.sheet&&!state.frequency?.cards?.length;
  const result=await mutateFrequency(p=>({profile:mergeFrequencyBackup(p,backup,{activate})}));
  await applyFrequencyProfile(result.profile);
}
async function refreshFrequency({kind='auto',manualRefresh=false}={}){
  if(!inFrequency()||frequencyBusy||readingSheet||switchingTrial)return;
  frequencyBusy=true;renderFrequencyProgress();
  const owner=localKey();let switchedToSheet=false;
  try{
    // A fresh read is needed on each device. The atomic mutation below performs
    // its own read too, then retries against the latest revision if necessary.
    const stored=await storedFrequency();
    if(owner!==localKey()||inTrial())return;
    if(state.user&&!stored)throw Error('Облачный словарь не найден. Сначала проверь синхронизацию.');
    const latest=stored||state.frequency;
    if(latest.source!=='frequency'){
      await applyFrequencyProfile(latest);switchedToSheet=true;
      renderSettings();beginNew();renderWords();renderHistory();
      frequencyNotice('На другом устройстве выбрана Google Таблица.');
      return;
    }
    const now=localDayKey(Date.now());
    if(kind==='auto'&&!manualRefresh&&(latest.mode!=='auto'||latest.regularDay>=now)&&latest.catalogVersions?.[latest.catalogId]===catalogInfo(latest.catalogId)?.version){
      await applyFrequencyProfile(latest);
      renderStudy();renderWords();renderHistory();
      if(manualRefresh)note('history-refresh-message','Частотный словарь синхронизирован.');
      return;
    }
    const catalog=await loadFrequencyCatalog(latest.catalogId);
    if(owner!==localKey()||inTrial())return;
    const result=await mutateFrequency(p=>{
      if(p.source!=='frequency'||p.catalogId!==catalog.id)return {profile:p,added:[],reason:'changed'};
      return prepareBatch(p,catalog,{day:now,kind,existingWords:state.sheetWords||[]});
    });
    if(owner!==localKey()||inTrial())return;
    await applyFrequencyProfile(result.profile);
    if(inFrequency()&&!state.session&&state.studyMode==='repeat'&&!state.words.some(w=>flagActive(w.id,'repeat')))setStudyMode('normal');
    renderStudy();renderWords();renderHistory();
    const remaining=inFrequency()?candidates(result.profile,catalog,state.sheetWords||[]).length:0;
    const message=result.reason==='changed'?'Настройки словаря изменились на другом устройстве.':
      result.reason==='daily-first'?'Сначала добавь дневную порцию.':
      result.added?.length?'Добавлено '+result.added.length+' '+plural(result.added.length,'слово','слова','слов')+'. В пуле осталось '+remaining+'.':
      remaining===0?'Все доступные слова из этого пула уже добавлены.':
      result.reason==='manual'?'Автодобавление отключено.':'Дневная порция уже добавлена.';
    frequencyNotice(message);
    if(manualRefresh)note('history-refresh-message',message);
    if(state.user&&result.added?.length){
      try{await syncVocabularyAdditions(result.added.map(w=>({wordId:w.id,addedOn:w.addedOn})));state.wordAdditionSyncError=false;}
      catch(e){state.wordAdditionSyncError=true;console.warn('Frequency additions history:',e);}
    }
  }catch(e){
    if(owner===localKey()){frequencyNotice('Не удалось подтвердить пополнение: '+e.message+' Сохранённые слова доступны.');if(manualRefresh)note('history-refresh-message','Пополнение не подтверждено.');}
  }finally{frequencyBusy=false;renderFrequencyProgress();
    if(switchedToSheet&&owner===localKey()&&state.sheet&&!state.words.length)void refreshSheet();
  }
}
async function selectFrequency(){
  if(frequencyBusy||readingSheet||switchingTrial||cloudLoading)return;
  const desired={source:'frequency',catalogId:$('frequency-catalog').value,
    mode:document.querySelector('input[name=frequency-mode]:checked').value,dailyCount:$('frequency-count').value};
  try{dailyAmount(desired.dailyCount);}catch(e){frequencyNotice(e.message);return;}
  const wasTrial=inTrial();if(wasTrial)await exitTrial({skipAuto:true});
  if(frequencyBusy||readingSheet||switchingTrial)return;
  const owner=localKey(),wasFrequency=inFrequency();
  frequencyBusy=true;renderFrequencyProgress();
  try{
    await pendingRating;
    const catalog=await loadFrequencyCatalog(desired.catalogId);
    if(owner!==localKey())return;
    const previous=previousSheetWords();
    const result=await mutateFrequency(p=>{
      const profile=configureFrequency(p,{...desired,existingWords:previous});
      return profile.mode==='auto'?prepareBatch(profile,catalog,{day:localDayKey(Date.now()),kind:'auto'}):{profile:refreshCatalogCards(profile,catalog),added:[]};
    });
    if(owner!==localKey())return;
    await applyFrequencyProfile(result.profile);
    if(state.user&&result.added?.length)try{
      await syncVocabularyAdditions(result.added.map(w=>({wordId:w.id,addedOn:w.addedOn})));
    }catch(e){state.wordAdditionSyncError=true;}
    renderSettings();frequencyNotice(result.added?.length?'Добавлено '+result.added.length+' '+plural(result.added.length,'слово','слова','слов')+'.':'Настройки частотного словаря сохранены.');
    $('frequency-provenance').textContent=catalog.description+' Всего доступно: '+catalog.words.length+' слов.';
    if(!wasFrequency){setStudyMode('normal');showPage(state.words.length?'study':'history');window.scrollTo(0,0);}
    else{renderStudy();renderWords();renderHistory();}
  }catch(e){
    if(owner===localKey())frequencyNotice('Не удалось подключить частотный словарь: '+e.message);
  }finally{frequencyBusy=false;renderFrequencyProgress();}
}
async function returnToSheet(){
  if(!inFrequency()||frequencyBusy||readingSheet||switchingTrial||cloudLoading)return;
  frequencyBusy=true;renderFrequencyProgress();
  const owner=localKey();
  try{
    await pendingRating;
    if(owner!==localKey()||inTrial())return;
    const result=await mutateFrequency(p=>({profile:configureFrequency(p,{source:'sheet'})}));
    if(owner!==localKey())return;
    await applyFrequencyProfile(result.profile);
    renderSettings();beginNew();renderWords();renderHistory();
    frequencyNotice('Частотные слова и прогресс сохранены. Можно вернуться к ним в настройках.');
  }catch(e){if(owner===localKey())frequencyNotice('Не удалось сменить словарь: '+e.message);}
  finally{frequencyBusy=false;renderFrequencyProgress();}
  if(owner===localKey()&&!inFrequency()&&state.user&&!state.sheet){
    try{await restoreProfile(api,state,(sheet,range)=>refreshSheet('sheet-message',sheet,range),verifyOldSheet);}catch(e){note('sheet-message',e.message);}
  }else if(owner===localKey()&&!inFrequency()&&state.sheet&&!state.words.length)await refreshSheet();
}
$('go-frequency').onclick=()=>{showPage('settings');$('frequency-panel').scrollIntoView({block:'start'});};
$('go-progress').onclick=()=>showPage('history');
$('frequency-save').onclick=selectFrequency;
$('frequency-return-sheet').onclick=returnToSheet;
$('frequency-add').onclick=()=>void refreshFrequency({kind:$('frequency-add').dataset.kind||'daily'});
window.addEventListener('online',()=>{if(inFrequency())void refreshFrequency({kind:'auto'});});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&inFrequency())void refreshFrequency({kind:'auto'});});

async function enterTrial(){
  if(inTrial()||switchingTrial||frequencyBusy||readingSheet)return;
  if(cloudLoading){note('sheet-message','Дождись синхронизации и повтори попытку.');return;}
  switchingTrial=true;
  const owner=localKey();
  try{
    await pendingRating;await progressSyncQueue;
    if(owner!==localKey()||cloudLoading)return;
    await saveLocal();
    await loadLocal(trialKey());
    state.source='trial';state.sheet='';state.range='';state.chosenSheet=false;
    state.words=trialWords();state.session=null;
    localStorage.setItem(trialMarker(),'1');
    await saveLocal();renderSettings();setStudyMode('normal');beginNew();showPage('study');
  }finally{switchingTrial=false;renderFrequencyProgress();}
}
async function exitTrial({skipAuto=false}={}){
  if(!inTrial()||switchingTrial)return;
  switchingTrial=true;
  try{
    await pendingRating;await saveLocal();
    localStorage.removeItem(trialMarker());
    await loadLocal();
    if(state.user){await restoreFrequencySelection();await loadCloud();}else await restoreFrequencySelection();
    renderSettings();beginNew();
  }finally{switchingTrial=false;renderFrequencyProgress();}
  if(inFrequency()&&!skipAuto)void refreshFrequency({kind:'auto'});
}
// Legacy installations already in trial may resume from their saved marker; no new trial offer.
$('trial-settings').onclick=exitTrial;
$('exit-trial').onclick=exitTrial;
async function readPublicSheet(sheet,locateCell,signal){const urls=[`https://docs.google.com/spreadsheets/d/${sheet.id}/export?format=csv&gid=${sheet.gid}`,`https://docs.google.com/spreadsheets/d/${sheet.id}/gviz/tq?tqx=out%3Acsv&gid=${sheet.gid}`];let last;
  for(const url of urls){try{const r=await fetch(url,{cache:'no-store',signal});if(!r.ok)throw new Error(`HTTP ${r.status}`);const data=await r.text();if(/^\s*<!doctype html|^\s*<html/i.test(data))throw new Error('Google вернул страницу вместо CSV');return toWords(parseCSV(data,{keepEmptyRows:true}),{includeSheetCell:locateCell});}catch(e){last=e;}}
  throw new Error(`Не удалось прочитать таблицу без авторизации: ${last?.message||'ошибка сети'}. Попробуй предоставить доступ по ссылке или подключить Google OAuth.`);
}
async function readPrivateSheet(sheet,locateCell,sheetRange,signal){if(!state.googleToken)throw new Error('Сначала разреши доступ Google.');
  const base=`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheet.id)}`;
  const headers={Authorization:`Bearer ${state.googleToken}`};
  const meta=await fetch(`${base}?fields=sheets.properties`,{headers,signal,cache:'no-store'});if(!meta.ok)throw new Error(`Google Sheets API: ${meta.status}`);
  const data=await meta.json(),pages=data.sheets.map(s=>s.properties);
  const page=(sheetRange?pages.find(p=>p.title===sheetRange):pages.find(p=>String(p.sheetId)===sheet.gid))||pages[0];
  if(!page)throw new Error('В таблице нет листов.');
  const range=`'${page.title.replace(/'/g,"''")}'!A:ZZ`;
  const r=await fetch(`${base}/values/${encodeURIComponent(range)}`,{headers,signal,cache:'no-store'});if(!r.ok)throw new Error(`Нет доступа к данным листа: HTTP ${r.status}`);
  const words=toWords((await r.json()).values||[],{includeSheetCell:locateCell});
  return {words,gid:String(page.sheetId)};
}
async function readSheetWords(sheet,{locateCell=false,sheetRange=state.range,signal}={}){
  try{
    return {words:await readPublicSheet(sheet,locateCell,signal),gid:sheet.gid};
  }catch(error){
    if(state.googleToken)return readPrivateSheet(sheet,locateCell,sheetRange,signal);
    throw error;
  }
}
let readingSheet=false;
async function refreshSheet(messageId='sheet-message',sheet=state.sheet,range=state.range,manual=false){
  if(readingSheet||frequencyBusy)return;
  if(!sheet){note(messageId,'Сначала добавь ссылку на таблицу.');return;}
  note(messageId,'Читаю Google Таблицу…');readingSheet=true;
  const owner=localKey();
  try{
    const {words}=await readSheetWords(checkedSheet(sheet),{sheetRange:range});
    if(owner!==localKey())return;
    const legacy=usesLegacyMap(sheet);
    const previousWords=inFrequency()?state.sheetWords:state.words;
    if(!words.length)throw new Error('В таблице не найдены слова с заполненными русским и испанским переводами.');
    const stable=validateSheet(words,previousWords,legacy);
    if(stable){
      const removed=removedCards(words,previousWords);
      if(removed.length){
        const preview=removed.slice(0,10).map(w=>w.es).join(', ')+(removed.length>10?'…':'');
        if(!window.confirm('Из словаря исчезло карточек: '+removed.length+' ('+preview+'). История и сроки сохранятся. Применить обновление?'))
          throw Error('Обновление отменено. Сохранён прежний словарь.');
      }
    }
    const retainedWords=retainWordIds(words,previousWords);
    const prior=stable&&legacy?previousWords.map(w=>({...w,id:resolveId(w.id)})):previousWords;
    if(stable){
      if(cloudLoading)throw Error("Дождись завершения синхронизации и повтори обновление.");
      if(legacy&&!active(previousWords)){
        const backupKey=localKey()+':before-stable-v1';
        if(!await getLocalRecord(backupKey)){
          await setLocalRecord(backupKey,{words:previousWords,progress:state.progress,history:state.history,
            flags:state.flags,wordAdditions:state.wordAdditions,legacy:state.legacy,sheet:state.sheet,range:state.range,source:state.source});
          if(!await getLocalRecord(backupKey))throw Error('Не удалось проверить резервную копию.');
        }
      }
      if(cloudLoading)throw Error("Синхронизация началась. Повтори обновление позже.");
      if(owner!==localKey())return;
    }
    const migration=stable&&legacy?migrate(state):null;
    if(manual&&state.user){
      try{await writeProfile(api,state.user.id,sheet,range);}
      catch(e){throw Error('Ссылка не сохранена в облаке. Повтори подключение. '+e.message);}
    }
    if(manual&&(inFrequency()||state.frequency)){
      const result=await mutateFrequency(p=>({profile:configureFrequency(p,{source:'sheet'})}));
      if(owner!==localKey())return;state.frequency=result.profile;
    }
    if(owner!==localKey())return;
    if(migration)Object.assign(state,migration);
    if(stable){
      state.lastAnswer=null;state.correction=null;state.displayedId=null;
    }
    const addedIds=state.source==='sheet'&&state.words.length?newlySeenWordIds(prior,retainedWords,state.wordAdditions):[];
    const addedOn=localDayKey(Date.now());
    if(addedIds.length)state.wordAdditions=mergeWordAdditionMaps(state.wordAdditions,{[addedOn]:addedIds});
    state.sheet=sheet;state.range=range;state.chosenSheet=true;
    state.words=retainedWords;state.source='sheet';state.sheetWords=[];await migrateLocalWordState();state.session=null;await saveLocal();
    if(state.user&&addedIds.length)try{await syncVocabularyAdditions(addedIds.map(wordId=>({wordId,addedOn})));state.wordAdditionSyncError=false;}catch(error){state.wordAdditionSyncError=true;console.warn('Vocabulary additions sync failed:',error);}
    if(owner!==localKey())return;
    renderSettings();
    if(state.user&&(manual||messageId==='history-refresh-message'))await loadCloud();
    note(messageId,`Загружено ${words.length} слов. Прогресс сохранён.`);renderStudy();
  }catch(e){if(owner===localKey()){startupFailed("Не удалось загрузить словарь.");renderSettings();note(messageId,e.message);}}
  finally{readingSheet=false;renderFrequencyProgress();}
}
// Startup checks append new cards and refresh examples of unchanged cards. Manual refresh remains available for word edits and removals.
async function scanConnectedSheet(){
  if(readingSheet||inTrial()||state.source!=='sheet'||!state.sheet||!state.words.length)return;
  const owner=localKey(),sheet=state.sheet,range=state.range;
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),6000);
  readingSheet=true;
  try{
    const {words}=await readSheetWords(checkedSheet(sheet),{sheetRange:range,signal:controller.signal});
    if(owner!==localKey()||state.sheet!==sheet||state.range!==range||state.source!=='sheet'||switchingTrial)return;
    const additions=planSheetAdditions(words,state.words,usesLegacyMap(sheet));
    const updated=refreshSheetExamples(words,state.words);
    if(!additions.length&&!updated.changed)return;
    const addedIds=newlySeenWordIds(state.words,additions,state.wordAdditions);
    state.words=additions.length?[...updated.words,...additions]:updated.words;
    if(state.session&&additions.length){
      const ids=additions.map(word=>word.id);
      state.session.pool.push(...ids);
      if(state.studyMode==='normal'){
        state.session.words.push(...ids);
        state.session.queue.push(...ids);
      }
    }
    const addedOn=localDayKey(Date.now());
    if(addedIds.length)state.wordAdditions=mergeWordAdditionMaps(state.wordAdditions,{[addedOn]:addedIds});
    await saveLocal();
    if(owner!==localKey())return;
    renderStudy();renderHistory();renderWords();
    if(state.user&&addedIds.length){
      try{await syncVocabularyAdditions(addedIds.map(wordId=>({wordId,addedOn})));state.wordAdditionSyncError=false;}
      catch(error){state.wordAdditionSyncError=true;console.warn('Vocabulary additions sync failed:',error);}
    }
  }catch(error){
    // Keep the cached dictionary available when offline or when Google requires authorization.
    console.warn('Automatic dictionary check skipped:',error);
  }finally{clearTimeout(timeout);readingSheet=false;renderFrequencyProgress();}
}
$('save-sheet').onclick=async()=>{
  const sheet=$('sheet-url').value.trim(),range=sheet===state.sheet?state.range:'';
  if(inTrial()){
    try{checkedSheet(sheet);}catch(e){note('sheet-message',e.message);return;}
    await exitTrial();
  }
  await refreshSheet('sheet-message',sheet,range,true);
};
 $('history-refresh').onclick=async()=>{if(inFrequency())await refreshFrequency({kind:'auto',manualRefresh:true});else if(!inTrial())await refreshSheet('history-refresh-message');renderHistory();};

function authorizeGoogle(){if(!cfg.googleOAuthClientId){note('sheet-message','В config.js нужен googleOAuthClientId.');return;}
  if(!window.google?.accounts?.oauth2){note('sheet-message','Не удалось загрузить Google Identity Services.');return;}
  const client=window.google.accounts.oauth2.initTokenClient({client_id:cfg.googleOAuthClientId,scope:'https://www.googleapis.com/auth/spreadsheets.readonly',callback:(res)=>{if(res.error){note('sheet-message',res.error);return;}state.googleToken=res.access_token;note('sheet-message','Доступ разрешён.');void scanConnectedSheet();}});client.requestAccessToken({prompt:'consent'});
}
$('google-sheet-auth').onclick=authorizeGoogle;
function download(name,data){const blob=new Blob([data],{type:'application/json;charset=utf-8'});const u=URL.createObjectURL(blob);const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),500);}
$('export-data').onclick=()=>download(inTrial()?'slova-trial100-progress.json':'slova-progress.json',JSON.stringify({version:1,scope:inTrial()?'trial100':'personal',progress:state.progress,history:state.history,legacy:state.legacy,flags:state.flags,wordAdditions:state.wordAdditions,sheet:state.sheet,range:state.range,...(!inTrial()&&state.frequency?{frequency:state.frequency}:{})},null,2));
$('import-data').onchange=async e=>{const f=e.target.files?.[0];if(!f)return;try{const data=JSON.parse(await f.text());if((data.scope||'personal')!==(inTrial()?'trial100':'personal'))throw new Error('Резервная копия относится к другому словарю.');if(data.version!==1||typeof data.progress!=='object'||!data.progress||Array.isArray(data.progress))throw new Error('Неподдерживаемый формат.');state.progress=mergeReviewMaps(state.progress,data.progress);state.history=mergeHistoryEvents(state.history,Array.isArray(data.history)?data.history:[]);state.flags=mergeFlagMaps(state.flags,data.flags);state.wordAdditions=mergeWordAdditionMaps(state.wordAdditions,data.wordAdditions);if(!inTrial()&&data.frequency)await importFrequencyBackup(data.frequency);await migrateLocalWordState();state.legacy=data.legacy||recoverLegacyProgress(state.progress,state.history);await saveLocal();beginNew();note('import-message','Прогресс импортирован локально.');if(state.user)await syncAll();}catch(err){note('import-message',`Ошибка импорта: ${err.message}`);}e.target.value='';};
// Supabase Auth + REST. Row-level security in schema.sql protects each user's rows.
async function api(path,options={}) {
  if(!hasBackend)throw new Error('Supabase пока не настроен.');
  const response=await fetch(`${cfg.supabaseUrl.replace(/\/$/,'')}${path}`,{
    ...options,headers:{...jsonHeaders(),...(options.headers||{})}
  });
  return readApiResponse(response);
}
async function verifyOldSheet(sheet,range){
  const {words}=await readSheetWords(checkedSheet(sheet),{sheetRange:range});
  const cachedIds=new Set(state.words.map(word=>word.id));
  if(!words.some(word=>cachedIds.has(word.id)))
    throw Error('Сверь ссылку с сохранённым словарём и подключи таблицу в настройках.');
  validateSheet(words,state.words,usesLegacyMap(sheet));
}
let starting=true, startupError='', pendingLogin=null;
function startupStage(text){
  if(starting)$('startup-status').textContent=text;
}
function startupFailed(text){
  if(starting&&!startupError)startupError=text;
}
async function receiveSession(session){
  const oldUser=state.user?.id;
  // Discard the entire document on logout, including any pending cloud callbacks.
  if(oldUser&&oldUser!==session?.user?.id){
    clearTimeout(refreshTimer);clearTimeout(cloudRetryTimer);
    localStorage.removeItem(KEY+':auth');
    location.reload();return;
  }
  state.supabaseSession=session;state.accessToken=session?.access_token||null;state.user=session?.user||null;
  if(session)localStorage.setItem(`${KEY}:auth`,JSON.stringify(session));else localStorage.removeItem(`${KEY}:auth`);
  $('account-status').textContent=state.user?.email||'Гостевой режим';
  $('account-button').textContent=state.user?'Аккаунт':'Войти';
  $('logout').classList.toggle('hidden',!state.user);
  clearTimeout(refreshTimer);
  if(session?.expires_at)refreshTimer=setTimeout(()=>refreshSession(),Math.max(30000,session.expires_at*1000-Date.now()-60000));
  if(oldUser!==state.user?.id){
    state.googleToken=null;state.postInitialIds=null;state.postShownIds=new Set();
    startupStage("Загружаем словарь…");
    await loadLocal();await migrateLocalWordState();
    if(state.user){
      await restoreVerifiedCloud();await migrateLocalWordState();
      try{
        await restoreFrequencySelection();
        if(!inFrequency())await restoreProfile(api,state,(sheet,range)=>refreshSheet('sheet-message',sheet,range),verifyOldSheet);
      }catch(e){startupFailed('Не удалось проверить настройки словаря.');note('sheet-message','Настройки словаря не синхронизированы. '+e.message);}
      await saveLocal();
      startupStage("Синхронизируем прогресс…");
      await loadCloud();
      if(!starting&&inFrequency())void refreshFrequency({kind:'auto'});
    }
  }
  renderSettings();renderStudy();renderHistory();
}
async function refreshSession(){
  if(!state.supabaseSession?.refresh_token)return;
  try{const r=await api('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:state.supabaseSession.refresh_token})});await receiveSession(r);}
  catch(e){console.warn('Session refresh failed:',e);if(starting)startupFailed('Не удалось восстановить вход.');else await receiveSession(null);}
}
async function restoreAuth(){
  if(!hasBackend)return;
  const hash=pendingLogin||new URLSearchParams(location.hash.slice(1));
  if(hash.has('access_token')){
    const token=hash.get('access_token');
    pendingLogin=hash;
    history.replaceState({},'',location.pathname+location.search);
    try{
      const user=await api('/auth/v1/user',{headers:{Authorization:`Bearer ${token}`}});
      pendingLogin=null;
      await receiveSession({access_token:token,refresh_token:hash.get('refresh_token'),expires_at:Math.floor(Date.now()/1000)+Number(hash.get('expires_in')||3600),user});
    }catch(e){startupFailed('Не удалось завершить вход.');note('login-message',`Вход не завершён: ${e.message}`);}
    return;
  }
  let previous=null;
  try{previous=JSON.parse(localStorage.getItem(`${KEY}:auth`)||'null');}catch{}
  if(previous?.refresh_token){state.supabaseSession=previous;state.accessToken=previous.access_token;
    if((previous.expires_at||0)*1000<Date.now()+60000)await refreshSession();
    else{
      let user;
      try{user=await api('/auth/v1/user');}catch{await refreshSession();return;}
      await receiveSession({...previous,user});
    }
  }
}
$('account-button').onclick=()=>{note('login-message',hasBackend?'':'Синхронизация ещё не настроена.');$('login-dialog').showModal();};
$('google-login').onclick=()=>{
  if(!hasBackend){note('login-message','Синхронизация ещё не настроена.');return;}
  const redirect=location.origin+location.pathname;
  const url=new URL(cfg.supabaseUrl.replace(/\/$/,'')+'/auth/v1/authorize');
  url.searchParams.set('provider','google');url.searchParams.set('redirect_to',redirect);
  location.assign(url.toString());
};
$('send-login').onclick=async()=>{if(!hasBackend)return;const email=$('login-email').value.trim();if(!email)return;
  try{await api('/auth/v1/otp',{method:'POST',body:JSON.stringify({email,create_user:true,options:{email_redirect_to:location.origin+location.pathname}})});note('login-message','Проверь почту: ссылка для входа отправлена.');}catch(e){note('login-message',`Ошибка: ${e.message}`);}};
$('logout').onclick=async()=>{try{await api('/auth/v1/logout',{method:'POST'});}catch{}await receiveSession(null);$('login-dialog').close();};
const validReview=(x)=>x&&typeof x==='object'&&Number.isFinite(x.updated);
function eventUUID(x){
  // Event keys are deterministic across devices; no duplicate history after re-sync.
  const value=`${x.originalId||x.id}|${x.at}|${x.rating}|${Boolean(x.extra)}`;
  let a=2166136261,b=2166136261,c=2166136261,d=2166136261;
  for(let i=0;i<value.length;i++){const code=value.charCodeAt(i);a=Math.imul(a^code,16777619);b=Math.imul(b^(code+i),16777619);c=Math.imul(c^(code*31),16777619);d=Math.imul(d^(code+97),16777619);}
  const hex=v=>(v>>>0).toString(16).padStart(8,'0');
  const full=hex(a)+hex(b)+hex(c)+hex(d);
  return `${full.slice(0,8)}-${full.slice(8,12)}-4${full.slice(13,16)}-a${full.slice(17,20)}-${full.slice(20,32)}`;
}
async function migrateLocalWordState(){
  if(inFrequency()||!usesLegacyMap(state.sheet))return false;
  if(active(state.words)){
    Object.assign(state,migrate(state));
    return true;
  }
  const migrated=remapLegacyMasteredFlags(state.flags,state.words);
  if(!migrated.changed)return false;
  state.flags=migrated.flags;await saveLocal();
  return true;
}
async function syncVocabularyAdditions(items){
 if(!state.user||!items.length)return;
 for(let i=0;i<items.length;i+=100){
  const rows=items.slice(i,i+100).map(({wordId,addedOn})=>({user_id:state.user.id,word_id:wordId,added_on:addedOn}));
  await api('/rest/v1/vocabulary_additions?on_conflict=user_id,word_id',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates'},body:JSON.stringify(rows)});
 }
}
function vocabularyAdditionsFromRows(rows){
 const map={};
 for(const row of rows||[])if(typeof row.word_id==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(row.added_on))(map[row.added_on]??=[]).push(row.word_id);
 return mergeWordAdditionMaps(map);
}
function vocabularyAdditionItems(map){
 return Object.entries(map||{}).flatMap(([addedOn,ids])=>(ids||[]).map(wordId=>({wordId,addedOn})));
}
async function loadCloud({throwOnError=false}={}){
  if(!state.user||inTrial())return;
  if(cloudLoading){if(throwOnError)throw new Error('Синхронизация уже выполняется.');return;}
  cloudLoading=true;
  try{
    const uid=encodeURIComponent(state.user.id);
    // Independent reads. Keep optional failures isolated and merge in the original order.
    const [rows,events,[flagRowsResult,additionRowsResult]]=await Promise.all([
      readAllRows(api,`/rest/v1/word_progress?user_id=eq.${uid}&select=word_id,state&order=word_id.asc`),
      readAllRows(api,`/rest/v1/review_history?user_id=eq.${uid}&select=event_id,word_id,rating,answered_at,extra&order=answered_at.asc,event_id.asc`),
      Promise.allSettled([
        readAllRows(api,`/rest/v1/word_flags?user_id=eq.${uid}&select=word_id,flag,enabled,updated_at,ru,es&order=word_id.asc,flag.asc`),
        readAllRows(api,`/rest/v1/vocabulary_additions?user_id=eq.${uid}&select=word_id,added_on&order=added_on.asc,word_id.asc`)
      ])
    ]);
    const cloudEventIds=new Set((events||[]).map(event=>event.event_id));
    const stable=active(state.words);
    const legacy=!inFrequency()&&usesLegacyMap(state.sheet);
    const target=id=>stable&&legacy?resolveId(id):id;
    const localNewer={};
    for(const row of rows||[]){
      const id=target(row.word_id),local=state.progress[id];
      if(!validReview(row.state)||!Number.isFinite(row.state.due))throw Error('Некорректный срок '+id);
      if(!validReview(local)||row.state.updated>local.updated)state.progress[id]=row.state;
    }
    const remoteUpdated=new Map();
    for(const row of rows||[]){
      const id=target(row.word_id);
      remoteUpdated.set(id,Math.max(remoteUpdated.get(id)||0,row.state.updated));
    }
    for(const [id,v] of Object.entries(state.progress))
      if(v.updated>(remoteUpdated.get(id)||0))localNewer[id]=v;
    const seen=new Set(state.history.map(eventUUID));
    for(const e of events||[]){const entry={id:target(e.word_id),originalId:e.word_id,at:Date.parse(e.answered_at),rating:e.rating,extra:e.extra};if(Number.isFinite(entry.at)&&!seen.has(eventUUID(entry))){state.history.push(entry);seen.add(eventUUID(entry));}
      cloudEventIds.add(eventUUID(entry));}
    try{if(flagRowsResult.status==="rejected")throw flagRowsResult.reason;
      const flagRows=flagRowsResult.value;const remoteFlags={},legacyFlagUpdates=[];for(const r of flagRows||[]){const id=stable?target(r.word_id):legacy&&r.flag==='mastered'?(legacyWordTargetId(r.word_id,state.words)||r.word_id):r.word_id,word=state.words.find(candidate=>candidate.id===id);remoteFlags[id]??={snapshot:word?{id,ru:word.ru,es:word.es,sheetRow:word.sheetRow}:{id,ru:r.ru,es:r.es}};if(!remoteFlags[id][r.flag]||Date.parse(r.updated_at)>remoteFlags[id][r.flag].at)remoteFlags[id][r.flag]={enabled:r.enabled,at:Date.parse(r.updated_at)||0};if(!stable&&id!==r.word_id)legacyFlagUpdates.push([id,r.flag]);}const flagUpdates=[...legacyFlagUpdates];for(const [id,tags] of Object.entries(state.flags))for(const tag of ['fix','repeat','mastered'])if(tags?.[tag]&&tags[tag].at>(remoteFlags[id]?.[tag]?.at||0))flagUpdates.push([id,tag]);state.flags=mergeFlagMaps(state.flags,remoteFlags);updateFlagCounts();if(state.session?.words?.some(id=>flagActive(id,'mastered'))){state.session=null;state.displayedId=null;}for(const [id,tag] of flagUpdates)await pushFlag(id,tag);}catch(e){console.warn('Word flags unavailable; run migration SQL',e);$('study-notice').textContent='Синхронизация отметок пока не настроена: требуется word-flags-migration.sql';$('study-notice').classList.remove('hidden');}
    try{
      if(additionRowsResult.status==="rejected")throw additionRowsResult.reason;
      const additionRows=additionRowsResult.value;
      const remoteAdditions=vocabularyAdditionsFromRows(additionRows.map(r=>({...r,word_id:target(r.word_id)})));
      const mergedAdditions=mergeWordAdditionMaps(remoteAdditions,state.wordAdditions);
      const remoteKeys=new Set(vocabularyAdditionItems(remoteAdditions).map(item=>`${item.addedOn}|${item.wordId}`));
      const pending=vocabularyAdditionItems(state.wordAdditions).filter(item=>!remoteKeys.has(`${item.addedOn}|${item.wordId}`));
      state.wordAdditions=mergedAdditions;
      await syncVocabularyAdditions(pending);
      state.wordAdditionSyncError=false;
    }catch(error){state.wordAdditionSyncError=true;console.warn('Vocabulary additions unavailable; apply vocabulary-additions-migration.sql',error);}
    state.history.sort((a,b)=>a.at-b.at);
    // The complete local journal is a durable outbox: repair all attempts that
    // never reached Supabase, including failures from older app versions.
    const unsent=missingCloudEvents(state.history,cloudEventIds,eventUUID);
    await saveVerifiedCloud();
    await saveLocal();if(!state.session)renderStudy();else renderStats();renderHistory();
    for(const id of Object.keys(localNewer))localNewer[id]=state.progress[id];
    await syncEntries(localNewer,unsent);
    await saveVerifiedCloud();
    needsCloudRepair=false;
    if(cloudRetryTimer!==null){clearTimeout(cloudRetryTimer);cloudRetryTimer=null;}
    if($('study-notice').textContent.includes('повторная отправка')||$('study-notice').textContent.startsWith('Облачная синхронизация недоступна'))$('study-notice').classList.add('hidden');
  }catch(e){startupFailed('Не удалось синхронизировать прогресс.');console.warn('Cloud load failed:',e);
    markCloudRepairNeeded(`Облачная синхронизация недоступна: ${e.message}. Локальные ответы сохранены; повторная отправка запланирована.`);
    if(throwOnError)throw e;
  }finally{cloudLoading=false;}
}
async function pushFlag(id,tag){if(!state.user||inTrial()||!state.flags[id]?.[tag])return;const f=state.flags[id][tag],w=flagWord(id)||{ru:'',es:''};const latest=await api(`/rest/v1/word_flags?user_id=eq.${encodeURIComponent(state.user.id)}&word_id=eq.${encodeURIComponent(id)}&flag=eq.${tag}&select=enabled,updated_at,ru,es`);if(latest?.[0]&&Date.parse(latest[0].updated_at)>f.at){state.flags[id][tag]={enabled:latest[0].enabled,at:Date.parse(latest[0].updated_at)};await saveLocal();updateFlagCounts();return;}await api('/rest/v1/word_flags?on_conflict=user_id,word_id,flag',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:JSON.stringify({user_id:state.user.id,word_id:id,flag:tag,enabled:f.enabled,updated_at:new Date(f.at).toISOString(),ru:w.ru,es:w.es})});}
async function syncFlags(){for(const [id,flags] of Object.entries(state.flags))for(const tag of ['fix','repeat','mastered'])if(flags?.[tag])await pushFlag(id,tag);}
async function syncEntries(progress,events){
  if(!state.user||inTrial())return;
  const uid=state.user.id;
  for(const [id,data] of Object.entries(progress)){
    if(!validReview(data))continue;
    await api('/rest/v1/word_progress?on_conflict=user_id,word_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:JSON.stringify({user_id:uid,word_id:id,state:data})});
  }
  for(let i=0;i<events.length;i+=100){
    const batch=events.slice(i,i+100).filter(x=>Number.isFinite(x.at)&&['easy','hard','again'].includes(x.rating)).map(x=>({user_id:uid,event_id:eventUUID(x),word_id:x.originalId||x.id,rating:x.rating,answered_at:new Date(x.at).toISOString(),extra:!!x.extra}));
    if(batch.length)await api('/rest/v1/review_history?on_conflict=user_id,event_id',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates'},body:JSON.stringify(batch)});
  }
}

async function syncProgress(id){
  if(!state.user||inTrial())return;
  try{await syncEntries(state.progress[id]?{[id]:state.progress[id]}:{},state.history.slice(-1));await saveVerifiedCloud();}
  catch(e){console.warn('Cloud sync failed:',e);$('study-notice').textContent='Облачная запись временно недоступна. Локальная копия сохранена.';$('study-notice').classList.remove('hidden');}
}
async function syncAll(){
  if(!state.user||inTrial())return;
  // Always merge cloud before importing older backups; never overwrite newer values.
  try{await loadCloud({throwOnError:true});await syncFlags();await saveVerifiedCloud();note('import-message','Прогресс и история синхронизированы с облаком.');}
  catch(e){note('import-message',`Локальный импорт сохранён, ошибка синхронизации: ${e.message}`);}
}
async function init(){
  const shell=document.querySelector('.shell');
  const showApp=()=>{
    $('startup').hidden=true;
    shell.classList.remove('starting');
    shell.querySelector('.tabs').inert=false;
  };
  try{
    if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(console.warn);

    if(hasBackend){
      startupStage('Проверяем вход…');
      await restoreAuth();
      if(startupError&&!state.user)return;
    }
    if(!state.user){
      await loadLocal();await migrateLocalWordState();await restoreFrequencySelection();renderSettings();
    }
    updateFlagCounts();
    if(localStorage.getItem(trialMarker())==='1')await enterTrial();
    if(inTrial())return;
    if(inFrequency()&&!state.words.some(w=>flagActive(w.id,'repeat')))setStudyMode('normal');
    else if(state.studyMode==='repeat')renderStudy();
    else setStudyMode('repeat');
  }catch(error){
    console.warn('Startup failed',error);
    startupFailed('Не удалось открыть приложение.');
  }finally{
    starting=false;
    if(!startupError){showApp();if(inFrequency())void refreshFrequency({kind:'auto'});else void scanConnectedSheet();}
    else{
      $('startup').classList.remove('busy');
      $('startup-status').textContent=startupError;
      $('startup-retry').hidden=false;
      $('startup-retry').onclick=()=>{
        if(!pendingLogin)return location.reload();
        starting=true;
        startupError='';
        $('startup-retry').hidden=true;
        $('startup-login').hidden=true;
        $('startup').classList.add('busy');
        init();
      };
      if(state.user&&state.words.length){
        $('startup-local').hidden=false;
        $('startup-local').onclick=showApp;
      }else if(!state.user&&hasBackend){
        $('startup-login').hidden=false;
        $('startup-login').onclick=()=>$('login-dialog').showModal();
      }
    }
  }
}
init();
