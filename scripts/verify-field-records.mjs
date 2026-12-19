import assert from 'node:assert/strict';
import {awards,recordFieldWin,resolveFieldClass} from '../app/cups.js';
import {fieldClasses} from '../app/race-field.js';
const data=new Map([['cape-canal.cups.v1.seawall.won','1'],['cape-canal.eureka-demo.cafecito','40']]);
const book={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
const prior=awards(book);
assert.deepEqual(fieldClasses,[50,100,150,200]);
for(const value of [null,'','100','200','0200','250',-1,'150.0'])assert.equal(resolveFieldClass(value,book),100);
for(const value of [50,100,150])assert.equal(resolveFieldClass(String(value),book),value);
const win={fieldClass:150,finished:true,place:1,finishTime:46.66};
for(const result of [{...win,place:2},{...win,finished:false},{...win,fieldClass:100},{...win,fieldClass:50}]){
  recordFieldWin(result,book);
  assert.equal(resolveFieldClass('200',book),100);
}
assert.equal(recordFieldWin(win,null),false);
assert.equal(recordFieldWin(win,{setItem(){throw Error('full');}}),false);
assert.equal(resolveFieldClass(200,null),100);
assert.ok(recordFieldWin(win,book));
assert.equal(resolveFieldClass(200,book),200);
recordFieldWin({...win,place:2},book);
assert.equal(resolveFieldClass('200',book),200);
assert.equal(resolveFieldClass(null,book),100);
assert.deepEqual(awards(book),prior);
assert.equal(data.get('cape-canal.eureka-demo.cafecito'),'40');
console.log('Class records, legacy times and cups, denied storage, direct entry and 150cc win OK');
