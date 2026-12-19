// Private, uninstrumented replays of the incremental R170–171 changes.
// Run at R171 with the Cook bundle history available. Preserve production URLs.
import {execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
const read=name=>readFileSync(name,'utf8');
const old=name=>execFileSync('git',['show','50519a4b:app/'+name+'.js'],{encoding:'utf8'});
const variants=['warm','shore','water'];
for(const variant of variants){
  const dir='scripts/cost-'+variant;
  mkdirSync(dir);
  const replace=new Set(['ride','ride-resolution','common']);
  if(variant!=='water')replace.add('world');
  if(variant==='warm')replace.add('residential-front');
  for(const name of replace){
    // Keep the same import-map resolution as the files under app/.
    const code=old(name).replace(/(from\s*|import\(\s*)(['"])\.\.\//g,'$1$2/')
      .replace(/(from\s*|import\(\s*)(['"])\.\//g,'$1$2/app/')
      .replaceAll('../data/','/data/');
    writeFileSync(dir+'/'+name+'.js',code);
  }
  const html=read('ride.html').replace('<head>','<head><base href="/">')
    .replace(/data-build="[^"]+"/,'data-build="probe-'+variant+'"')
    .replace(/src="app\/ride.js[^"]*"/,'src="'+dir+'/ride.js"')
    .replace(/<script type="importmap">(.*?)<\/script>/,(_,source)=>{
      const map=JSON.parse(source);
      for(const name of replace)map.imports['./app/'+name+'.js']='/'+dir+'/'+name+'.js';
      return '<script type="importmap">'+JSON.stringify(map)+'</script>';
    });
  writeFileSync(dir+'/ride.html',html);
}
