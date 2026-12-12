import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyWordTargetId,legacyServiceWords,remapLegacyMasteredFlags} from './word-identity.mjs';

const words=legacyServiceWords.map((es,index)=>({id:`text:перевод ${index}|${es}`,ru:`перевод ${index}`,es,sheetRow:index+10}));

test('all original service-word placeholders match a unique current card by Spanish word',()=>{
 assert.equal(legacyServiceWords.length,36);
 for(const word of words)assert.equal(legacyWordTargetId(`text:убрать|${word.es}`,words),word.id,word.es);
});

test('only mastered flags are moved; progress and history are outside this migration',()=>{
 const flags={
  'text:убрать|a':{mastered:{enabled:true,at:900},snapshot:{ru:'убрать',es:'a'}},
  'text:убрать|con':{mastered:{enabled:true,at:800},repeat:{enabled:true,at:700},snapshot:{ru:'убрать',es:'con'}},
  [words[0].id]:{mastered:{enabled:false,at:1000},snapshot:{id:words[0].id,ru:words[0].ru,es:words[0].es}}
 };
 const migrated=remapLegacyMasteredFlags(flags,words);
 assert.equal(migrated.changed,true);
 assert.deepEqual(migrated.flags[words[0].id].mastered,{enabled:false,at:1000});
 assert.equal(migrated.flags[words[7].id].mastered.enabled,true);
 assert.deepEqual(migrated.flags['text:убрать|con'].repeat,{enabled:true,at:700});
 assert.equal(migrated.flags['text:убрать|con'].mastered,undefined);
 assert.equal(flags['text:убрать|a'].mastered.enabled,true);
});

test('ambiguous Spanish spellings and unrelated IDs are left untouched',()=>{
 const doubled=[...words,{id:'second-acá',ru:'другое значение',es:'acá'}];
 assert.equal(legacyWordTargetId('text:убрать|acá',doubled),null);
 assert.equal(legacyWordTargetId('text:дом|casa',words),null);
 const source={'text:убрать|acá':{mastered:{enabled:true,at:10},snapshot:{ru:'убрать',es:'acá'}}};
 const result=remapLegacyMasteredFlags(source,doubled);
 assert.equal(result.changed,false);
 assert.deepEqual(result.flags,source);
});
