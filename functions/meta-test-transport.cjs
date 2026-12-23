'use strict';
const {createHmac,createHash,timingSafeEqual}=require('node:crypto');
const MAX_BYTES=32768,MAX_MESSAGES=20,WINDOW_SEC=24*3600,FUTURE_SKEW_SEC=60,MAX_EVENTS=1000;
const digits=x=>typeof x==='string'&&/^\d{1,32}$/.test(x);
const senderId=x=>typeof x==='string'&&/^\d{8,15}$/.test(x);
const sha=x=>createHash('sha256').update(x).digest('hex');
const json=(status,body)=>({status,contentType:'application/json',body:JSON.stringify(body)});
const plain=(status,body)=>({status,contentType:'text/plain',body});
function equalText(a,b){if(typeof a!=='string'||typeof b!=='string')return false;return timingSafeEqual(createHash('sha256').update(a).digest(),createHash('sha256').update(b).digest());}
function checkConfig(c){if(!c||!digits(c.wabaId)||!digits(c.phoneId)||!/^v\d{1,3}\.\d{1,2}$/.test(c.version||'')||!['verifyToken','appSecret','accessToken'].every(k=>typeof c[k]==='string'&&c[k].length>=16&&c[k].length<=1024))throw Error('Invalid Meta configuration');return c;}
function verifySignature(raw,signature,secret){if(!Buffer.isBuffer(raw)||typeof signature!=='string'||!/^sha256=[a-f0-9]{64}$/i.test(signature))return false;const expected=createHmac('sha256',secret).update(raw).digest();return timingSafeEqual(expected,Buffer.from(signature.slice(7),'hex'));}
// Explicit injected HTTP client only. No global fetch, implicit network call, redirect or automatic replay.
function createGraphSender(config,http,{timeoutMs=5000}={}){
 const c=checkConfig(config);if(typeof http!=='function'||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>10000)throw Error('Invalid outbound adapter');
 const url='https://graph.facebook.com/'+c.version+'/'+c.phoneId+'/messages';
 return async function sendText(to,body){
  if(!senderId(to)||typeof body!=='string'||!body.trim()||body.length>4096)throw Error('Invalid outbound message');
  const controller=new AbortController();let timeout;
  try{
   const network=Promise.resolve().then(()=>http(url,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+c.accessToken,'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to,type:'text',text:{preview_url:false,body}})}));
   const operation=network.then(async r=>{
    if(!r?.ok)return {status:r?.status===429?'rate-limited':r?.status>=400&&r?.status<500?'rejected':'uncertain'};
    const data=await r.json();return typeof data?.messages?.[0]?.id==='string'?{status:'accepted'}:{status:'uncertain'};
   });
   return await Promise.race([operation,new Promise(resolve=>{timeout=setTimeout(()=>{controller.abort();resolve({status:'uncertain'})},timeoutMs)})]);
  }catch{return {status:'uncertain'}}finally{clearTimeout(timeout)}
 };
}
function extractMessages(obj,c,nowSeconds){
 if(obj?.object!=='whatsapp_business_account'||!Array.isArray(obj.entry)||!obj.entry.length||obj.entry.length>MAX_MESSAGES)throw Error('Invalid object');
 const result=[];let total=0;
 for(const entry of obj.entry){
  if(entry?.id!==c.wabaId||!Array.isArray(entry.changes)||entry.changes.length>MAX_MESSAGES)throw Error('Unexpected WABA');
  for(const change of entry.changes){
   if(change?.field!=='messages')throw Error('Unsupported field');
   const value=change.value;
   if(value?.messaging_product!=='whatsapp'||value?.metadata?.phone_number_id!==c.phoneId)throw Error('Unexpected phone ID');
   if(value.messages===undefined)continue; // status receipts aren't inbound requests
   if(!Array.isArray(value.messages)||value.messages.length>MAX_MESSAGES)throw Error('Invalid message array');
   for(const m of value.messages){
    if(++total>MAX_MESSAGES)throw Error('Too many messages');
    if(!senderId(m?.from)||typeof m.id!=='string'||!/^wamid\.[A-Za-z0-9_.=+\/-]{1,506}$/.test(m.id)||typeof m.timestamp!=='string'||!/^\d{1,12}$/.test(m.timestamp))throw Error('Invalid message');
    const ts=Number(m.timestamp);if(!Number.isSafeInteger(ts)||ts>nowSeconds+FUTURE_SKEW_SEC)throw Error('Invalid timestamp');
    if(nowSeconds-ts>=WINDOW_SEC)continue; // no out-of-window replies or template sends
    if(m.type!=='text')continue; // do not pull media, contact or location data
    if(typeof m.text?.body!=='string'||m.text.body.length>160)continue;
    result.push({from:m.from,id:m.id,body:m.text.body,timestamp:ts});
   }
  }
 }
 return result;
}
// Only the explicitly marked fixture is callable in this branch. Production is fail-closed,
// even when credentials are supplied: persistent replay controls and verified account linking are not yet implemented.
function createMetaWebhook({mode='disabled',config,http,resolveLinkedIdentity,agent,now=Date.now,supportRoute,timeoutMs,linkStore,testRecipient}={}){
 const sandbox=mode==='meta-test-sandbox';
 if(mode!=='fixture'&&!sandbox)return {status:'NOT_CONNECTED',handle:async()=>json(503,{status:'NOT_CONNECTED'})};
 const c=checkConfig(config);
 if(sandbox&&(c.wabaId!=='1364834919046339'||c.phoneId!=='1549533331577899'||!senderId(testRecipient)||linkStore))throw Error('Invalid Wakad Meta test sandbox configuration');
 if((!sandbox&&!['verifyToken','appSecret','accessToken'].every(k=>c[k].startsWith('fixture-')))||typeof resolveLinkedIdentity!=='function'||agent?.status!=='SIMULATION_ONLY'||typeof supportRoute!=='string'||!/^https:\/\/wakad-circle\.web\.app\/?$/.test(supportRoute))throw Error('Only synthetic provider and verified local help route allowed in fixture');
 const send=createGraphSender(c,http,{timeoutMs}),seen=new Map(),stopped=new Set(),recipientTails=new Map();
 async function handle(req){
  if(req?.method==='GET'){
   const q=req.query;if(!(q instanceof URLSearchParams)||['hub.mode','hub.verify_token','hub.challenge'].some(k=>q.getAll(k).length!==1))return plain(400,'Bad request');
   const challenge=q.get('hub.challenge');if(q.get('hub.mode')!=='subscribe'||!equalText(q.get('hub.verify_token'),c.verifyToken))return plain(403,'Forbidden');
   if(!/^\d{1,20}$/.test(challenge))return plain(400,'Bad challenge');return plain(200,challenge);
  }
  if(req?.method!=='POST')return plain(405,'Method not allowed');
  const raw=req.rawBody;if(!Buffer.isBuffer(raw)||raw.length>MAX_BYTES)return plain(413,'Invalid payload size');
  if(!verifySignature(raw,req.signature,c.appSecret))return plain(403,'Forbidden');
  const clock=Math.floor(now()/1000);let events;
  try{events=extractMessages(JSON.parse(raw.toString('utf8')),c,clock)}catch{return plain(400,'Invalid webhook')}
  let processed=0,duplicates=0,blocked=0;
  for(const m of events){
   if(sandbox&&m.from!==testRecipient){blocked++;continue} // no replies, identity resolution or order side effects for outsiders
   const key=sha(c.wabaId+':'+c.phoneId+':'+m.id);
   if(seen.has(key)){duplicates++;continue}
   if(seen.size>=MAX_EVENTS){blocked++;continue} // no eviction/replay in fixture
   seen.set(key,'processing'); // claim before any asynchronous work
   const recipientKey=sha(m.from);
   const job=(recipientTails.get(recipientKey)||Promise.resolve()).then(async()=>{try{
    if(Math.floor(now()/1000)-m.timestamp>=WINDOW_SEC){seen.set(key,'expired');return;}
    const cmd=m.body.trim().toUpperCase();let reply,outboxClaim=null;
    const linkCommand=m.body.trim().match(/^LINK ([A-Za-z0-9_-]{32})$/i);
    if(linkCommand&&linkStore){const linked=await linkStore.consumeLink(m.from,linkCommand[1]);if(linked)stopped.delete(recipientKey);reply=linked?'Wakad account linked. MENU to browse.':'Invalid, expired or used linking challenge.';}
    else if(cmd==='STOP'){if(linkStore)await linkStore.optOut(m.from);stopped.add(recipientKey);reply=linkStore?'Replies stopped. Re-link from your verified Wakad account to resume. No marketing messages.':'Replies stopped. Send START to resume. No marketing messages.';}
    else if((stopped.has(recipientKey)||(linkStore&&await linkStore.linkStatus(m.from)==='opted-out'))&&cmd!=='START'){seen.set(key,'suppressed');return;}
    else{
     const link=await resolveLinkedIdentity(m.from),stored=linkStore?await linkStore.resolve(m.from):null;
     // A signed sender ID proves receipt context, NOT that a Wakad account is linked.
     if((linkStore&&(!stored||stored.uid!==link?.uid))||!link?.verifiedAccountLink||link.synthetic!==true||link.waId!==m.from||typeof link.contact!=='string'||!link.contact)reply='Link and verify your Wakad account in '+supportRoute+' before ordering.';
     else if(cmd==='START'){stopped.delete(recipientKey);reply='Replies resumed for your order conversation. MENU or HUMAN for assistance.';}
     else if(cmd==='HUMAN')reply='No live staff handoff is connected in this prototype. For staff assistance use the verified store contact in '+supportRoute;
     else {const answer=await agent.onMessage({source:'SIMULATION_ONLY',contact:link.contact,id:key,body:m.body});reply=answer.text;if(linkStore){if(!answer.outboxId){seen.set(key,'suppressed');return;}outboxClaim=await linkStore.claimOutbox(answer.outboxId,m.from);if(!outboxClaim){seen.set(key,'suppressed');return;}reply=outboxClaim.text;}else if(['HELP','HI','HELLO'].includes(cmd))reply+='\nHUMAN for staff contact route; STOP to suppress replies.';}
    }
    // Linked fixture only. No unsolicited sends, payment details, marketing, or blind re-send.
    if(Math.floor(now()/1000)-m.timestamp>=WINDOW_SEC){seen.set(key,'expired');return;}
    const outcome=await send(m.from,sandbox?'[Rupesh Traders test only — no real order] '+reply:reply);if(outboxClaim)await linkStore.finalizeOutbox(outboxClaim,outcome.status);seen.set(key,outcome.status);processed++;
   }catch{seen.set(key,'uncertain');blocked++;}});
   recipientTails.set(recipientKey,job);await job; if(recipientTails.get(recipientKey)===job)recipientTails.delete(recipientKey);
  }
  return json(200,{processed,duplicates,blocked}); // fixture acknowledgement; no repeated mutations/sends
 }
 return {status:sandbox?'META_TEST_SANDBOX_ONLY':'FIXTURE_ONLY_NOT_CONNECTED',handle};
}
// Adapter for a future explicitly mounted HTTP route. Never listens on a port itself.
function createNodeWebhookHandler(webhook){
 return async function handleNode(req,res){
  let result;
  try{
   const url=new URL(req.url,'https://webhook.invalid');
   if(url.pathname!=='/webhooks/whatsapp')result=plain(404,'Not found');
   else if(webhook.status==='NOT_CONNECTED')result=json(503,{status:'NOT_CONNECTED'});
   else if(req.method==='GET')result=await webhook.handle({method:'GET',query:url.searchParams});
   else if(req.method==='POST'){
    const length=req.headers?.['content-length'];
    if(length!==undefined&&(!/^\d+$/.test(String(length))||Number(length)>MAX_BYTES))result=plain(413,'Invalid payload size');
    else{
     const chunks=[];let size=0;
     for await(const chunk of req){const b=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);size+=b.length;if(size>MAX_BYTES){result=plain(413,'Invalid payload size');break}chunks.push(b)}
     if(!result)result=await webhook.handle({method:'POST',rawBody:Buffer.concat(chunks),signature:req.headers?.['x-hub-signature-256']});
    }
   }else result=plain(405,'Method not allowed');
  }catch{result=plain(400,'Invalid request')}
  res.writeHead(result.status,{'Content-Type':result.contentType,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(result.body);
 };
}
module.exports={createMetaWebhook,createGraphSender,verifySignature,createNodeWebhookHandler,extractMessages,checkConfig};
