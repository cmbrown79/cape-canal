import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sponsorDestination, sponsorPayload, resolveSponsorRelay, boxingPlaceholder} from '../app/sponsor-links.js';

const {billboard} = JSON.parse(readFileSync(new URL('../data/site.json', import.meta.url)));
const {boxing, builder, interiors} = billboard.slots;
assert.equal(boxing.copy, 'Sick of getting your ass kicked? Call David');
assert.equal(builder.copy,'Jet ski crash your last pool party? Build a new house — White Sands Builders.');
for (const slot of [boxing, builder, interiors]) assert.deepEqual(Object.keys(slot).sort(), Object.keys(boxing).sort());
assert.ok(interiors.reserved);
assert.equal(interiors.category,'finishing interiors');
const pending={...boxing,phone:null,name:null,qrTargetUrl:null};
const base = new URL('http://127.0.0.1:8769/cape/sponsor/');
assert.equal(sponsorPayload('boxing', pending, base), boxingPlaceholder);
const query='?slot=boxing&ref=boxing-board';
assert.equal(resolveSponsorRelay(query,{slots:{boxing:pending}}),null);

// A loopback fixture exercises configuration changes without contacting a gym.
const slot={...boxing,name:null,phone:null,qrTargetUrl:'https://127.0.0.1/signup?keep=1&ref=stale#form'};
const fixture={slots:{boxing:slot}};
assert.equal(sponsorPayload('boxing',slot,base),base.href+query);
assert.equal(resolveSponsorRelay(query,fixture)?.href,'https://127.0.0.1/signup?keep=1&ref=boxing-board#form');
for(const search of ['', '?slot=boxing',query+'&url=/outside',query+'&ref=other',query+'&slot=boxing',query.replace('boxing-board','wrong'),query.replace('slot=boxing','slot=constructor')])
  assert.equal(resolveSponsorRelay(search,fixture),null);
for(const url of ['','/signup','//127.0.0.1','https:///signup','javascript:void(0)','data:text/plain,signup','http://127.0.0.1','https://name:pass@127.0.0.1','https://127.0.0.1\\other','https://127.0.0.1/\n']){
  assert.equal(sponsorDestination({...slot,qrTargetUrl:url}),null,url);
}
assert.equal(sponsorDestination({...slot,reserved:true}),null);
assert.equal(sponsorDestination({...slot,affiliateRelay:'two words'}),null);
console.log('Sponsor inventory, copy, inactive state, local subdirectory relay, query preservation and input rejection passed.');
