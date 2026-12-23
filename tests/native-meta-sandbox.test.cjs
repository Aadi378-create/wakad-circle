'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),{createHmac}=require('node:crypto'),{createSandbox,ids}=require('../scripts/native-meta-sandbox.cjs');
const recipient='00000000001',env={...process.env,WAKAD_META_TEST_ENABLED:'1',WAKAD_META_WABA_ID:ids.wabaId,WAKAD_META_PHONE_ID:ids.phoneId,WAKAD_META_APP_ID:ids.appId,WAKAD_META_TEST_RECIPIENT:recipient,WAKAD_META_GRAPH_VERSION:'v99.0',WAKAD_META_VERIFY_TOKEN:'fixture-verify-token',WAKAD_META_APP_SECRET:'fixture-app-secret',WAKAD_META_ACCESS_TOKEN:'fixture-access-token'};
let sandbox;
after(async()=>{await sandbox?.db?.terminate()});
test('native signed Meta sandbox exercises pack matching, ₹25 delivery at ₹500, canonical checkout and duplicate suppression',async()=>{
 const replies=[];sandbox=await createSandbox(env,async(url,args)=>{assert.equal(url,'https://graph.facebook.com/v99.0/'+ids.phoneId+'/messages');const p=JSON.parse(args.body);assert.equal(p.to,recipient);assert.match(p.text.body,/^\[Rupesh Traders \| DEMO ONLY/);replies.push(p.text.body);return {ok:true,json:async()=>({messages:[{id:'synthetic'}]})}});
 const disabled=await createSandbox({},null);assert.equal((await disabled.handle({method:'GET'})).status,503);
 let serial=0;
 async function say(body,{from=recipient,waba=ids.wabaId,phone=ids.phoneId,id='wamid.synthetic'+(++serial),bad=false}={}){
 const rawBody=Buffer.from(JSON.stringify({object:'whatsapp_business_account',entry:[{id:waba,changes:[{field:'messages',value:{messaging_product:'whatsapp',metadata:{phone_number_id:phone},messages:[{from,id,timestamp:String(Math.floor(Date.now()/1000)),type:'text',text:{body}}]}}]}]}));
 return sandbox.handle({method:'POST',rawBody,signature:bad?'sha256='+'00'.repeat(32):'sha256='+createHmac('sha256',env.WAKAD_META_APP_SECRET).update(rawBody).digest('hex')})}
 assert.equal((await say('hi',{phone:'1'})).status,400);assert.equal((await say('hi',{bad:true})).status,403);await say('hi',{from:'00000000002'});assert.equal(replies.length,0);
 for(const msg of ['hi','Demo Customer','9888888888','Synthetic Demo Address Wakad 411057','delivery','2 amul taza doodh','yes','cart'])await say(msg);
 assert.match(replies[0],/Welcome to Rupesh Traders/);assert.match(replies.at(-1),/Total ₹525/);
 await say('confirm',{id:'wamid.same'});await say('confirm',{id:'wamid.same'});assert.match(replies.at(-1),/Wakad Circle via Rupesh Traders/);assert.match(replies.at(-1),/SIMULATED UPI ONLY/);assert.doesNotMatch(replies.at(-1),/@|axisbank/);
 const orders=await sandbox.db.collection('orders').where('source','==','whatsapp').get();assert.equal(orders.size,1);const order=orders.docs[0].data();assert.equal(order.total,525);assert.equal(order.paymentStatus,'Unpaid');assert.equal(order.prepaidRequired,true);assert.equal((await sandbox.db.doc('products/898989').get()).data().stock,8);
 await say('stop');const n=replies.length;await say('status');assert.equal(replies.length,n);
});
