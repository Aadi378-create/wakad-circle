'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{createHmac}=require('node:crypto'),{Readable}=require('node:stream');
const {createMetaWebhook,createGraphSender,createNodeWebhookHandler}=require('../functions/whatsapp-meta-adapter.cjs');
const {createSyntheticBackend}=require('./fixtures/whatsapp-simulator.cjs');
const config={wabaId:'1234',phoneId:'5678',version:'v99.0',verifyToken:'fixture-verify-token',appSecret:'fixture-app-secret',accessToken:'fixture-access-token'};
const NOW=Date.parse('2026-12-23T12:00:00Z'),sender='00000000001';
const signed=raw=>'sha256='+createHmac('sha256',config.appSecret).update(raw).digest('hex');
const post=obj=>{const rawBody=Buffer.from(JSON.stringify(obj));return {method:'POST',rawBody,signature:signed(rawBody)}};
function envelope(body,{id='wamid.Abc1',from=sender,waba=config.wabaId,phone=config.phoneId,timestamp=String(NOW/1000),type='text'}={}){
 return {object:'whatsapp_business_account',entry:[{id:waba,changes:[{field:'messages',value:{messaging_product:'whatsapp',metadata:{phone_number_id:phone},messages:[{id,from,timestamp,type,text:{body}}]}}]}]};
}
function setup(){
 const backend=createSyntheticBackend(),out=[];let serial=0;
 const webhook=createMetaWebhook({mode:'fixture',config,agent:backend.agent,now:()=>NOW,supportRoute:'https://wakad-circle.web.app/',resolveLinkedIdentity:async from=>from===sender?{verifiedAccountLink:true,synthetic:true,waId:from,contact:'demo-linked'}:null,http:async(url,option)=>{
  assert.equal(url,'https://graph.facebook.com/v99.0/5678/messages');assert.equal(option.method,'POST');assert.equal(option.redirect,'error');assert.equal(option.headers.Authorization,'Bearer '+config.accessToken);assert.ok(option.signal instanceof AbortSignal);
  const payload=JSON.parse(option.body);assert.equal(payload.messaging_product,'whatsapp');assert.equal(payload.type,'text');assert.equal(payload.text.preview_url,false);out.push(payload);
  return {ok:true,status:200,json:async()=>({messages:[{id:'fixture-outbound'}]})};
 }});
 const send=(body,extra={})=>webhook.handle(post(envelope(body,{id:'wamid.msg'+(++serial),...extra})));
 return {backend,out,webhook,send,last:()=>out.at(-1)?.text.body||''};
}
test('disabled default fails closed even with credentials; GET validates exactly one token and challenge',async()=>{
 assert.equal((await createMetaWebhook({mode:'production',config}).handle({method:'GET'})).status,503);
 const {webhook}=setup();const q=new URLSearchParams({'hub.mode':'subscribe','hub.challenge':'123456','hub.verify_token':config.verifyToken});
 assert.deepEqual(await webhook.handle({method:'GET',query:q}),{status:200,contentType:'text/plain',body:'123456'});
 q.set('hub.verify_token','wrong');assert.equal((await webhook.handle({method:'GET',query:q})).status,403);
 q.append('hub.verify_token',config.verifyToken);assert.equal((await webhook.handle({method:'GET',query:q})).status,400);
});
test('signed raw-body HTTP handler and exact WABA/phone reject mismatch, bad signature, oversize and mixed batch before effects',async()=>{
 const h=setup(),request=post(envelope('MENU'));
 const req=Readable.from([request.rawBody.subarray(0,10),request.rawBody.subarray(10)]);req.url='/webhooks/whatsapp';req.method='POST';req.headers={'content-length':String(request.rawBody.length),'x-hub-signature-256':request.signature};
 let status,body;await createNodeWebhookHandler(h.webhook)(req,{writeHead:s=>status=s,end:b=>body=b});
 assert.equal(status,200);assert.equal(JSON.parse(body).processed,1);assert.equal(h.out.length,1);
 assert.equal((await h.webhook.handle({...request,signature:'sha256='+'00'.repeat(32)})).status,403);
 assert.equal((await h.webhook.handle({...request,rawBody:Buffer.concat([request.rawBody,Buffer.from(' ')])})).status,403);
 assert.equal((await h.send('MENU',{phone:'9876'})).status,400);assert.equal((await h.send('MENU',{waba:'9999'})).status,400);
 const mixed=envelope('MENU');mixed.entry.push(...envelope('MENU',{waba:'9999'}).entry);assert.equal((await h.webhook.handle(post(mixed))).status,400);
 assert.equal((await h.webhook.handle({method:'POST',rawBody:Buffer.alloc(32769),signature:'x'})).status,413);
 assert.equal(h.out.length,1);assert.equal(h.backend.orders().length,0);
});
test('signed linked conversation submits canonical order to existing synthetic owner dashboard and concurrent duplicate confirmation is suppressed',async()=>{
 const h=setup();let rows=[];const dashboard=h.backend.startOwnerDashboard(os=>rows=os);
 try{await h.send('FIND rice');assert.match(h.last(),/Demo rice/);await h.send('ADD 1 2');await h.send('PICKUP 30');await h.send('CHECKOUT');
 assert.match(h.last(),/Total ₹40.00/);const code=h.last().match(/CONFIRM ([A-F0-9]{8})/)[1];
 const confirm=post(envelope('CONFIRM '+code,{id:'wamid.same-confirm'}));
 const results=await Promise.all([h.webhook.handle(confirm),h.webhook.handle(confirm)]);
 assert.equal(results.map(r=>JSON.parse(r.body).duplicates).reduce((a,b)=>a+b),1);assert.equal(h.backend.orders().length,1);assert.equal(h.backend.records.get('products/1').stock,3);assert.equal(rows[0].status,'Pending confirmation');assert.equal(rows[0].paymentStatus,'Unpaid');assert.match(h.last(),/Order submitted/);assert.equal(h.backend.submissionCount(),1);
 await h.webhook.handle(confirm);assert.equal(h.backend.submissionCount(),1);
 }finally{dashboard.stop()}
});
test('unlinked sender cannot order; stale events, non-text, opt-out and human route are safe',async()=>{
 const h=setup();await h.send('ADD 1 1',{from:'00000000002'});assert.match(h.last(),/Link and verify/);assert.equal(h.backend.orders().length,0);
 const count=h.out.length;await h.send('MENU',{timestamp:String(NOW/1000-86400)});assert.equal(h.out.length,count);
 await h.send('MENU',{type:'image'});assert.equal(h.out.length,count);
 await h.send('STOP');assert.match(h.last(),/Replies stopped/);const stopped=h.out.length;await h.send('MENU');assert.equal(h.out.length,stopped);
 await h.send('START');assert.match(h.last(),/resumed/);await h.send('HELP');assert.match(h.last(),/HUMAN for staff contact route/);await h.send('HUMAN');assert.match(h.last(),/No live staff handoff/);assert.match(h.last(),/wakad-circle.web.app/);
});
test('Graph sender uses fixed URL, validates recipient, bounds timeout and never retries uncertain send',async()=>{
 let calls=0;const send=createGraphSender(config,async(_u,o)=>{calls++;assert.equal(o.redirect,'error');return new Promise(()=>{})},{timeoutMs:20});
 assert.deepEqual(await send(sender,'Reply'),{status:'uncertain'});assert.equal(calls,1);
 await assert.rejects(send('untrusted-url','text'),/Invalid outbound/);assert.equal(calls,1);
 const limited=createGraphSender(config,async()=>({ok:false,status:429}));assert.deepEqual(await limited(sender,'Reply'),{status:'rate-limited'});
 const serverError=createGraphSender(config,async()=>({ok:false,status:503}));assert.deepEqual(await serverError(sender,'Reply'),{status:'uncertain'});
});
