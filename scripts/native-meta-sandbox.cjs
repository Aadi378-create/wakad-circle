'use strict';
const {createHash,timingSafeEqual}=require('node:crypto'),http=require('node:http');
const {createGraphSender,verifySignature,createNodeWebhookHandler,extractMessages,checkConfig}=require('../functions/meta-test-transport.cjs');
const ids={wabaId:'1364834919046339',phoneId:'1549533331577899',appId:'1501175121341493'};
const project='demo-wakad-meta-sandbox',emulator='127.0.0.1:8187',synthetic='919888888888';
const permitted=/^(hi|hello|demo customer|9888888888|synthetic demo address wakad 411057|pickup|delivery|15|30|45|60|90|120|[1-5]|(?:[1-9]|10) amul taza doodh|yes|no|cart|checkout|confirm|clear|more|reset|status|stop|start|human|help)$/i;
function assertLocal(env){if(env.FIRESTORE_EMULATOR_HOST!==emulator||env.GCLOUD_PROJECT!==project||env.GOOGLE_CLOUD_PROJECT!==project||env.WHATSAPP_ENABLED==='true')throw Error('Dedicated demo Firestore emulator required.');}
async function createSandbox(env,transport,{now=Date.now}={}){
 if(env.WAKAD_META_TEST_ENABLED!=='1')return {status:'NOT_CONNECTED',handle:async()=>({status:503,contentType:'text/plain',body:'NOT_CONNECTED'})};
 assertLocal(env);assertLocal(process.env);
 if(env.WAKAD_META_WABA_ID!==ids.wabaId||env.WAKAD_META_PHONE_ID!==ids.phoneId||env.WAKAD_META_APP_ID!==ids.appId||!/^\d{8,15}$/.test(env.WAKAD_META_TEST_RECIPIENT||'')||typeof transport!=='function')throw Error('Invalid assigned test account or recipient');
 const config=checkConfig({...ids,version:env.WAKAD_META_GRAPH_VERSION,verifyToken:env.WAKAD_META_VERIFY_TOKEN,appSecret:env.WAKAD_META_APP_SECRET,accessToken:env.WAKAD_META_ACCESS_TOKEN});
 const {nativeMetaSandbox}=require('../functions/index.cjs');if(!nativeMetaSandbox)throw Error('Missing emulator-only checkout adapter');
 const {db,checkout,submit}=nativeMetaSandbox();
 const product=db.doc('products/898989');await db.runTransaction(async tx=>{if(!(await tx.get(product)).exists)tx.set(product,{id:898989,name:'Amul Taaza toned milk',unit:'500 ml',stock:10,price:250})});
 const {receive}=require('../functions/whatsapp.cjs'),sender=env.WAKAD_META_TEST_RECIPIENT,send=createGraphSender(config,transport);let stopped=false,tail=Promise.resolve();
 const seen=new Set(),text=(status,body)=>({status,contentType:'text/plain',body});
 const reply=async body=>{const clean='[Rupesh Traders | DEMO ONLY – no real payment or order] '+body;await send(sender,clean)};
 async function handle(req){
  if(req.method==='GET'){const q=req.query;if(!(q instanceof URLSearchParams)||['hub.mode','hub.verify_token','hub.challenge'].some(k=>q.getAll(k).length!==1)||q.get('hub.mode')!=='subscribe'||!timingSafeEqual(createHash('sha256').update(q.get('hub.verify_token')||'').digest(),createHash('sha256').update(config.verifyToken).digest())||!/^\d{1,20}$/.test(q.get('hub.challenge')||''))return text(403,'Forbidden');return text(200,q.get('hub.challenge'))}
  if(req.method!=='POST')return text(405,'Method not allowed');
  if(!Buffer.isBuffer(req.rawBody)||req.rawBody.length>32768)return text(413,'Invalid size');
  if(!verifySignature(req.rawBody,req.signature,config.appSecret))return text(403,'Forbidden');
  let events;try{events=extractMessages(JSON.parse(req.rawBody.toString('utf8')),config,Math.floor(now()/1000))}catch{return text(400,'Invalid webhook')}
  for(const m of events){if(m.from!==sender||seen.has(m.id)||seen.size>=1000)continue;seen.add(m.id);
   const job=tail.then(async()=>{if(Math.floor(now()/1000)-m.timestamp>=86400)return;const cmd=m.body.trim().toLowerCase();
    if(cmd==='stop'){stopped=true;await reply('Test replies stopped. START resumes.');return}
    if(cmd==='start'){stopped=false;await reply('Test replies resumed. Type HI.');return}
    if(stopped)return;
    if(cmd==='help'||cmd==='human'||!permitted.test(cmd)){await reply('Rupesh Traders synthetic guided demo only: HI, Demo Customer, 9888888888 (synthetic), PICKUP, 30, 2 amul taza doodh, YES, CART, CONFIRM, STATUS. For delivery use Synthetic Demo Address Wakad 411057 and DELIVERY. Never send personal info, actual UTR or bank payment.');return}
    await receive(db,{id:m.id,from:synthetic,text:{body:cmd}},checkout,submit,async(_synthetic,body)=>reply(body),{ai:async()=>[],paymentInstruction:'SIMULATED UPI ONLY. Do not pay or send a real UTR.'});
   });tail=job.catch(()=>{});await tail;
  }
  return text(200,'OK');
 }
 return {status:'META_TEST_SANDBOX_ONLY',handle,db};
}
async function launch(env=process.env){const fixture=env.WAKAD_META_TEST_TRANSPORT==='fixture';if(env.WAKAD_META_TEST_ENABLED==='1'&&!fixture&&(env.WAKAD_META_TEST_SEND!=='1'||env.WAKAD_META_TEST_TRANSPORT!=='graph'))throw Error('Explicit test transport activation required.');
 const sandbox=await createSandbox(env,fixture?async()=>({ok:true,json:async()=>({messages:[{id:'fixture-only'}]})}):(url,opts)=>fetch(url,opts));
 const server=http.createServer({requestTimeout:15000,headersTimeout:10000,maxHeaderSize:8192},createNodeWebhookHandler(sandbox));
 server.maxConnections=8;server.keepAliveTimeout=1000;server.on('error',()=>{console.error('Sandbox listener unavailable');process.exitCode=1});server.listen(8795,'127.0.0.1',()=>console.log(sandbox.status+' loopback 8795'));return server;
}
if(require.main===module)launch().catch(()=>{console.error('Sandbox configuration rejected');process.exitCode=1});
module.exports={createSandbox,ids,launch};
