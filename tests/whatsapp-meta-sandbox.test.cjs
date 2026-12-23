'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{createHmac}=require('node:crypto'),{Readable}=require('node:stream');
const {createSandbox,ASSIGNED}=require('../scripts/whatsapp-meta-sandbox.cjs');
const {createNodeWebhookHandler}=require('../functions/whatsapp-meta-adapter.cjs');
const NOW=Date.parse('2026-12-23T12:00:00Z'),recipient='00000000001';
const config={WAKAD_META_TEST_ENABLED:'1',WAKAD_META_WABA_ID:ASSIGNED.wabaId,WAKAD_META_PHONE_ID:ASSIGNED.phoneId,WAKAD_META_APP_ID:ASSIGNED.appId,WAKAD_META_GRAPH_VERSION:'v99.0',WAKAD_META_VERIFY_TOKEN:'fixture-verify-token',WAKAD_META_APP_SECRET:'fixture-app-secret',WAKAD_META_ACCESS_TOKEN:'fixture-access-token',WAKAD_META_TEST_RECIPIENT:recipient};
function setup(){
 const sent=[];const sandbox=createSandbox(config,async(url,opts)=>{assert.equal(url,'https://graph.facebook.com/v99.0/1549533331577899/messages');const payload=JSON.parse(opts.body);assert.equal(payload.to,recipient);assert.match(payload.text.body,/^\[Wakad test only/);sent.push(payload.text.body);return {ok:true,json:async()=>({messages:[{id:'synthetic-reply'}]})}},()=>NOW);
 const handler=createNodeWebhookHandler(sandbox.webhook);
 let sequence=0;
 async function request(body,{from=recipient,waba=ASSIGNED.wabaId,phone=ASSIGNED.phoneId,id='wamid.test'+(++sequence),signature}={}){
 const raw=Buffer.from(JSON.stringify({object:'whatsapp_business_account',entry:[{id:waba,changes:[{field:'messages',value:{messaging_product:'whatsapp',metadata:{phone_number_id:phone},messages:[{from,id,timestamp:String(NOW/1000),type:'text',text:{body}}]}}]}]}));
 const req=Readable.from([raw]);req.method='POST';req.url='/webhooks/whatsapp';req.headers={'content-length':String(raw.length),'x-hub-signature-256':signature||'sha256='+createHmac('sha256',config.WAKAD_META_APP_SECRET).update(raw).digest('hex')};
 let status,result;await handler(req,{writeHead:s=>status=s,end:b=>result=b});return {status,result};
 }
 return {...sandbox,request,sent,last:()=>sent.at(-1)};
}
test('sandbox is off by default; assigned phone, app/WABA IDs and single recipient are mandatory',async()=>{
 assert.equal((await createSandbox({},null).webhook.handle({method:'GET'})).status,503);
 for(const [key,value] of [['WAKAD_META_PHONE_ID','99'],['WAKAD_META_WABA_ID','99'],['WAKAD_META_APP_ID','99'],['WAKAD_META_TEST_RECIPIENT',''],['WAKAD_META_TEST_RECIPIENT','00000000001,00000000002']])assert.throws(()=>createSandbox({...config,[key]:value},async()=>{}));
});
test('signed inbound assigned number routes only explicitly enrolled recipient; outsiders and mismatches make no replies/orders',async()=>{
 const h=setup();assert.equal((await h.request('MENU',{from:'00000000002'})).status,200);
 assert.equal((await h.request('MENU',{phone:'1'})).status,400);assert.equal((await h.request('MENU',{waba:'1'})).status,400);assert.equal((await h.request('MENU',{signature:'sha256='+'00'.repeat(32)})).status,403);
 assert.equal(h.sent.length,0);assert.equal(h.backend.orders().length,0);
 assert.equal((await h.request('MENU')).status,200);assert.match(h.last(),/Demo rice/);
});
test('assigned test number drives canonical synthetic checkout and existing owner query, duplicate never orders twice',async()=>{
 const h=setup();let rows=[];const dashboard=h.backend.startOwnerDashboard(x=>rows=x);
 try{await h.request('ADD 1 2');await h.request('PICKUP 30');await h.request('CHECKOUT');const code=h.last().match(/CONFIRM ([A-F0-9]{8})/)[1];
 await h.request('CONFIRM '+code,{id:'wamid.same'});await h.request('CONFIRM '+code,{id:'wamid.same'});assert.equal(rows.length,1);assert.equal(rows[0].paymentStatus,'Unpaid');assert.equal(h.backend.submissionCount(),1);assert.match(h.last(),/Order submitted/);await h.request('STOP');const count=h.sent.length;await h.request('MENU');assert.equal(h.sent.length,count);
 }finally{dashboard.stop()}
});
