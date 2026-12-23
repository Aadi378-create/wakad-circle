'use strict';
// Local-only Rupesh demo. No Meta API, production Firebase or real payment.
const http=require('node:http'),{randomUUID}=require('node:crypto');
const {chat}=require('../functions/chat.cjs');
const HOST='127.0.0.1',PORT=8796,PROJECT='demo-wakad-meta-sandbox',EMULATOR='127.0.0.1:8187',MODEL='qwen3:1.7b',OLLAMA='http://127.0.0.1:11434';
const fresh=(fulfillment='pickup')=>({step:'items',cart:[],name:'Demo Customer',fulfillment,...(fulfillment==='delivery'?{address:'Synthetic Demo Address Wakad 411057'}:{pickupMinutes:30})});
const welcome='Welcome to Rupesh Traders! Demo-only synthetic store. Ask for milk, rice or atta, then confirm a listed pack, CART and CONFIRM. PICKUP or DELIVERY changes the test mode with an empty cart. RESET starts a new synthetic basket.';
function localGuard(){if(process.env.FIRESTORE_EMULATOR_HOST!==EMULATOR||process.env.GCLOUD_PROJECT!==PROJECT||process.env.GOOGLE_CLOUD_PROJECT!==PROJECT||process.env.WHATSAPP_ENABLED==='true')throw Error('Dedicated demo emulator required')}
async function modelAvailable(fetcher=fetch){try{const r=await fetcher(OLLAMA+'/api/tags',{signal:AbortSignal.timeout(3000),redirect:'error'});return r.ok&&(await r.json()).models?.some(m=>m.name===MODEL)===true}catch{return false}}
async function translate(text,fetcher=fetch){
 if(typeof text!=='string'||text.length>160||/https?:|@|\d{6,}/i.test(text))return [];
 try{const response=await fetcher(OLLAMA+'/api/chat',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(18000),body:JSON.stringify({model:MODEL,stream:false,think:false,format:{type:'object',properties:{queries:{type:'array',items:{type:'string'}}},required:['queries']},messages:[{role:'system',content:'Translate grocery requests only into short English product search strings. Preserve brand, size and quantity with Arabic digits (e.g. 2 Amul Taaza 500ml), split distinct items. Do not invent a product, price, order or command. Return JSON object {queries:[...]}. Return an empty array if unclear.'},{role:'user',content:text}],options:{temperature:0,num_predict:120}})});
 if(!response.ok)return [];const result=JSON.parse((await response.json()).message.content),q=result?.queries;
 return Array.isArray(q)&&q.length<=10&&q.every(x=>typeof x==='string'&&x.length>0&&x.length<=100&&!/https?:|@|\d{6,}/i.test(x))?q:[];
 }catch{return []}
}
const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Rupesh Traders | Local demo</title><style>body{margin:0;background:#eef3ed;color:#152d22;font:16px system-ui}main{max-width:640px;margin:auto;padding:20px}header{background:#163c2a;color:white;padding:20px;border-radius:18px}h1{margin:0;font-size:26px}small{display:block;margin-top:8px}.pill{background:#ffedb1;color:#523a00;padding:6px 10px;border-radius:12px;display:inline-block;margin-top:12px}#messages{min-height:360px;max-height:55vh;overflow:auto;background:white;padding:16px;margin:14px 0;border-radius:18px;display:flex;flex-direction:column;gap:12px}.bubble{padding:12px;border-radius:14px;white-space:pre-wrap;max-width:85%;background:#edf4ed}.me{align-self:flex-end;background:#cbeacb}form{display:flex;gap:8px}input{flex:1;min-width:0;padding:14px;border:1px solid #8fae97;border-radius:12px;font:inherit}button{background:#246a42;color:white;border:0;border-radius:10px;padding:12px;cursor:pointer;font:inherit}nav{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0}nav button{background:#ddeade;color:#163c2a;padding:8px}footer{font-size:13px;color:#49624d;margin-top:14px}</style><main><header><h1>Rupesh Traders</h1><small>Local ordering assistant · Wakad Kissan synthetic store</small><span class="pill">TEST ONLY • No real orders, UPI or WhatsApp</span><small id="model">Checking local model…</small></header><section id="messages" aria-live="polite"></section><nav><button data-msg="2 amul taza doodh">2 milk packs</button><button data-msg="1 kg atta">1 kg atta</button><button data-msg="YES">YES</button><button data-msg="CART">CART</button><button data-msg="CONFIRM">CONFIRM</button><button data-msg="RESET">RESET</button></nav><form><input aria-label="Message" maxlength="160" placeholder="Type your grocery request…" required><button>Send</button></form><footer>All data is fabricated. Never enter your phone, name, actual address, UTR or payment information. Kiosk resets on restart.</footer></main><script src="/app.js"></script></html>';
const client=`const box=document.querySelector('#messages'),input=document.querySelector('input'),form=document.querySelector('form');let busy=false;
function add(text,who){const p=document.createElement('div');p.className='bubble '+(who==='me'?'me':'');p.textContent=text;box.append(p);box.scrollTop=box.scrollHeight}
async function send(text){if(busy)return;busy=true;add(text,'me');input.value='';try{const r=await fetch('/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text})});const d=await r.json();add(d.reply||'Try again.','bot')}catch{add('Local demo unavailable. Try again.','bot')}finally{busy=false;input.focus()}}
document.querySelectorAll('[data-msg]').forEach(b=>b.onclick=()=>send(b.dataset.msg));form.onsubmit=e=>{e.preventDefault();send(input.value.trim())};fetch('/status').then(r=>r.json()).then(d=>{document.querySelector('#model').textContent=d.model;add(d.welcome,'bot')}).catch(()=>add('Local demo is unavailable.','bot'));`;
async function createDemo({fetcher=fetch}={}){
 localGuard();const {nativeMetaSandbox}=require('../functions/index.cjs');if(!nativeMetaSandbox)throw Error('No synthetic checkout');
 const {db,checkout}=nativeMetaSandbox(),catalog=[{id:898989,name:'Amul Taaza toned milk',unit:'500 ml',price:250,stock:10},{id:898990,name:'Demo basmati rice',unit:'1 kg',price:120,stock:20},{id:898991,name:'Demo whole wheat atta',unit:'1 kg',price:60,stock:20}];
 await db.runTransaction(async tx=>{const refs=catalog.map(p=>db.doc('products/'+p.id));const docs=await tx.getAll(...refs);catalog.forEach((p,i)=>{if(!docs[i].exists)tx.set(refs[i],p)})});
 const aiReady=await modelAvailable(fetcher),identity={uid:'local-synthetic-demo',token:{phone_number:'+919888888888'}};
 let state=fresh(),tail=Promise.resolve(),usedModel=false;
 const context={from:'919888888888',catalog:async()=>(await db.collection('products').get()).docs.map(d=>d.data()),product:async id=>(await db.doc('products/'+id).get()).data(),ai:aiReady?async text=>{if(usedModel)return [];usedModel=true;return translate(text,fetcher)}:async()=>[],place:data=>checkout({auth:identity,data:{...data,requestId:(state.demoRequestId ||= randomUUID())}}),claim:async()=>{throw Error('Synthetic UPI only; no reference accepted.')},order:async id=>(await db.doc('orders/'+id).get()).data(),paymentInstruction:'SIMULATED UPI ONLY. Never pay or submit a real UTR.'};
 async function respond(text){
  if(typeof text!=='string'||!text.trim()||text.length>160)return 'Send a short grocery request.';
  const cmd=text.trim().toLowerCase();
  if(/https?:|@|\d{6,}/i.test(cmd))return 'Do not submit personal or payment information. Use only the synthetic grocery demo.';
  if(cmd==='reset'){state=fresh();return welcome}
  if(cmd==='pickup'||cmd==='delivery'){if(state.cart?.length||state.step==='ordered')return 'RESET before changing fulfillment.';state=fresh(cmd);return 'Synthetic '+cmd+' selected. Send grocery items.'}
  usedModel=false;return chat(state,text,context);
 }
 function queue(text){const task=tail.then(()=>respond(text));tail=task.catch(()=>{});return task}
 const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data))};
 function handle(req,res){
  if(req.headers.host!==HOST+':'+PORT)return json(res,403,{reply:'Forbidden'});
  if(req.method==='GET'&&['/','/app.js','/status'].includes(req.url)){
   if(req.url==='/status')return json(res,200,{model:aiReady?'Local model: '+MODEL+' (grocery interpretation only)':'Local model unavailable — deterministic matcher active',welcome});
   res.writeHead(200,{'Content-Type':req.url==='/'?'text/html; charset=utf-8':'application/javascript; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});return res.end(req.url==='/'?html:client);
  }
  if(req.method!=='POST'||req.url!=='/chat')return json(res,404,{reply:'Not found'});
  if(req.headers.origin!=='http://'+HOST+':'+PORT||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return json(res,403,{reply:'Forbidden'});
  let length=0,chunks=[];req.on('data',chunk=>{length+=chunk.length;if(length<=2048)chunks.push(chunk)});req.on('end',async()=>{if(length>2048)return json(res,413,{reply:'Request too large'});try{const data=JSON.parse(Buffer.concat(chunks));return json(res,200,{reply:await queue(data.text)})}catch{return json(res,400,{reply:'Could not process the synthetic request. Check CART or try again.'})}});
 }
 return {handle,db,queue,aiReady};
}
async function launch(){const demo=await createDemo();const server=http.createServer({requestTimeout:30000,headersTimeout:5000,maxHeaderSize:8192},demo.handle);server.maxConnections=8;server.listen(PORT,HOST,()=>console.log('Rupesh Traders local demo http://'+HOST+':'+PORT+'; local model '+(demo.aiReady?'available':'fallback')))}
if(require.main===module)launch().catch(()=>{console.error('Local demo startup failed. Dedicated synthetic emulator required.');process.exitCode=1});
module.exports={createDemo,translate,modelAvailable,launch};
