import test from 'node:test';
import assert from 'node:assert/strict';
import {planSheetAdditions} from './sheet-scan.mjs';

const word=(id,es,ru)=>({id,es,ru,sheetRow:2});
test('appends only new cards and preserves existing translations and order',()=>{
  const previous=[word('text:дом|casa','casa','дом')];
  const incoming=[word('text:жилище|casa','casa','жилище'),word('text:читать|leer','leer','читать')];
  const snapshot=structuredClone(previous);
  assert.deepEqual(planSheetAdditions(incoming,previous).map(w=>w.es),['leer']);
  assert.deepEqual(previous,snapshot);
});
test('missing cards are not removed and repeated cards are not appended',()=>{
  const previous=[word('a','casa','дом'),word('b','leer','читать')];
  assert.deepEqual(planSheetAdditions([word('a','casa','дом')],previous),[]);
});
test('empty sheets and stable ID migrations require manual handling',()=>{
  assert.throws(()=>planSheetAdditions([],[]));
  assert.throws(()=>planSheetAdditions([word('id:sp0123456789abcdef','casa','дом')],[word('text:дом|casa','casa','дом')]));
});
