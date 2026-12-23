'use strict';
// Synthetic Firestore/SDK boundary. Never loads real Firebase SDKs, config or credentials.
const Module=require('node:module');
const assert=require('node:assert/strict');
const {createWhatsAppAgent}=require('../../functions/whatsapp-agent.cjs');
const {orderChannel}=require('../../dist/cloud-session.js');
function createSyntheticBackend(){
 const records=new Map([['products/1',{id:1,name:'Demo rice',price:20,stock:5,revision:0}],['products/2',{id:2,name:'Demo tea',price:50,stock:5,revision:0}]]);
 const ref=path=>({path,id:path.split('/').at(-1),doc:id=>ref(path+'/'+id),collection:id=>ref(path+'/'+id)});
 const snap=(path,data)=>({id:path.split('/').at(-1),exists:data!==undefined,ref:ref(path),data:()=>structuredClone(data)});
 const orders=()=>[...records].filter(([path])=>path.startsWith('orders/')).map(([path,d])=>snap(path,d)).sort((a,b)=>String(b.data().date).localeCompare(String(a.data().date)));
 const listeners=new Set();
 const notify=()=>{for(const l of listeners)l({docs:orders(),metadata:{fromCache:false}})};
 let tail=Promise.resolve();
 const db={collection:ref,doc:ref,runTransaction(fn){const p=tail.then(async()=>{
  const staged=new Map(records);
  const tx={get:async r=>snap(r.path,staged.get(r.path)),getAll:async(...rs)=>rs.map(r=>snap(r.path,staged.get(r.path))),set:(r,d)=>staged.set(r.path,structuredClone(d)),update:(r,d)=>staged.set(r.path,{...staged.get(r.path),...structuredClone(d)})};
  const value=await fn(tx);records.clear();for(const [k,v]of staged)records.set(k,v);notify();return value;
 });tail=p.catch(()=>{});return p;}};
 class HttpsError extends Error{constructor(code,message){super(message);this.code=code}}
 const old=Module._load,idx=require.resolve('../../functions/index.cjs'),prior=require.cache[idx];
 delete require.cache[idx];
 let api;
 try{
  Module._load=function(name,...args){switch(name){
   case 'firebase-admin/app':return {initializeApp(){}};
   case 'firebase-admin/firestore':return {getFirestore:()=>db,FieldValue:{serverTimestamp:()=>0}};
   case 'firebase-functions/v2/https':return {onCall:(_options,run)=>({run}),HttpsError};
   case 'firebase-functions/v2/firestore':return {onDocumentCreated:()=>{},onDocumentUpdated:()=>{}};
   default:return old.call(this,name,...args);
  }};
  api=require('../../functions/index.cjs');
 }finally{Module._load=old;delete require.cache[idx];if(prior)require.cache[idx]=prior;}
 const identity={uid:'synthetic-customer',name:'Demo customer',verified:true,synthetic:true,addresses:[{label:'Demo home',name:'Demo customer',address:'Synthetic demo address only',pin:'411057'}]};
 let loseResponse=false,submissions=0;
 const provider={status:'SIMULATION_ONLY'};
 const getCatalog=async()=>[...records].filter(([k])=>k.startsWith('products/')).map(([,v])=>structuredClone(v));
 const submitOrder=async(actor,payload)=>{
  assert.equal(actor.uid,identity.uid);submissions++;
  const result=await api.placeOrder.run({auth:{uid:actor.uid,token:{phone_number:'synthetic-phone-verified'}},data:payload});
  if(loseResponse){loseResponse=false;throw Error('Simulated lost acknowledgment');}return result;
 };
 const agent=createWhatsAppAgent({provider,resolveIdentity:async contact=>contact==='demo-linked'?identity:null,getCatalog,submitOrder});
 const sdk={collection:(_db,name)=>name,orderBy:(...args)=>['orderBy',...args],limit:n=>['limit',n],where:(...args)=>['where',...args],query:(...args)=>args,onSnapshot(q,_options,next){
   assert.deepEqual(q,['orders',['orderBy','date','desc'],['limit',100]]);
   listeners.add(next);next({docs:orders(),metadata:{fromCache:false}});return()=>listeners.delete(next);
 },getDocsFromServer:async()=>({docs:orders(),metadata:{fromCache:false}})};
 const startOwnerDashboard=onOrders=>{const channel=orderChannel({sdk,db:{},onOrders,onState:()=>{},onError:e=>{throw e}});channel.start({uid:'synthetic-owner'},true);return channel;};
 let n=0;const message=(body,contact='demo-linked',id='demo-'+(++n))=>agent.onMessage({source:'SIMULATION_ONLY',id,contact,body});
 return {agent,message,records,identity,getCatalog,submitOrder,orders:()=>orders().map(d=>({id:d.id,...d.data()})),startOwnerDashboard,loseNextAcknowledgment:()=>loseResponse=true,submissionCount:()=>submissions};
}
module.exports={createSyntheticBackend};
