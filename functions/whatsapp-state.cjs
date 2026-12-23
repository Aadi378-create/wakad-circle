'use strict';
// Server-side Firestore transaction adapter. Not exported by functions/index.cjs; no production route.
// Caller supplies verified Firebase auth context and sender from a previously validated webhook.
const {createHash,randomBytes}=require('node:crypto');
const digest=x=>createHash('sha256').update(x).digest('hex');
const token=()=>randomBytes(24).toString('base64url');
const codeOK=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{32}$/.test(x);
const uidOK=x=>typeof x==='string'&&x.length>0&&x.length<=128&&!/[\x00-\x1f]/.test(x);
const senderOK=x=>typeof x==='string'&&/^\d{8,15}$/.test(x);
const validEventId=x=>typeof x==='string'&&/^[\w.=:~-]{1,150}$/.test(x);
const clone=x=>JSON.parse(JSON.stringify(x));
function safeState(x){if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Invalid session');const encoded=JSON.stringify(x);if(Buffer.byteLength(encoded)>16384)throw Error('Session too large');return JSON.parse(encoded);}
function createWhatsAppState({db,tenantId,now=Date.now}){
 if(!db||typeof db.doc!=='function'||typeof db.runTransaction!=='function'||typeof tenantId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(tenantId))throw Error('Invalid tenant/state adapter');
 const doc=(kind,key)=>db.doc('wa_'+kind+'/'+digest(tenantId+':'+key));
 const own=(x)=>x?.tenantId===tenantId;
 const ownerKey=uid=>doc('accounts',uid);
 const senderHash=sender=>digest(tenantId+':sender:'+sender);
 const linkKey=sender=>doc('links',senderHash(sender));
 const eventKey=id=>doc('events',id);
 const sessionKey=uid=>doc('sessions',uid);
 const outboxKey=id=>doc('outbox',id);
 const load=async(tx,ref)=>{const snap=await tx.get(ref);return snap.exists?snap.data():null};
 const authPhone=auth=>{const phone=auth?.token?.phone_number,at=auth?.token?.auth_time,t=Math.floor(now()/1000);if(!uidOK(auth?.uid)||typeof phone!=='string'||!/^\+[1-9]\d{7,14}$/.test(phone)||!Number.isSafeInteger(at)||at>t+30||t-at>600)throw Error('Recent verified Firebase phone sign-in required.');return phone.slice(1)};
 const currentLink=async(tx,sender)=>{if(!senderOK(sender))return null;const l=await load(tx,linkKey(sender));if(!own(l)||l.status!=='active')return null;const a=await load(tx,ownerKey(l.uid));return own(a)&&a.senderHash===l.senderHash&&a.epoch===l.epoch&&a.status==='active'?l:null};
 async function requestLink(auth){const sender=authPhone(auth),uid=auth.uid,challenge=token(),expires=now()+300000;await db.runTransaction(async tx=>{const a=await load(tx,ownerKey(uid)),existing=await load(tx,doc('challenges',challenge));if(existing)throw Error('Challenge collision');if(a&&!own(a))throw Error('Account scope error');tx.set(doc('challenges',challenge),{tenantId,uid,senderHash:senderHash(sender),epoch:a?.epoch||0,expires,used:false});});return {challenge,expires};}
 // Only invoke after signature, WABA and phone-number-ID validation; sender never comes from text.
 async function consumeLink(sender,challenge){if(!senderOK(sender)||!codeOK(challenge))return false;return db.runTransaction(async tx=>{const cref=doc('challenges',challenge),c=await load(tx,cref);if(!own(c)||c.used||c.expires<=now()||c.senderHash!==senderHash(sender))return false;
   const aref=ownerKey(c.uid),lref=linkKey(sender),a=await load(tx,aref),l=await load(tx,lref);
   if((a&&!own(a))||(l&&!own(l))||(a?.epoch||0)!==c.epoch||(a?.senderHash&&a.senderHash!==c.senderHash)||(l?.uid&&l.uid!==c.uid&&l.status!=='unlinked'))return false;
   const epoch=c.epoch+1,record={tenantId,uid:c.uid,senderHash:c.senderHash,epoch,status:'active',linkedAt:now()};tx.set(cref,{...c,used:true,consumedAt:now()});tx.set(aref,record);tx.set(lref,record);return true;
 });}
 async function linkStatus(sender){if(!senderOK(sender))return 'unlinked';return db.runTransaction(async tx=>{const l=await load(tx,linkKey(sender));return own(l)?l.status:'unlinked'});}
 async function resolve(sender){return db.runTransaction(async tx=>{const l=await currentLink(tx,sender);return l?{uid:l.uid,verifiedAccountLink:true}:null});}
 function revokeSession(tx,ref,s,uid){if(!s||!own(s))return;const prior=s.state||{},state=prior.pending?.attempted?{pending:prior.pending,items:prior.items||[],fulfillment:prior.fulfillment||null,paymentChoice:prior.paymentChoice||'cash',addressLabel:prior.addressLabel||null}:{};tx.set(ref,{tenantId,uid,state,revision:(s.revision||0)+1,lease:null,leaseUntil:0});}
 async function unlink(auth){authPhone(auth);const uid=auth.uid;return db.runTransaction(async tx=>{const aref=ownerKey(uid),a=await load(tx,aref);if(a&&!own(a))throw Error('Account scope error');const lref=a?.senderHash?doc('links',a.senderHash):null,l=lref?await load(tx,lref):null,sref=sessionKey(uid),s=await load(tx,sref);const epoch=(a?.epoch||0)+1;if(l&&own(l)&&l.uid===uid)tx.set(lref,{...l,status:'unlinked',epoch});tx.set(aref,{tenantId,uid,senderHash:null,epoch,status:'unlinked'});revokeSession(tx,sref,s,uid);return true});}
 async function optOut(sender){if(!senderOK(sender))return false;return db.runTransaction(async tx=>{const lref=linkKey(sender),l=await currentLink(tx,sender);if(!l)return false;const sref=sessionKey(l.uid),s=await load(tx,sref),next={...l,status:'opted-out',epoch:l.epoch+1};tx.set(lref,next);tx.set(ownerKey(l.uid),next);revokeSession(tx,sref,s,l.uid);return true});}
 // One processing lease per uid. A crash after checkpoint never invents a new checkout id.
 async function begin({uid,sender,id}){if(!uidOK(uid)||!validEventId(id)||!senderOK(sender))return {status:'rejected'};const lease=token();return db.runTransaction(async tx=>{
   const l=await currentLink(tx,sender);if(!l||l.uid!==uid)return {status:'rejected'};
   const er=eventKey(id),sr=sessionKey(uid),e=await load(tx,er),s=await load(tx,sr);
   if(e){if(!own(e)||e.uid!==uid)return {status:'rejected'};return {status:'duplicate',outboxId:e.status==='done'?id:null};}
   if(s&&(!own(s)||s.uid!==uid))return {status:'rejected'};
   if(s?.lease&&s.leaseUntil>now())return {status:'busy'};
   const revision=s?.revision||0,state=s?.state||{};
   tx.set(er,{tenantId,uid,senderHash:l.senderHash,status:'processing',created:now()});tx.set(sr,{tenantId,uid,revision,state,lease,leaseUntil:now()+120000});
   return {status:'claimed',uid,sender,id,lease,revision,state:clone(state)};
 });}
 async function checkpoint(claim,state){const clean=safeState(state);return db.runTransaction(async tx=>{const sr=sessionKey(claim.uid),s=await load(tx,sr),l=await currentLink(tx,claim.sender);if(!own(s)||!l||l.uid!==claim.uid||s.lease!==claim.lease||s.leaseUntil<=now()||s.revision!==claim.revision)throw Error('Session lease lost');const revision=s.revision+1;tx.set(sr,{...s,state:clean,revision,leaseUntil:now()+120000});return revision;});}
 async function complete(claim,state,reply){const clean=safeState(state);if(typeof reply!=='string'||!reply.trim()||reply.length>8000)throw Error('Invalid reply');return db.runTransaction(async tx=>{
   const sr=sessionKey(claim.uid),er=eventKey(claim.id),or=outboxKey(claim.id),s=await load(tx,sr),e=await load(tx,er),o=await load(tx,or),l=await currentLink(tx,claim.sender);
   if(!own(s)||!own(e)||o||!l||l.uid!==claim.uid||s.lease!==claim.lease||s.leaseUntil<=now()||s.revision!==claim.revision||e.status!=='processing'||e.uid!==claim.uid)throw Error('Session lease lost');
   tx.set(sr,{tenantId,uid:claim.uid,state:clean,revision:s.revision+1,lease:null,leaseUntil:0});tx.set(er,{...e,status:'done',completed:now()});
   tx.set(or,{tenantId,uid:claim.uid,senderHash:e.senderHash,status:'pending',reply,created:now()});return claim.id;
 });}
 // Outbox claims never expire into a resend: an ambiguous external acknowledgement remains uncertain.
 async function claimOutbox(id,sender){if(!validEventId(id)||!senderOK(sender))return null;const attempt=token();return db.runTransaction(async tx=>{const ref=outboxKey(id),o=await load(tx,ref),l=await currentLink(tx,sender);if(!own(o)||o.status!=='pending'||!l||l.uid!==o.uid||o.senderHash!==senderHash(sender))return null;tx.set(ref,{...o,status:'sending',attempt});return {id,attempt,text:o.reply};});}
 async function finalizeOutbox(claim,outcome){if(!['accepted','rejected','rate-limited','uncertain'].includes(outcome))throw Error('Invalid outcome');return db.runTransaction(async tx=>{const ref=outboxKey(claim.id),o=await load(tx,ref);if(!own(o)||o.status!=='sending'||o.attempt!==claim.attempt)return false;tx.set(ref,{tenantId,uid:o.uid,senderHash:o.senderHash,status:outcome,created:o.created,finished:now()});return true;});}
 return {requestLink,consumeLink,resolve,linkStatus,unlink,optOut,begin,checkpoint,complete,claimOutbox,finalizeOutbox};
}
module.exports={createWhatsAppState};
