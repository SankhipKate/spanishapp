import test from 'node:test';import assert from 'node:assert/strict';
import {parseCSV,toWords,recordRating,createSession,nextInSession,rateInSession,continueRetriesInMain,continueRetriesInPost,parseSheetUrl,dueCounts,learnedWordCount,nextModeAfterTraining,compareLetters,retainWordIds} from './engine.mjs';
test('quoted commas and line breaks in CSV',()=>{const rows=parseCSV('Русский,Испанский\n"красивый, милый","lindo, bonito"\n"строка\n2",casa');assert.equal(rows[1][0],'красивый, милый');assert.equal(rows[2][0],'строка\n2');});
test('header mapping and persistent IDs',()=>{const words=toWords([['ES','ID','RU'],['casa','one','дом']]);assert.deepEqual(words,[{id:'id:one',ru:'дом',es:'casa',sheetRow:2}]);});
test('mastered marks count as learned without creating review progress',()=>{
 const words=toWords([['ES','RU'],['casa','дом'],['hola','привет'],['perro','собака']]);
 const progress={[words[0].id]:recordRating(null,'easy',1000)};
 const flags={[words[1].id]:{mastered:{enabled:true,at:1200}},[words[2].id]:{mastered:{enabled:false,at:1300}}};
 assert.equal(learnedWordCount(words,progress,flags),2);
 assert.equal(progress[words[1].id],undefined);
});
test('finishing special words automatically starts main training unless blocked',()=>{
 assert.equal(nextModeAfterTraining('repeat',false),'normal');
 assert.equal(nextModeAfterTraining('repeat',true),null);
 assert.equal(nextModeAfterTraining('normal',false),null);
});
test('a special miss returns in Specials when five unique special cards remain',()=>{
 const words='ABCDEFGHIJ'.split('').map(id=>({id,ru:id,es:id}));
 const session=createSession(words.slice(0,6),{},1000,false,()=>0.999,{mode:'repeat',poolWords:words});
 assert.equal(nextInSession(session),'A');rateInSession(session,'again');
 for(const expected of ['B','C','D','E','F']){
  assert.equal(nextInSession(session),expected);rateInSession(session,'easy');
 }
 assert.equal(nextInSession(session),'A');
 assert.equal(session.mode,'repeat');
 assert.equal(session.transitionToMain,undefined);
});
test('a special miss transfers to Main when fewer than five unique special cards remain',()=>{
 const words='ABCDEFGHIJ'.split('').map(id=>({id,ru:id,es:id}));
 const session=createSession(words.slice(0,5),{},1000,false,()=>0.999,{mode:'repeat',poolWords:words});
 assert.equal(nextInSession(session),'A');rateInSession(session,'again');
 for(const expected of ['B','C','D','E']){
  assert.equal(nextInSession(session),expected);rateInSession(session,'easy');
 }
 assert.equal(nextInSession(session),null);
 assert.equal(session.transitionToMain,true);
 const main=continueRetriesInMain(session,words,{},1000,()=>0.999);
 assert.equal(main.mode,'normal');
 assert.deepEqual(main.retry[0],{id:'A',seen:['B','C','D','E']});
 const fifth=nextInSession(main);
 assert.equal(fifth,'F');
 rateInSession(main,'easy');
 assert.equal(nextInSession(main),'A');
});
test('translation correction keeps original progress ID',()=>{
 const previous=toWords([['ES','RU'],['casa','дом'],['perro','собака']]);
 const updated=toWords([['ES','RU'],['casa','дом, жилище'],['perro','собака'],['gato','кот']]);
 const result=retainWordIds(updated,previous);
 assert.equal(result[0].id,previous[0].id);
 assert.equal(result[0].ru,'дом, жилище');
 assert.equal(result[1].id,previous[1].id);
 assert.equal(result[2].id,updated[2].id);
 assert.equal(dueCounts(result,{[previous[0].id]:recordRating(null,'easy',1000)}).new,2);
});
test('unique Spanish word keeps its ID after translation edit and row shifts',()=>{
 const previous=toWords([['ES','RU'],['buenos días','доброе утро'],['casa','дом']]);
 const updated=toWords([['ES','RU'],['casa','дом'],['buenos días','доброе утро, здравствуйте']]);
 const result=retainWordIds(updated,previous);
 assert.equal(result[1].id,previous[0].id);
 assert.equal(result[1].ru,'доброе утро, здравствуйте');
});
test('duplicate Spanish words are not silently conflated',()=>{
 const previous=toWords([['ES','RU'],['banco','банк'],['banco','скамейка']]);
 const updated=toWords([['ES','RU'],['banco','финансовый банк'],['banco','скамейка']]);
 const result=retainWordIds(updated,previous);
 assert.equal(result[0].id,previous[0].id);
 assert.equal(result[1].id,previous[1].id);
 assert.notEqual(result[0].id,result[1].id);
});
test('translation edits retain IDs for duplicate Spanish rows by sheet row',()=>{
 const previous=toWords([['ES','RU'],['acá','убрать'],['acá','сюда']]);
 const updated=toWords([['ES','RU'],['acá','сюда, здесь'],['acá','сюда']]);
 const result=retainWordIds(updated,previous);
 assert.deepEqual(result.map(word=>word.id),previous.map(word=>word.id));
 assert.equal(result[0].ru,'сюда, здесь');
 assert.equal(result[1].ru,'сюда');
});
test('explicit stable IDs remain authoritative',()=>{
 const previous=toWords([['ES','ID','RU'],['casa','one','дом']]);
 const updated=toWords([['ES','ID','RU'],['casa','two','дом, жилище']]);
 assert.equal(retainWordIds(updated,previous)[0].id,'id:two');
});
test('Google sheet URL recognizes gid in fragment' ,()=>assert.equal(parseSheetUrl('https://docs.google.com/spreadsheets/d/abc_123/edit#gid=456').gid,'456'));
test('missed word returns after five other answers, including a second miss',()=>{
 const words=['A','B','C','D','E','F','G','H','I','J','K','L'].map(id=>({id,ru:id,es:id}));const q=createSession(words,{},1000,false,()=>0.999);
 assert.equal(nextInSession(q),'A');rateInSession(q,'again');
 for(let i=0;i<5;i++){assert.equal(nextInSession(q),words[i+1].id);rateInSession(q,'easy');}
 assert.equal(nextInSession(q),'A');rateInSession(q,'again');
 for(let i=0;i<5;i++){assert.equal(nextInSession(q),words[i+6].id);rateInSession(q,'easy');}
 assert.equal(nextInSession(q),'A');rateInSession(q,'hard');assert.equal(nextInSession(q),'L');
});
test('hard and easy have distinct intervals; again is due now',()=>{const now=100000;const hard=recordRating(null,'hard',now),easy=recordRating(null,'easy',now),again=recordRating(null,'again',now);assert.ok(hard.due<easy.due);assert.equal(again.due,now);assert.equal(dueCounts([{id:'a',ru:'a',es:'a'}],{a:again},now).due,1);});
test('postpractice selects only hard and again, and hard/easy do not change schedule',()=>{
 const words=['A','B'].map(id=>({id}));
 const s=createSession(words,{},1000,false,()=>0.999,{mode:'post',poolWords:words});
 assert.equal(nextInSession(s),'A');const r=rateInSession(s,'easy');assert.equal(r.extra,true);
 assert.equal(nextInSession(s),'B');rateInSession(s,'easy');assert.equal(nextInSession(s),null);
});
test('short special list transfers unfinished retry to Main without repeating Special cards',()=>{
 const words=['A','B','C','D','E','F','G'].map(id=>({id}));
 const s=createSession(words.slice(0,2),{},1000,false,()=>0.999,{mode:'repeat',poolWords:words});
 assert.equal(nextInSession(s),'A');rateInSession(s,'again');
 assert.equal(nextInSession(s),'B');rateInSession(s,'hard');
 assert.equal(nextInSession(s),null);
 assert.equal(s.transitionToMain,true);
 const main=continueRetriesInMain(s,words,{},1000,()=>0.999);
 const fillers=[];
 for(let i=0;i<4;i++){const id=nextInSession(main);fillers.push(id);rateInSession(main,'hard');}
 assert.deepEqual(fillers,['C','D','E','F']);
 assert.equal(nextInSession(main),'A');
});
test('single postpractice missed card is not displayed immediately',()=>{
 const words=['A','B','C','D','E','F'].map(id=>({id}));
 const s=createSession(words.slice(0,1),{},1000,false,()=>0.999,{mode:'post',poolWords:words});
 assert.equal(nextInSession(s),'A');rateInSession(s,'again');
 const seen=[];for(let i=0;i<5;i++){const id=nextInSession(s);seen.push(id);rateInSession(s,'easy');}
 assert.equal(new Set(seen).size,5);assert.equal(nextInSession(s),'A');
});

test('existing Google columns map Spanish A to Russian B and first verb form only',()=>{
 const words=toWords([['Дубликаты','Перевод'],['abrir/abro/abres/abre','открывать'],['a la derecha','справа']]);
 assert.equal(words.length,2);assert.equal(words[0].es,'abrir');assert.equal(words[0].ru,'открывать');assert.equal(words[1].es,'a la derecha');
});
test('fallback for arbitrary two-column header uses A as Spanish',()=>{
 const words=toWords([['Palabra','Meaning'],['vivir/vivo/vivís','жить']]);
 assert.equal(words[0].es,'vivir');assert.equal(words[0].ru,'жить');
});

test('new and due words are randomized independently of their source order',()=>{
 const words=['A','B','C','D','E','F'].map(id=>({id,ru:id,es:id}));
 const progress={A:{due:0},B:{due:0}};
 const s=createSession(words,progress,1000,false,()=>0);
 assert.deepEqual([s.queue[0],s.queue[2]],['B','A']);
 assert.notDeepEqual([s.queue[1],...s.queue.slice(3)],['C','D','E','F']);
 assert.equal(new Set(s.queue).size,words.length);
});

test('letter highlighting ignores accents and marks missing letters',()=>{assert.ok(compareLetters('arbol','árbol').input.every(x=>!x.error));assert.ok(compareLetters('csa','casa').answer.some(x=>x.error));});

import {recoverLegacyProgress} from './engine.mjs';
test('legacy migration retains earliest available last-review days and per-word minimums',()=>{
 const x=recoverLegacyProgress({a:{updated:Date.parse('2026-10-26T10:00:00Z'),lastRating:'hard'},b:{updated:Date.parse('2026-10-27T10:00:00Z'),lastRating:'easy'}});
 assert.equal(x.minimumAnswers,2);
 assert.equal(x.ratings.hard,1);
 assert.equal(x.days.length,2);
});
test('migration excludes already logged latest event',()=>{
 const at=Date.parse('2026-10-26T10:00:00Z');
 const x=recoverLegacyProgress({a:{updated:at,lastRating:'easy'},b:{updated:at+10,lastRating:'hard'}},[{id:'a',at,rating:'easy'}]);
 assert.equal(x.words,1);
});

import {isDueOnCalendarDay,scheduledReviews} from './engine.mjs';
test('scheduled later today is visible and in the training queue now',()=>{
 const now=new Date(2026,9,27,9,0).getTime();
 const later=new Date(2026,9,27,22,0).getTime();
 const words=[{id:'hard',ru:'трудно',es:'difícil'}], progress={hard:{due:later}};
 assert.equal(isDueOnCalendarDay(later,now),true);
 assert.equal(dueCounts(words,progress,now).due,1);
 assert.equal(scheduledReviews(words,progress,now).today,1);
 assert.equal(createSession(words,progress,now,false).queue[0],'hard');
});
test('overdue entries are included in due counters and today listing',()=>{
 const now=new Date(2026,9,27,13,0).getTime();
 const yesterday=new Date(2026,9,26,23,50).getTime();
 const tomorrow=new Date(2026,9,28,1,0).getTime();
 const words=['old','future'].map(id=>({id}));
 const progress={old:{due:yesterday},future:{due:tomorrow}};
 const v=scheduledReviews(words,progress,now);
 assert.equal(v.overdue,1);assert.equal(v.today,0);
 assert.equal(v.dates.length,1);assert.equal(dueCounts(words,progress,now).due,1);
});


test('headerless spreadsheet includes first word and first two columns',()=>{
 const words=toWords([['a la derecha','справа'],['abrir/abro/abres','открывать'],['actor','актёр']]);
 assert.equal(words.length,3);
 assert.deepEqual(words.map(w=>w.es),['a la derecha','abrir','actor']);
 assert.equal(words[0].ru,'справа');
});

import {todayTrainingStats} from './engine.mjs';
test("todayTrainingStats counts all today’s answers and each word’s latest rating",()=>{
 const now=new Date(2026,9,27,18,0).getTime();
 const t=(day,h)=>new Date(2026,9,day,h).getTime();
 const out=todayTrainingStats([
  {id:'a',at:t(26,14),rating:'hard'},
  {id:'a',at:t(27,10),rating:'again'},
  {id:'b',at:t(27,11),rating:'hard'},
  {id:'a',at:t(27,12),rating:'easy'},
  {id:'c',at:t(27,13),rating:'again'}
 ],now);
 assert.deepEqual(out,{shows:4,reviewed:3,again:1,hard:1,easy:1});
});
test('todayTrainingStats ignores old days and invalid entries',()=>{
 const now=new Date(2026,9,27,12).getTime();
 assert.deepEqual(todayTrainingStats([{id:'a',at:new Date(2026,9,26,23).getTime(),rating:'easy'}],now),{shows:0,reviewed:0,again:0,hard:0,easy:0});
});

import {dailyRatingStats,localDayKey} from './engine.mjs';
test('history totals all answers by calendar date and uses each word’s last rating',()=>{
 const at=(day,h)=>new Date(2026,9,day,h).getTime();
 const log=[
  {id:'uno',at:at(27,10),rating:'again'},
  {id:'dos',at:at(27,11),rating:'easy'},
  {id:'uno',at:at(27,12),rating:'easy'},
  {id:'tres',at:at(27,13),rating:'hard'},
  {id:'uno',at:at(28,10),rating:'hard'},
 ];
 const day27=dailyRatingStats(log).get(localDayKey(at(27,18)));
 assert.deepEqual(day27,{shows:4,reviewed:3,again:0,hard:1,easy:2});
 assert.deepEqual(day27,todayTrainingStats(log,at(27,18)));
 assert.deepEqual(dailyRatingStats(log).get(localDayKey(at(28,18))),{shows:1,reviewed:1,again:0,hard:1,easy:0});
});
test('history ignores invalid entries and keeps the latest click on same timestamp',()=>{
 const at=new Date(2026,9,27,18).getTime();
 assert.deepEqual(dailyRatingStats([{id:'a',at,rating:'again'},{id:'a',at,rating:'easy'},{id:'b',at,rating:'invalid'}]).get(localDayKey(at)),{shows:2,reviewed:1,again:0,hard:0,easy:1});
});

test('only the substituted letter is marked in chocolate',()=>{
 const comparison=compareLetters('chokolate','chocolate');
 assert.deepEqual(comparison.answer.filter(x=>x.error).map(x=>x.char),['c']);
 assert.deepEqual(comparison.input.filter(x=>x.error).map(x=>x.char),['k']);
});
test('diacritics alone do not mark spelling errors',()=>{
 const comparison=compareLetters('detras','detrás');
 assert.equal(comparison.answer.filter(x=>x.error).length,0);
});

test('Main continues a two-card gap with three distinct Postpractice cards',()=>{
 const pool=Array.from('ABCDEF',id=>({id}));
 const progress=Object.fromEntries(['D','E','F'].map(id=>[id,{due:1e10,lastRating:'hard'}]));
 const main=createSession(pool,progress,1000,false,()=>.999);
 for(const id of 'ABC'){
   assert.equal(nextInSession(main,true),id);
   rateInSession(main,id==='A'?'again':'easy');
 }
 progress.A={due:1000,lastRating:'again'};
 assert.equal(nextInSession(main,true),null);
 assert.equal(main.transitionToPost,true);
 const post=continueRetriesInPost(main,pool,progress,1000,()=>.999);
 assert.deepEqual(post.words,['A','D','E','F']);
 for(const id of 'DEF'){
   assert.equal(nextInSession(post),id);
   assert.equal(rateInSession(post,'easy').filler,false);
 }
 assert.equal(nextInSession(post),'A');
 assert.deepEqual(main.retry[0].seen,['B','C']);
});

test('a Special miss without a saved rating survives Main and Postpractice',()=>{
 const pool=Array.from('ABCDEF',id=>({id}));
 const special=createSession(pool.slice(0,1),{},1000,false,Math.random,{mode:'repeat'});
 nextInSession(special);rateInSession(special,'again');
 const progress=Object.fromEntries(pool.map(w=>[w.id,{due:1e10,lastRating:'easy'}]));
 const main=continueRetriesInMain(special,pool,progress,1000);
 assert.equal(nextInSession(main,true),null);
 const post=continueRetriesInPost(main,pool,progress,1000);
 const seen=new Set();
 for(let i=0;i<5;i++){
   seen.add(nextInSession(post));assert.equal(rateInSession(post,'easy').filler,true);
 }
 assert.equal(seen.size,5);assert.equal(seen.has('A'),false);
 assert.equal(nextInSession(post),'A');
});

test('stop setting keeps Main fillers and tiny dictionaries stop safely',()=>{
 const pool=Array.from('AB',id=>({id}));
 const main=createSession(pool.slice(0,1),{},1000,false,Math.random,{poolWords:pool});
 nextInSession(main);rateInSession(main,'again');
 assert.equal(nextInSession(main,false),'B');rateInSession(main,'easy');
 assert.equal(nextInSession(main,true),null);
 const post=continueRetriesInPost(main,pool,{},1000);
 assert.equal(nextInSession(post),null);
 assert.equal(post.blocked,true);
});

test('multiple pending misses keep separate gaps on transition',()=>{
 const pool=Array.from('ABCDEFG',id=>({id}));
 const main=createSession(pool.slice(0,2),{},1000,false,()=>.999);
 for(const id of 'AB'){assert.equal(nextInSession(main,true),id);rateInSession(main,'again');}
 assert.equal(nextInSession(main,true),null);
 const post=continueRetriesInPost(main,pool,{},1000,()=>.999);
 for(let i=0;i<4;i++){nextInSession(post);rateInSession(post,'easy');}
 assert.equal(nextInSession(post),'A');rateInSession(post,'easy');
 assert.equal(nextInSession(post),'B');
});
