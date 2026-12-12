import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeWordAdditionMaps,newlySeenWordIds,percentageOf} from './vocabulary-growth.mjs';

test('new word tracking counts new identities, not translation edits or duplicate rows',()=>{
 const old=[{id:'a'},{id:'b'}];
 const current=[{id:'a',ru:'обновлённый перевод'},{id:'b'},{id:'c'},{id:'c'}];
 assert.deepEqual(newlySeenWordIds(old,current),['c']);
});

test('daily vocabulary additions merge by unique word ID across devices and backups',()=>{
 assert.deepEqual(mergeWordAdditionMaps(
  {'2026-12-12':['a','b']},
  {'2026-12-12':['b','c'],'bad-date':['d'],'2026-12-13':'e'}
 ),{'2026-12-12':['a','b','c']});
 assert.deepEqual(mergeWordAdditionMaps({'2026-12-12':['b']},{'2026-12-13':['b','c']}),{'2026-12-12':['b'],'2026-12-13':['c']});
 assert.deepEqual(newlySeenWordIds([{id:'a'}],[{id:'a'},{id:'b'},{id:'c'}],{'2026-12-12':['b']}),['c']);
});

test('doubt percentage is relative to know and is undefined without know ratings',()=>{
 assert.equal(percentageOf(3,12),25);
 assert.equal(percentageOf(1,3),33);
 assert.equal(percentageOf(2,0),null);
});
