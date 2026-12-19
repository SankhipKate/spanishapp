import test from 'node:test';
import assert from 'node:assert/strict';
import {checkedSheet,restoreProfile,writeProfile,usesLegacyMap} from './sheet-profile.mjs';
import {validateSheet,resolveId} from './stable.mjs';

const sheet='https://docs.google.com/spreadsheets/d/child/edit?gid=1';
const state={user:{id:'son'},sheet,source:'sheet',words:[{}],range:'Слова'};
const fail=()=>assert.fail('unexpected call');

test('guest never syncs a profile',async()=>{
  await restoreProfile(fail,{...state,user:null},fail);
  await writeProfile(fail,null,sheet,'');
});
test('new account has no default or inherited words',async()=>{
  await restoreProfile(async()=>[],{...state,sheet:'',words:[]},fail);
});
test('first upload cannot overwrite an existing profile',async()=>{
  const calls=[];
  await restoreProfile(async(path,opts)=>{
    if(!opts){assert.match(path,/user_id=eq.son/);return [];}
    assert.match(opts.headers.Prefer,/ignore-duplicates/);
    calls.push(JSON.parse(opts.body));
  },state,fail,async url=>assert.equal(url,sheet));
  assert.equal(calls.length,1);
  assert.equal(calls[0].user_id,'son');
  assert.equal(calls[0].sheet_url,sheet);
});
test('second device restores sheet, cached device skips download',async()=>{
  const api=async()=>[{sheet_url:sheet,sheet_range:state.range}];
  await restoreProfile(api,state,fail);
  let restored;
  await restoreProfile(api,{user:state.user},(...args)=>restored=args);
  assert.deepEqual(restored,[sheet,state.range]);
});
test('invalid links are rejected before saving',async()=>{
  for(const url of ['http://docs.google.com/spreadsheets/d/a','https://example.com/',sheet+'x']){
    assert.throws(()=>checkedSheet(url));
    await assert.rejects(writeProfile(fail,'son',url,''));
  }
});
test('account switch discards stale response',async()=>{
  const local={user:state.user};
  await restoreProfile(async()=>{local.user=null;return [{sheet_url:sheet}];},local,fail);
});
test('independent ID for a word from the original manifest',()=>{
  assert.equal(usesLegacyMap(sheet),false);
  const word={id:'id:sp0123456789abcdef',es:'a',ru:'к, в, на'};
  const key='text:к, в, на|a';
  assert.notEqual(resolveId(key),key);
  assert.throws(()=>validateSheet([word],[],true));
  assert.equal(validateSheet([word],[],false),true);
  assert.throws(()=>validateSheet([word,word],[],false));
});
