import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCSV,toWords,retainWordIds} from './engine.mjs';
import {planSheetAdditions,refreshSheetExamples} from './sheet-scan.mjs';
import {recordRating,createSession} from './engine.mjs';

const sid='sp0123456789abcdef';
const sid2='sp0fedcba987654321';
const headers=['Испанский','Русский','ID','exampleEs','exampleRu'];
const w=(id,es,ru,props={})=>({id,es,ru,sheetRow:2,...props});
const old=w('id:'+sid,'casa','дом',{legacy:'kept'});

test('CSV read keeps exact pair, commas, quoted cells, line breaks and both stable IDs',()=>{
  const csv='Испанский,Русский,ID,exampleEs,exampleRu\r\ncasa,дом,'+sid+',"Mi casa, por suerte, es grande.","Мой дом, к счастью, большой."\r\nleer,читать,'+sid2+',"Leo ""La Nación"".","Читаю газету.\nДома."';
  const rows=toWords(parseCSV(csv,{keepEmptyRows:true}),{includeSheetCell:true});
  assert.deepEqual(rows[0],w('id:'+sid,'casa','дом',{sheetCell:'A2',exampleEs:'Mi casa, por suerte, es grande.',exampleRu:'Мой дом, к счастью, большой.'}));
  assert.equal(rows[1].id,'id:'+sid2);
  assert.equal(rows[1].exampleEs,'Leo "La Nación".');
  assert.equal(rows[1].exampleRu,'Читаю газету.\nДома.');
});

test('Google OAuth values arrays and permuted header support retain complete fields',()=>{
 const src=[[' example_RU ','ID','Русский','EXAMPLE-ES','Испанский','extra'],[' Я читаю книгу. ',sid,'читать',' Leo un libro. ','leer / leo','ignored']];
 assert.deepEqual(toWords(src,{includeSheetCell:true}),[w('id:'+sid,'leer','читать',{sheetCell:'E2',exampleEs:'Leo un libro.',exampleRu:'Я читаю книгу.'})]);
});
test('missing, whitespace-only, or unlabelled examples never create one-sided pair',()=>{
 for(const source of [[headers,['casa','дом',sid,'Una casa.',null]],[headers,['casa','дом',sid,'  ','Дом.']],[headers.slice(0,4),['casa','дом',sid,'Mi casa.']],[headers.slice(0,3),['casa','дом',sid,'Uno','Два']]])assert.deepEqual(toWords(source),[w('id:'+sid,'casa','дом')]);
});
test('legacy headers and headerless rows keep the preceding text IDs',()=>{
 const source=[['Дубликаты','Перевод','exampleEs','exampleRu'],['casa','Дом','Mi casa.','Мой дом.']];
 assert.deepEqual(toWords(source),[w('text:дом|casa','casa','Дом',{exampleEs:'Mi casa.',exampleRu:'Мой дом.'})]);
 assert.deepEqual(toWords([['casa','дом','Mi casa.','Мой дом.']]),[{id:'text:дом|casa',ru:'дом',es:'casa',sheetRow:1}]);
});
test('a numeric example cell is read as string without affecting identity',()=>{
 const rows=toWords([headers,['casa','дом',sid,12,12]]);assert.equal(rows[0].exampleEs,'12');assert.equal(rows[0].exampleRu,'12');assert.equal(rows[0].id,'id:'+sid);
});
test('example-only update is immutable, does not add cards, and preserves order, flags, history and identity',()=>{
 const previous=[old];const incoming=toWords([headers,['casa','дом',sid,'La casa es grande.','Дом большой.']]);
 const progress={[old.id]:recordRating(undefined,'easy',1234)},session=createSession(previous,progress,0),state={progress,session,flags:{[old.id]:{repeat:{enabled:true}}},history:[{id:old.id,at:1234,rating:'easy'}]};
 const snapshot=JSON.stringify({previous,state});
 const result=refreshSheetExamples(incoming,previous);
 assert.equal(result.changed,true);
 assert.equal(result.words[0].id,old.id);
 assert.equal(result.words[0].legacy,'kept');
 assert.equal(result.words[0].exampleRu,'Дом большой.');
 assert.deepEqual(planSheetAdditions(incoming,previous),[]);
 assert.equal(JSON.stringify({previous,state}),snapshot);
 assert.equal(refreshSheetExamples(incoming,result.words).changed,false);
 assert.equal(refreshSheetExamples(incoming,result.words).words,result.words);
});
test('background update skips changed senses even if stable ID, missing words, and preserves legacy retention',()=>{
 const previous=[old,w('id:'+sid2,'leer','читать',{exampleEs:'Leo.',exampleRu:'Я читаю.'})];
 const incoming=toWords([headers,['casa','жилище',sid,'Mi casa.','Моё жилище.']]);
 assert.deepEqual(refreshSheetExamples(incoming,previous),{changed:false,words:previous});
 const legacy=[w('text:дом|casa','casa','дом')];
 const changed=refreshSheetExamples([w('text:жилище|casa','casa','жилище',{exampleEs:'Mi casa.',exampleRu:'Моё жилище.'})],legacy);
 assert.equal(changed.changed,false);
 assert.equal(retainWordIds([w('text:жилище|casa','casa','жилище')],legacy)[0].id,legacy[0].id);
});
test('removing one example removes pair only; appended cards still have complete pair and retain IDs',()=>{
 const previous=[{...old,exampleEs:'Mi casa.',exampleRu:'Мой дом.'}];
 const incoming=toWords([headers,['casa','дом',sid,'Mi casa.',''],['leer','читать',sid2,'Leo un libro.','Читаю книгу.']]);
 const changes=refreshSheetExamples(incoming,previous);
 assert.equal(changes.changed,true);assert.deepEqual(changes.words,[old]);
 const added=planSheetAdditions(incoming,previous);
 assert.deepEqual(added,[{id:'id:'+sid2,ru:'читать',es:'leer',sheetRow:3,exampleEs:'Leo un libro.',exampleRu:'Читаю книгу.'}]);
});
