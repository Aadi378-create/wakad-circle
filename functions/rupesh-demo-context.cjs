'use strict';
// Shared synthetic context. Only the dedicated loopback Firestore emulator is permitted.
const {randomUUID}=require('node:crypto'),{createConversation}=require('./rupesh-conversation.cjs');
const PROJECT='demo-wakad-meta-sandbox',EMULATOR='127.0.0.1:8187';
const catalogSeed=[{id:898989,name:'Amul Taaza toned milk',unit:'500 ml',price:250,stock:10},{id:898990,name:'Demo basmati rice',unit:'1 kg',price:120,stock:20},{id:898991,name:'Demo whole wheat atta',unit:'1 kg',price:60,stock:20}];
function localGuard(){if(process.env.FIRESTORE_EMULATOR_HOST!==EMULATOR||process.env.GCLOUD_PROJECT!==PROJECT||process.env.GOOGLE_CLOUD_PROJECT!==PROJECT||process.env.WHATSAPP_ENABLED==='true')throw Error('Dedicated demo emulator required')}
async function getDemoBackend(){localGuard();const {nativeMetaSandbox}=require('./index.cjs');if(!nativeMetaSandbox)throw Error('Missing synthetic checkout');const {db,checkout}=nativeMetaSandbox();await db.runTransaction(async tx=>{const refs=catalogSeed.map(p=>db.doc('products/'+p.id));const docs=await tx.getAll(...refs);catalogSeed.forEach((p,i)=>{if(!docs[i].exists)tx.set(refs[i],p)})});return {db,checkout};}
function demoConversation({db,checkout,channel,ai=async()=>[],classify=async()=>null,initialSnapshot,checkpoint=async()=>{}}){
 localGuard();if(!['local','meta'].includes(channel))throw Error('Invalid synthetic channel');
 const identity={uid:channel+'-synthetic-demo',token:{phone_number:'+919888888888'}};
 let usedModel=false,conversation;
 const context={from:'919888888888',catalog:async()=>(await db.collection('products').get()).docs.map(d=>d.data()),product:async id=>(await db.doc('products/'+id).get()).data(),beginTurn:()=>{usedModel=false},ai:async text=>{if(usedModel)return [];usedModel=true;return ai(text)},place:async data=>{const requestId=(conversation.state.demoRequestId ||= randomUUID());await checkpoint(conversation.snapshot());return checkout({auth:identity,data:{...data,requestId}})},claim:async()=>{throw Error('Synthetic UPI only; no reference accepted.')},order:async id=>{const o=(await db.doc('orders/'+id).get()).data();return o?.uid===identity.uid?o:null},paymentInstruction:'SIMULATED UPI ONLY. Never pay or submit a real UTR.'};
 conversation=createConversation({context,classify,initialSnapshot});
 async function queue(text){if(typeof text!=='string'||!text.trim()||text.length>160)return 'Send a short grocery request.';if(/https?:|@|\d{6,}/i.test(text))return 'Do not submit personal or payment information. Use only the synthetic grocery demo.';return conversation.queue(text)}
 return {conversation,queue,identity};
}
module.exports={getDemoBackend,demoConversation,localGuard,PROJECT,EMULATOR};
