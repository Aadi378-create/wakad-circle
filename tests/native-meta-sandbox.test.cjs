'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),{createHmac}=require('node:crypto'),{Readable}=require('node:stream'),{createSandbox,ids}=require('../scripts/native-meta-sandbox.cjs'),{createNodeWebhookHandler}=require('../functions/meta-test-transport.cjs');
const recipient='00000000001',env={...process.env,WAKAD_META_TEST_ENABLED:'1',WAKAD_META_WABA_ID:ids.wabaId,WAKAD_META_PHONE_ID:ids.phoneId,WAKAD_META_APP_ID:ids.appId,WAKAD_META_TEST_RECIPIENT:recipient,WAKAD_META_GRAPH_VERSION:'v99.0',WAKAD_META_VERIFY_TOKEN:'fixture-verify-token',WAKAD_META_APP_SECRET:'fixture-app-secret',WAKAD_META_ACCESS_TOKEN:'fixture-access-token'};
let sandbox;after(async()=>{await sandbox?.db?.terminate()});
test('signed Meta parity: shared website-first conversation, durable replay and fresh reviewed checkout after restart',async()=>{
 const replies=[];const transport=async(url,args)=>{assert.equal(url,'https://graph.facebook.com/v99.0/'+ids.phoneId+'/messages');const p=JSON.parse(args.body);assert.equal(p.to,recipient);assert.match(p.text.body,/^\[Rupesh Traders \| DEMO ONLY/);replies.push(p.text.body);return {ok:true,json:async()=>({messages:[{id:'synthetic'}]})}};
 sandbox=await createSandbox(env,transport);let handler=createNodeWebhookHandler(sandbox);
 const disabled=await createSandbox({},null);assert.equal((await disabled.handle({method:'GET'})).status,503);
 let serial=0;
 async function say(body,{from=recipient,waba=ids.wabaId,phone=ids.phoneId,id='wamid.synthetic'+(++serial),bad=false}={}){
 const rawBody=Buffer.from(JSON.stringify({object:'whatsapp_business_account',entry:[{id:waba,changes:[{field:'messages',value:{messaging_product:'whatsapp',metadata:{phone_number_id:phone},messages:[{from,id,timestamp:String(Math.floor(Date.now()/1000)),type:'text',text:{body}}]}}]}]}));
 const req=Readable.from([rawBody.subarray(0,13),rawBody.subarray(13)]);req.url='/webhooks/whatsapp';req.method='POST';req.headers={'content-length':String(rawBody.length),'x-hub-signature-256':bad?'sha256='+'00'.repeat(64):'sha256='+createHmac('sha256',env.WAKAD_META_APP_SECRET).update(rawBody).digest('hex')};let status;await handler(req,{writeHead:s=>status=s,end(){}});return status}
 assert.equal(await say('hi',{phone:'1'}),400);assert.equal(await say('hi',{waba:'1'}),400);assert.equal(await say('hi',{bad:true}),403);await say('hi',{from:'00000000002'});assert.equal(replies.length,0);
 await say('hi');assert.match(replies.at(-1),/shop website/);assert.match(replies.at(-1),/https:\/\/wakad-circle.web.app\//);
 await say('confirm');assert.match(replies.at(-1),/basket is empty/);await say('what is in my basket?');assert.match(replies.at(-1),/basket is empty/);
 await say('groceries under 100');assert.match(replies.at(-1),/atta/);assert.match(replies.at(-1),/#products-section/);
 await say('price of milk and atta');assert.match(replies.at(-1),/Amul Taaza/);assert.match(replies.at(-1),/atta/);await say('do you have milk');assert.match(replies.at(-1),/current availability/);for(const msg of ['delivery','do doodh ke packet','make it 3','make it 2','haan','what is in my basket?'])assert.equal(await say(msg),200);
 assert.match(replies.at(-1),/₹525/);await say('confirm');assert.match(replies.at(-1),/review before placing/);
 assert.equal((await sandbox.db.collection('orders').get()).size,0);
 sandbox=await createSandbox(env,transport);handler=createNodeWebhookHandler(sandbox);
 await say('confirm order',{id:'wamid.same'});assert.match(replies.at(-1),/SIMULATED UPI ONLY/);assert.doesNotMatch(replies.at(-1),/@|axisbank/);
 const first=await sandbox.db.collection('orders').where('source','==','whatsapp').get();assert.equal(first.size,1);assert.equal(first.docs[0].data().total,525);assert.equal(first.docs[0].data().paymentStatus,'Unpaid');assert.equal(first.docs[0].data().prepaidRequired,true);assert.equal((await sandbox.db.doc('products/898989').get()).data().stock,8);
 const count=replies.length;sandbox=await createSandbox(env,transport);handler=createNodeWebhookHandler(sandbox);await say('confirm order',{id:'wamid.same'});assert.equal(replies.length,count);assert.equal((await sandbox.db.collection('orders').get()).size,1);
 await say('reset');await say('repeat last order');assert.match(replies.at(-1),/editable basket/);assert.equal((await sandbox.db.collection('orders').get()).size,1);
 await say('human help');assert.match(replies.at(-1),/not connected to a live staff inbox/);
 await say('stop');const stopped=replies.length;sandbox=await createSandbox(env,transport);handler=createNodeWebhookHandler(sandbox);await say('status');assert.equal(replies.length,stopped);
 await say('start');await say('where is my order?');assert.match(replies.at(-1),/Pending confirmation/);
 const events=await sandbox.db.collection('demoMetaEvents').get();assert.ok(events.size>5);assert.ok(events.docs.every(d=>!['processing','dispatching'].includes(d.data().state)));
});
