const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('every shipped HTML script, stylesheet, icon and manifest points to an existing local asset',()=>{for(const file of ['dist/index.html','dist/shopkeeper.html','dist/shopkeeper/index.html']){const html=fs.readFileSync(file,'utf8'),path=require('node:path');for(const match of html.matchAll(/<(?:script|link)\b[^>]*(?:src|href)="([^"]+)"/g)){const url=match[1];if(url.startsWith('http'))continue;const clean=url.split('?')[0],target=clean.startsWith('/')?path.join('dist',clean):path.join(path.dirname(file),clean);assert.ok(fs.existsSync(target),file+' → '+url)}}});
test('installable manifest points to existing sized PNG icons and a live start URL',()=>{const manifest=JSON.parse(fs.readFileSync('dist/manifest.webmanifest'));assert.equal(manifest.display,'standalone');assert.equal(manifest.start_url,'/?mode=live');for(const icon of manifest.icons){const bytes=fs.readFileSync('dist'+icon.src);const [w,h]=icon.sizes.split('x').map(Number);assert.equal(bytes.readUInt32BE(16),w);assert.equal(bytes.readUInt32BE(20),h)}});
function worker(fetch){const events={};const context={URL,fetch,self:{location:{origin:'https://shop.example'},registration:{scope:'https://shop.example/'},addEventListener:(n,fn)=>events[n]=fn},caches:{match:async()=>({offline:true})}};vm.createContext(context);vm.runInContext(fs.readFileSync('dist/sw.js','utf8'),context);return events;}
test('service worker never intercepts API requests or mutation calls',()=>{const events=worker(()=>{throw Error('must not fetch')});for(const request of [{url:'https://firestore.googleapis.com/v1/orders',method:'GET'},{url:'https://shop.example/placeOrder',method:'POST'}]){let intercepted=false;events.fetch({request,respondWith:()=>intercepted=true});assert.equal(intercepted,false)}});
test('offline page fallback uses the shell instead of a fake successful API response',async()=>{const events=worker(async()=>{throw Error('offline')});let response;events.fetch({request:{url:'https://shop.example/',method:'GET',mode:'navigate'},respondWith:p=>response=p});assert.deepEqual(await response,{offline:true})});

// An injected HTML event handler must not become executable application code.
test('browser policy blocks inline scripts, embedded pages and unexpected destinations',()=>{const config=JSON.parse(fs.readFileSync('firebase.json'));const headers=Object.fromEntries(config.hosting[0].headers[0].headers.map(h=>[h.key,h.value]));const directives=Object.fromEntries(headers['Content-Security-Policy'].split(';').map(s=>s.trim().split(/\s+/)).filter(a=>a[0]).map(([key,...values])=>[key,values]));assert.deepEqual(directives['default-src'],["'none'"]);assert.deepEqual(directives['script-src-attr'],["'none'"]);assert.ok(!directives['script-src'].includes("'unsafe-inline'"));assert.ok(!directives['script-src'].includes("'unsafe-eval'"));assert.deepEqual(directives['frame-ancestors'],["'none'"]);assert.deepEqual(directives['object-src'],["'none'"]);assert.ok(!directives['connect-src'].includes('*'));assert.ok(headers['Strict-Transport-Security'].includes('max-age=31536000'));for(const file of fs.readdirSync('dist').filter(f=>/\.(js|html)$/.test(f))){const source=fs.readFileSync('dist/'+file,'utf8');assert.doesNotMatch(source,/<[^>]+\son(?:click|error|load|submit)\s*=/i,file+' inline handler');}});

test('customer and staff shells avoid externally hosted stock imagery and fonts',()=>{
  for(const path of ['dist/index.html','dist/shopkeeper.html','dist/shopkeeper/index.html']){
    const html=fs.readFileSync(path,'utf8');
    assert.doesNotMatch(html,/fonts\.googleapis\.com|fonts\.gstatic\.com|images\.unsplash\.com/);
  }
  const hero=fs.readFileSync('dist/hero-produce.svg','utf8');
  assert.match(hero,/<svg\b/);
  assert.doesNotMatch(hero,/<script|<image|\b(?:href|src)\s*=/i);
  assert.match(fs.readFileSync('dist/index.html','utf8'),/src="\/hero-produce\.svg"/);
  assert.match(fs.readFileSync('dist/sw.js','utf8'),/\.\/hero-produce\.svg/);
  const csp=JSON.parse(fs.readFileSync('firebase.json')).hosting[0].headers[0].headers.find(h=>h.key==='Content-Security-Policy').value;
  assert.doesNotMatch(csp,/fonts\.googleapis\.com|fonts\.gstatic\.com|images\.unsplash\.com/);
  assert.match(csp,/font-src 'self'/);
});
