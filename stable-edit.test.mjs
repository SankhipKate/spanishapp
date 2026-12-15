import test from 'node:test';
import assert from 'node:assert/strict';
import {toWords} from './engine.mjs';
import {validateSheet,removedCards,migrate} from './stable.mjs';
const head=['Испанский','Русский','ID'];
const one=['ejemplo','пример','sp'+'1'.repeat(32)];
const two=['otro','другой','sp'+'2'.repeat(32)];
const before=toWords([head,one,two]);
test('duplicate IDs rejected before row deduplication',()=>{
 assert.throws(()=>toWords([head,one,one]),/Одинаковый ID/);
});
test('missing and invalid IDs block a refresh',()=>{
 for(const id of ['', '123'])assert.throws(()=>toWords([head,one,['nuevo','новый',id]]),/ID/);
 assert.throws(()=>validateSheet(toWords([head,['nuevo','новый']]),before));
 assert.throws(()=>toWords([head,one,['','',two[2]]]),/Неполная/);
});
test('deleting a row keeps the schedule for restoration with its ID',()=>{
 const next=toWords([head,two]);
 assert.ok(validateSheet(next,before));
 assert.deepEqual(removedCards(next,before),[before[0]]);
 const progress={[before[0].id]:{due:999,updated:100}};
 assert.deepEqual(migrate({progress}).progress,progress);
 assert.ok(validateSheet(before,next));
});
test('full row sort and translation edits retain identity',()=>{
 const sorted=toWords([head,two,[one[0],'новый перевод',one[2]]]);
 assert.ok(validateSheet(sorted,before));
 assert.deepEqual(removedCards(sorted,before),[]);
 assert.equal(sorted[1].id,before[0].id);
 assert.throws(()=>validateSheet(toWords([head,[one[0],one[1],two[2]],[two[0],two[1],one[2]]]),before));
});
