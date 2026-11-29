import {readFileSync,writeFileSync} from 'node:fs';
const file=s=>new URL(s,import.meta.url);
const pisteScript='const bundledPistes='+JSON.stringify(JSON.parse(readFileSync(file('ski-pistes.json'),'utf8'))).replace(/</g,'\\u003c')+';';
const reliefScript='const bundledRelief='+readFileSync(file('ski-terrain.json'),'utf8').trim()+';';
const html=readFileSync(file('screen.template.html'),'utf8').replace('/* ALPINE_STYLES */',()=>readFileSync(file('alpine.css'),'utf8')).replace('/* APP_SCRIPT */',()=>pisteScript+'\n'+reliefScript+'\n'+['ski-map.js','ski-geometry.js','browser-trail.js','trail-analysis.js','trail-review.js','ui.js'].map(name=>readFileSync(file(name),'utf8').replace(/\r\n/g,'\n')).join('\n'));
writeFileSync(file('snowcrew.html'),html);
writeFileSync(file('mobile/screen.generated.json'),JSON.stringify(html));
const nozawa=JSON.parse(readFileSync(file('ski-terrain.json'),'utf8')).nozawa;
writeFileSync(file('mobile/nozawa-relief.jpg'),Buffer.from(nozawa.src.split(',')[1],'base64'));

