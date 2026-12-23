'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{createHmac}=require('node:crypto');
const {createWhatsAppState}=require('../functions/whatsapp-state.cjs');
const {createWhatsAppAgent}=require('../functions/whatsapp-agent.cjs');
const {createMetaWebhook}=require('../functions/whatsapp-meta-adapter.cjs');
const {createSyntheticBackend}=require('./fixtures/whatsapp-simulator.cjs');
const initial=Date.parse('2026-12-23T12:00:00Z'),sender='15550100000'; // synthetic invalid area-code fixture, not a real contact
function fakeDb(){let records=new Map(),tail=Promise.resolve();return {doc:path=>({path}),records:()=>records,runTransaction(fn){const p=tail.then(async()=>{const next=new Map(records);let writing=false;const tx={get:async ref=>{assert.equal(writing,false,'Firestore transactions read before write');return {exists:next.has(ref.path),data:()=>structuredClone(next.get(ref.path))}},set:(ref,value)=>{writing=true;next.set(ref.path,structuredClone(value))}};const r=await fn(tx);records=next;return r});tail=p.catch(()=>{});return p}}}
const auth=(now,uid='synthetic-customer')=>({uid,token:{phone_number:'+'+sender,auth_time:Math.floor(now/1000)}});
test('link challenges require recent verified auth, correct sender and tenant, one-use atomically, expiry, unlink and opt-out',async()=>{
 let clock=initial;const db=fakeDb(),state=createWhatsAppState({db,tenantId:'wakad-kissan',now:()=>clock}),other=createWhatsAppState({db,tenantId:'other',now:()=>clock});
 await assert.rejects(state.requestLink({uid:'x',token:{phone_number:'+'+sender}}),/verified/);
 let c=await state.requestLink(auth(clock));assert.equal(await state.consumeLink('15550100001',c.challenge),false);assert.equal(await other.consumeLink(sender,c.challenge),false);
 const attempts=await Promise.all([state.consumeLink(sender,c.challenge),state.consumeLink(sender,c.challenge)]);assert.equal(attempts.filter(Boolean).length,1);assert.deepEqual(await state.resolve(sender),{uid:'synthetic-customer',verifiedAccountLink:true});
 const conflict=await state.requestLink(auth(clock,'different-account'));assert.equal(await state.consumeLink(sender,conflict.challenge),false);
 const prior=await state.requestLink(auth(clock));await state.optOut(sender);assert.equal(await state.resolve(sender),null);assert.equal(await state.linkStatus(sender),'opted-out');assert.equal(await state.consumeLink(sender,prior.challenge),false);
 c=await state.requestLink(auth(clock));assert.equal(await state.consumeLink(sender,c.challenge),true);const unused=await state.requestLink(auth(clock));await state.unlink(auth(clock));assert.equal(await state.resolve(sender),null);assert.equal(await state.consumeLink(sender,unused.challenge),false);
 c=await state.requestLink(auth(clock));clock+=300001;assert.equal(await state.consumeLink(sender,c.challenge),false);
});
test('atomic session lease, replay and outbox claim, uncertainty and unlink blocks queued replies',async()=>{
 let clock=initial;const state=createWhatsAppState({db:fakeDb(),tenantId:'wakad-kissan',now:()=>clock}),c=await state.requestLink(auth(clock));await state.consumeLink(sender,c.challenge);
 const first=await state.begin({uid:'synthetic-customer',sender,id:'a'});assert.equal(first.status,'claimed');assert.equal((await state.begin({uid:'synthetic-customer',sender,id:'b'})).status,'busy');assert.equal((await state.begin({uid:'synthetic-customer',sender,id:'a'})).status,'duplicate');
 first.revision=await state.checkpoint(first,{pending:{attempted:true,requestId:'stable'}});clock+=120001;
 const second=await state.begin({uid:'synthetic-customer',sender,id:'b'});assert.equal(second.state.pending.requestId,'stable');await assert.rejects(state.complete(first,{},'old'),/lease lost/);
 await state.complete(second,{last:'ok'},'Reply');const claims=await Promise.all([state.claimOutbox('b',sender),state.claimOutbox('b',sender)]);assert.equal(claims.filter(Boolean).length,1);assert.equal(await state.finalizeOutbox(claims.find(Boolean),'uncertain'),true);assert.equal(await state.claimOutbox('b',sender),null);
 const third=await state.begin({uid:'synthetic-customer',sender,id:'c'});await state.complete(third,{items:[[1,1]],fulfillment:{fulfillment:'pickup'}},'Queued');await state.unlink(auth(clock));assert.equal(await state.claimOutbox('c',sender),null);const fresh=await state.requestLink(auth(clock));await state.consumeLink(sender,fresh.challenge);const reset=await state.begin({uid:'synthetic-customer',sender,id:'d'});assert.deepEqual(reset.state,{});
});
const config={wabaId:'1234',phoneId:'5678',version:'v99.0',verifyToken:'fixture-verify-token',appSecret:'fixture-app-secret',accessToken:'fixture-access-token'};
function scenario(){
 let clock=initial,serial=0;const db=fakeDb(),state=createWhatsAppState({db,tenantId:'wakad-kissan',now:()=>clock}),backend=createSyntheticBackend(),out=[];
 const actor=async contact=>contact==='durable-linked'&&await state.resolve(sender)?{...backend.identity,waSender:sender}:null;
 const build=(store=state)=>createMetaWebhook({mode:'fixture',config,linkStore:state,now:()=>clock,supportRoute:'https://wakad-circle.web.app/',resolveLinkedIdentity:async from=>from===sender&&await state.resolve(from)?{verifiedAccountLink:true,synthetic:true,waId:from,contact:'durable-linked',uid:backend.identity.uid}:null,agent:createWhatsAppAgent({provider:{status:'SIMULATION_ONLY'},resolveIdentity:actor,getCatalog:backend.getCatalog,submitOrder:backend.submitOrder,stateStore:store}),http:async(_url,opt)=>{out.push(JSON.parse(opt.body).text.body);return {ok:true,status:200,json:async()=>({messages:[{id:'fixture'}]})}}});
 const request=(body,id='wamid.durable'+(++serial),from=sender)=>{const rawBody=Buffer.from(JSON.stringify({object:'whatsapp_business_account',entry:[{id:config.wabaId,changes:[{field:'messages',value:{messaging_product:'whatsapp',metadata:{phone_number_id:config.phoneId},messages:[{id,from,timestamp:String(Math.floor(clock/1000)),type:'text',text:{body}}]}}]}]}));return {method:'POST',rawBody,signature:'sha256='+createHmac('sha256',config.appSecret).update(rawBody).digest('hex')}};
 return {state,backend,out,build,request,last:()=>out.at(-1),advance:n=>clock+=n,auth:()=>auth(clock)};
}
test('signed link -> durable basket/quote -> canonical checkout -> owner query -> durable outbox suppresses replay across restart',async()=>{
 const h=scenario();let w=h.build(),visible=[];const dashboard=h.backend.startOwnerDashboard(rows=>visible=rows);
 try{await w.handle(h.request('ADD 1 2'));assert.match(h.last(),/Link and verify/);
 const c=await h.state.requestLink(h.auth());await w.handle(h.request('LINK '+c.challenge,undefined,'15550100001'));assert.match(h.last(),/Invalid/);await w.handle(h.request('LINK '+c.challenge));assert.match(h.last(),/account linked/);
 await w.handle(h.request('ADD 1 2'));w=h.build();await w.handle(h.request('PICKUP 30'));await w.handle(h.request('CHECKOUT'));assert.match(h.last(),/Total ₹40.00/);
 const code=h.last().match(/CONFIRM ([A-F0-9]{8})/)[1],confirm=h.request('CONFIRM '+code,'wamid.confirm-durable');await w.handle(confirm);assert.match(h.last(),/Order submitted/);assert.equal(h.backend.orders().length,1);assert.equal(visible[0].status,'Pending confirmation');assert.equal(h.backend.records.get('products/1').stock,3);
 const sent=h.out.length;w=h.build();await w.handle(confirm);assert.equal(h.out.length,sent);assert.equal(h.backend.submissionCount(),1);
 await w.handle(h.request('STOP'));w=h.build();const stopped=h.out.length;await w.handle(h.request('MENU'));assert.equal(h.out.length,stopped);
 }finally{dashboard.stop()}
});
test('crash after canonical checkout before session completion: checkpoint preserves same request ID; no duplicate inventory after restart',async()=>{
 const h=scenario();let w=h.build();const c=await h.state.requestLink(h.auth());await w.handle(h.request('LINK '+c.challenge));await w.handle(h.request('ADD 1 2'));await w.handle(h.request('PICKUP 30'));await w.handle(h.request('CHECKOUT'));const code=h.last().match(/CONFIRM ([A-F0-9]{8})/)[1];
 const crashStore={...h.state,complete:async()=>{throw Error('Synthetic process stopped before durable completion')}};
 w=h.build(crashStore);await w.handle(h.request('CONFIRM '+code));assert.equal(h.backend.orders().length,1);assert.equal(h.backend.records.get('products/1').stock,3);
 h.advance(120001);w=h.build();await w.handle(h.request('ADD 2 1'));assert.match(h.last(),/uncertain/);
 await w.handle(h.request('CONFIRM '+code));assert.match(h.last(),/Order submitted/);assert.equal(h.backend.orders().length,1);assert.equal(h.backend.records.get('products/1').stock,3);assert.equal(h.backend.submissionCount(),2);
});
