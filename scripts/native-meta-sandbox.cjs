'use strict';
const {createHash,timingSafeEqual}=require('node:crypto'),http=require('node:http');
const {createGraphSender,verifySignature,createNodeWebhookHandler,extractMessages,checkConfig}=require('../functions/meta-test-transport.cjs');
const {getDemoBackend,demoConversation,localGuard,PROJECT,EMULATOR}=require('../functions/rupesh-demo-context.cjs');
const ids={wabaId:'1364834919046339',phoneId:'1549533331577899',appId:'1501175121341493'};
const hash=str=>createHash('sha256').update(str).digest('hex');
async function createSandbox(env,transport,{now=Date.now,ai=async()=>[],classify=async()=>null}={}){
 if(env.WAKAD_META_TEST_ENABLED!=='1')return {status:'NOT_CONNECTED',handle:async()=>({status:503,contentType:'text/plain',body:'NOT_CONNECTED'})};
 if(env.FIRESTORE_EMULATOR_HOST!==EMULATOR||env.GCLOUD_PROJECT!==PROJECT||env.GOOGLE_CLOUD_PROJECT!==PROJECT||env.WHATSAPP_ENABLED==='true')throw Error('Dedicated demo emulator required');localGuard();
 if(env.WAKAD_META_WABA_ID!==ids.wabaId||env.WAKAD_META_PHONE_ID!==ids.phoneId||env.WAKAD_META_APP_ID!==ids.appId||!/^\d{8,15}$/.test(env.WAKAD_META_TEST_RECIPIENT||'')||typeof transport!=='function')throw Error('Invalid test account');
 const config=checkConfig({...ids,version:env.WAKAD_META_GRAPH_VERSION,verifyToken:env.WAKAD_META_VERIFY_TOKEN,appSecret:env.WAKAD_META_APP_SECRET,accessToken:env.WAKAD_META_ACCESS_TOKEN});
 const {db,checkout}=await getDemoBackend(),sender=env.WAKAD_META_TEST_RECIPIENT,send=createGraphSender(config,transport),session=db.doc('demoMetaSessions/'+hash(sender));
 let tail=Promise.resolve();
 const text=(status,body)=>({status,contentType:'text/plain',body});
 async function process(m){
  const key=hash(ids.phoneId+':'+m.id),event=db.doc('demoMetaEvents/'+key);
  const claim=await db.runTransaction(async tx=>{const [e,s]=await tx.getAll(event,session);if(e.exists)return {duplicate:true};const prior=s.data()||{};if((prior.count||0)>=1000)return {blocked:true};if(prior.lockUntil>now())return {busy:true};tx.set(event,{state:'processing',created:now()});tx.set(session,{...prior,lock:key,lockUntil:now()+120000,count:(prior.count||0)+1});return {snapshot:prior.snapshot||null,stopped:prior.stopped===true}});
  if(claim.duplicate||claim.blocked)return true;if(claim.busy)return false;
  async function saveCheckpoint(snapshot){await db.runTransaction(async tx=>{const s=(await tx.get(session)).data();if(s?.lock!==key||s.lockUntil<=now())throw Error('Lost turn');tx.update(session,{snapshot});});}
  let reply='',snapshot=claim.snapshot,stopped=claim.stopped;
  try{
   if(Math.floor(now()/1000)-m.timestamp>=86400){}
   else if(m.body.trim().toLowerCase()==='stop'){stopped=true;reply='Test replies stopped. START resumes.'}
   else if(m.body.trim().toLowerCase()==='start'){stopped=false;reply='Test replies resumed. I can help you browse or open the shop website.'}
   else if(!stopped){
    const d=demoConversation({db,checkout,channel:'meta',ai,classify,initialSnapshot:snapshot,checkpoint:saveCheckpoint});
    reply=await d.queue(m.body);snapshot=d.conversation.snapshot();
    if(d.conversation.websiteHref)reply+='\n\nShop website: '+d.conversation.websiteHref+'\nOpens the separate existing shop; chat remains available.';
   }
   // Atomically publish session and pending outbox. A duplicate never re-enters the checkout.
   await db.runTransaction(async tx=>{const s=(await tx.get(session)).data();if(s?.lock!==key||s.lockUntil<=now())throw Error('Lost turn');tx.update(session,{snapshot,stopped,lock:null,lockUntil:0});tx.update(event,{state:reply?'dispatching':'suppressed',reply:reply||null,finished:now()});});
   if(reply&&Math.floor(now()/1000)-m.timestamp<86400){
    const outcome=await send(sender,'[Rupesh Traders | DEMO ONLY – no real payment or order] '+reply);
    await event.update({state:outcome.status,reply:null});
   }else if(reply)await event.update({state:'expired',reply:null});
   return true;
  }catch{
   // Never retry a potentially sent reply or a processing event automatically.
   // Lease expiry + preserved checkout checkpoint allow an explicit new confirmation to recover with same order ID.
   return false;
  }
 }
 async function handle(req){
  if(req.method==='GET'){const q=req.query;if(!(q instanceof URLSearchParams)||['hub.mode','hub.verify_token','hub.challenge'].some(k=>q.getAll(k).length!==1)||q.get('hub.mode')!=='subscribe'||!timingSafeEqual(createHash('sha256').update(q.get('hub.verify_token')||'').digest(),createHash('sha256').update(config.verifyToken).digest())||!/^\d{1,20}$/.test(q.get('hub.challenge')||''))return text(403,'Forbidden');return text(200,q.get('hub.challenge'))}
  if(req.method!=='POST')return text(405,'Method not allowed');
  if(!Buffer.isBuffer(req.rawBody)||req.rawBody.length>32768)return text(413,'Invalid size');
  if(!verifySignature(req.rawBody,req.signature,config.appSecret))return text(403,'Forbidden');
  let events;try{events=extractMessages(JSON.parse(req.rawBody.toString('utf8')),config,Math.floor(now()/1000))}catch{return text(400,'Invalid webhook')}
  for(const m of events){if(m.from!==sender)continue;const job=tail.then(()=>process(m));tail=job.catch(()=>false);if(!await tail)return text(503,'Test turn unavailable');}
  return text(200,'OK');
 }
 return {status:'META_TEST_SANDBOX_ONLY',handle,db};
}
async function launch(env=process.env){
 // Locked Meta remains offline. Only the local fixture transport is runnable here.
 if(env.WAKAD_META_TEST_ENABLED==='1'&&env.WAKAD_META_TEST_TRANSPORT!=='fixture')throw Error('Live Meta transport is not enabled on this branch.');
 const sandbox=await createSandbox(env,async()=>({ok:true,json:async()=>({messages:[{id:'fixture-only'}]})}));
 const server=http.createServer({requestTimeout:15000,headersTimeout:10000,maxHeaderSize:8192},createNodeWebhookHandler(sandbox));server.maxConnections=8;server.keepAliveTimeout=1000;server.on('error',()=>{console.error('Sandbox listener unavailable');process.exitCode=1});server.listen(8795,'127.0.0.1',()=>console.log(sandbox.status+' loopback 8795'));return server;
}
if(require.main===module)launch().catch(()=>{console.error('Sandbox configuration rejected');process.exitCode=1});
module.exports={createSandbox,ids,launch};
