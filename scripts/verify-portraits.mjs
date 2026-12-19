import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import * as riders from '../app/roster.js';

const seen = new Set();
function check(url) {
  const [file] = url.split('?');
  const hash = createHash('sha256').update(readFileSync(file)).digest('hex').slice(0,12);
  assert.equal(url, file+'?v='+hash);
  seen.add(file);
}
for (const rider of riders.roster) {
  for (const variant of rider.variants ?? [null]) {
    const choice = riders.resolveRider(rider.id, variant?.id);
    check(riders.selectedRiderPortrait(choice).src);
    check(riders.portraitUrl(choice.modelId));
  }
}
const expected = readdirSync('data/portraits',{recursive:true})
  .filter(file => file.endsWith('.jpg')).map(file => 'data/portraits/'+file);
assert.deepEqual([...seen].sort(),expected.sort());
console.log(seen.size+' portrait URLs match the JPEG bytes');
