import test from 'node:test';
import assert from 'node:assert/strict';
import {TRIAL_ENTRIES,trialWords} from './trial-vocabulary.mjs';

test('trial contains 100 unique, complete entries',()=>{
  assert.equal(TRIAL_ENTRIES.length,100);
  assert.equal(new Set(TRIAL_ENTRIES.map(([es])=>es)).size,100);
  for(const [es,ru] of TRIAL_ENTRIES){
    assert.ok(es.trim()&&ru.trim());
    assert.equal(es,es.toLowerCase());
  }
});

test('trial IDs are stable and separate from personal sheet IDs',()=>{
  const first=trialWords(),second=trialWords();
  assert.deepEqual(first,second);
  assert.notEqual(first,second);
  assert.equal(new Set(first.map(w=>w.id)).size,100);
  assert.ok(first.every(w=>/^trial100:[0-9]{3}$/.test(w.id)&&w.sheetRow===0));
  first[0].ru='changed';
  assert.notEqual(first[0].ru,trialWords()[0].ru);
});
