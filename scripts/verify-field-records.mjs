import assert from 'node:assert/strict';
import {awards,recordFieldWin,resolveFieldClass,enterCup,classifyCup,cupStatus,cups} from '../app/cups.js';
import {fieldClasses} from '../app/race-field.js';
const data=new Map([['cape-canal.cups.v1.seawall.won','1'],['cape-canal.eureka-demo.cafecito','40']]);
const book={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
const prior=awards(book);
assert.deepEqual(fieldClasses,[50,100,150,200]);
for(const value of [null,'','100','200','0200','250',-1,'150.0'])assert.equal(resolveFieldClass(value,book),100);
for(const value of [50,100,150])assert.equal(resolveFieldClass(String(value),book),value);
const win={fieldClass:150,finished:true,place:1,finishTime:46.66};
for(const result of [{...win,place:2},{...win,place:3},{...win,place:4},{...win,finished:false},{...win,fieldClass:100},{...win,fieldClass:50}]){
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
// Both new finishing places must survive an actual five-heat cup book,
// including the King final, without accidentally banking a win.
for(const final of [3,4]){
  const entries=new Map();
  const store={getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v)};
  const cup=cups[0],places=[4,3,2,1,final];
  for(const [leg,place] of places.entries()){
    const entry=enterCup(cup,store);
    assert.equal(entry.leg,leg);
    for(const bad of [0,5,2.5])assert.equal(classifyCup(entry,bad,store),null);
    assert.equal(classifyCup(entry,place,store).next,leg+1);
  }
  const result=cupStatus(cup,store);
  assert.deepEqual(result.places,places);
  assert(result.complete && !result.won);
  assert(!awards(store).wins.length);
}
console.log('Class records, four cup places, legacy times, denied storage, direct entry and 150cc win OK');
