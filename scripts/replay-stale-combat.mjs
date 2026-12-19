// Pipe R162 app/race-combat.js on stdin. The fixture lives only during QA.
import {readFileSync,writeFileSync} from 'node:fs';
const html=readFileSync('ride.html','utf8');
const stale='data:text/javascript;base64,'+readFileSync(0).toString('base64');
const pattern=/<script type="importmap">([\s\S]*?)<\/script>/;
const mapping=html.match(pattern);
const imports=mapping?JSON.parse(mapping[1]).imports:{};
const combat='./app/race-combat.js';
if(process.argv.includes('--broken') || !imports[combat] || imports[combat]===combat)imports[combat]=stale;
writeFileSync('scripts/ride.html',html.replace(pattern,'').replace('<head>',
  `<head><base href="/"><script type="importmap">${JSON.stringify({imports})}</script>`),{flag:'wx'});
