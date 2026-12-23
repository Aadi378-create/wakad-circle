'use strict';
// Provider-independent conversation core. Prototype deliberately accepts SIMULATION_ONLY.
const {randomUUID,randomBytes}=require('node:crypto');
const {quote,fulfillmentDetails}=require('./domain.cjs');
const MAX_SESSIONS=100, MAX_EVENTS=100;
const money=n=>'₹'+Number(n).toFixed(2);
const help='Commands: MENU, FIND <product name>, ADD <item id> <qty>, REMOVE <item id>, BASKET, PICKUP <15/30/45/60/90/120>, DELIVERY <saved-address label>, PAYMENT CASH/UPI, CHECKOUT, CONFIRM <code>, STATUS, CANCEL. No card details, OTP, or new address here. HUMAN for staff contact route; STOP to suppress replies.';
function createWhatsAppAgent({provider,resolveIdentity,getCatalog,submitOrder,stateStore}){
 if(provider?.status!=='SIMULATION_ONLY')throw Error('WhatsApp provider is not connected; this prototype accepts simulated events only.');
 for(const fn of [resolveIdentity,getCatalog,submitOrder])if(typeof fn!=='function')throw Error('Missing adapter.');
 const sessions=new Map();
 const fresh=()=>({items:new Map(),fulfillment:null,paymentChoice:'cash',pending:null,last:null,events:new Map(),tail:Promise.resolve()});
 const lines=s=>Array.from(s.items,([id,qty])=>({id,qty})).sort((a,b)=>a.id-b.id);
 async function handle(s,identity,body,checkpoint=async()=>{}){
  const [command,...rest]=body.trim().split(/\s+/),arg=rest.join(' '),cmd=command.toUpperCase();
  const change=()=>{if(s.pending?.attempted)throw Error('Previous order outcome is uncertain. Retry the same confirmation or check My orders before editing.');s.pending=null;};
  const catalog=async()=>new Map((await getCatalog(identity)).map(p=>[p.id,p]));
  switch(cmd){
   case 'HI':case 'HELLO':case 'HELP':return help;
   case 'FIND':{if(!arg)throw Error('Use FIND <product name>.');const term=arg.toLowerCase(),list=[...(await catalog()).values()].filter(p=>p.stock>0&&String(p.name).toLowerCase().includes(term)).slice(0,30);return list.length?list.map(p=>p.id+' · '+p.name+' — '+money(p.price)).join('\n')+'\nUse ADD <id> <qty>.':'No matching products available.';}
   case 'MENU':{const list=[...(await catalog()).values()].filter(p=>p.stock>0).slice(0,30);return list.length?list.map(p=>p.id+' · '+p.name+' — '+money(p.price)).join('\n')+'\nUse ADD <id> <qty>.':'No products available.';}
   case 'ADD':{if(rest.length!==2||!rest.every(v=>/^\d+$/.test(v)))throw Error('Use ADD <item id> <qty>.');const [id,qty]=rest.map(Number),p=(await catalog()).get(id),combined=(s.items.get(id)||0)+qty;if(!p||!Number.isSafeInteger(id)||!Number.isInteger(qty)||qty<1||combined>100||combined>p.stock||(!s.items.has(id)&&s.items.size>=50))throw Error('Choose a listed product and quantity within stock.');change();s.items.set(id,combined);return p.name+' × '+combined+' in your basket.';}
   case 'REMOVE':{if(rest.length!==1||!/^\d+$/.test(arg))throw Error('Use REMOVE <item id>.');change();s.items.delete(Number(arg));return 'Item removed.';}
   case 'BASKET':{if(!s.items.size)return 'Your basket is empty.';const bill=quote(lines(s),await catalog(),s.fulfillment?.fulfillment||'delivery');return bill.items.map(p=>p.name+' × '+p.qty+' · '+money(p.price*p.qty)).join('\n')+'\nSubtotal '+money(bill.subtotal)+(s.fulfillment?' · Total '+money(bill.total):' · Choose pickup or delivery to get final total.');}
   case 'PICKUP':{if(rest.length!==1||![15,30,45,60,90,120].includes(Number(arg)))throw Error('Choose PICKUP 15, 30, 45, 60, 90 or 120.');const details={name:identity.name,fulfillment:'pickup',pickupMinutes:Number(arg)};fulfillmentDetails(details);change();s.fulfillment=details;return 'Pickup requested '+arg+' minutes after ordering.';}
   case 'DELIVERY':{const address=identity.addresses?.find(a=>a.label.toLowerCase()===arg.toLowerCase());if(!address)throw Error('Choose a saved address in your verified Wakad account. Manage addresses inside Wakad; do not send a new address in chat.');const details={name:address.name,address:address.address,pin:address.pin,fulfillment:'delivery'};fulfillmentDetails(details);change();s.fulfillment=details;s.addressLabel=address.label;return 'Delivery selected: '+address.label+' · PIN '+address.pin+'.';}
   case 'PAYMENT':{const method=arg.toLowerCase();if(!['cash','upi'].includes(method))throw Error('Choose PAYMENT CASH or PAYMENT UPI.');change();s.paymentChoice=method;return method==='upi'?'UPI is paid after the store accepts. No payment is made here.':'Cash selected.';}
   case 'CHECKOUT':{if(s.pending?.attempted)return 'A previous confirmation may have reached the store. Repeat CONFIRM '+s.pending.code+' to safely check the same request.';if(!s.fulfillment)throw Error('Choose pickup or delivery before checkout.');const bill=quote(lines(s),await catalog(),s.fulfillment.fulfillment);if(s.paymentChoice==='upi'&&(bill.total<1||bill.total>100000))throw Error('UPI not available for this total. Choose cash.');const payload={...s.fulfillment,expectedTotal:bill.total,paymentChoice:s.paymentChoice,items:lines(s),requestId:randomUUID()};const code=randomBytes(4).toString('hex').toUpperCase();s.pending={payload,bill,code,attempted:false};const where=payload.fulfillment==='pickup'?'Pickup in '+payload.pickupMinutes+' minutes':'Delivery to saved '+s.addressLabel+' · PIN '+payload.pin;return bill.items.map(p=>p.name+' × '+p.qty+' · '+money(p.price*p.qty)).join('\n')+'\n'+where+'\nSubtotal '+money(bill.subtotal)+' · Delivery '+money(bill.deliveryFee)+' · Total '+money(bill.total)+'\nPayment: '+(payload.paymentChoice==='upi'?'UPI after store acceptance':'Cash')+'. No payment here.\nTo place this exact order, reply CONFIRM '+code+'.';}
   case 'CONFIRM':{const p=s.pending;if(!p||rest.length!==1||arg.toUpperCase()!==p.code)throw Error('Use CHECKOUT for a quote and the exact confirmation code.');p.attempted=true;await checkpoint();let result;try{result=await submitOrder(identity,p.payload)}catch(e){
     if(['invalid-argument','failed-precondition','resource-exhausted'].includes(e?.code)){s.pending=null;throw Error('Order was not accepted. Review the current basket and obtain a new quote.');}
     return 'Order outcome uncertain; no new order will be started. Retry CONFIRM '+p.code+' or check My orders.';
   }
   if(!result||typeof result.id!=='string'||result.total!==p.bill.total)return 'Order outcome uncertain. Retry CONFIRM '+p.code+' or check My orders.';
   s.last={id:result.id,total:result.total,status:result.status};s.pending=null;s.items.clear();s.fulfillment=null;delete s.addressLabel;return 'Order submitted: '+result.id+' · '+money(result.total)+' · '+result.status+'. Follow progress in My orders; payment only after store acceptance.';}
   case 'STATUS':return s.last?'Last submitted: '+s.last.id+' · '+s.last.status+' at submission. Check My orders for live updates.':s.pending?.attempted?'Outcome uncertain; retry the original confirmation.':'No order submitted in this session.';
   case 'CANCEL':change();s.items.clear();s.fulfillment=null;delete s.addressLabel;return 'Draft cleared only. Existing submitted orders can be managed inside Wakad.';
   default:return help;
  }
 }
 async function onMessage(event){
  if(event?.source!=='SIMULATION_ONLY'||typeof event.contact!=='string'||event.contact.length>80||typeof event.id!=='string'||!/^[\w-]{1,100}$/.test(event.id)||typeof event.body!=='string'||event.body.length>160)return {status:'rejected',text:'Unsupported simulated message.'};
  const identity=await resolveIdentity(event.contact);
  if(!identity?.verified||identity.synthetic!==true||typeof identity.uid!=='string'||!identity.uid)return {status:'rejected',text:'Link and verify your Wakad account before ordering.'};
  if(stateStore){
   const claim=await stateStore.begin({uid:identity.uid,sender:identity.waSender,id:event.id});
   if(claim.status==='duplicate')return {status:'duplicate',outboxId:claim.outboxId,text:'Already processed or awaiting reconciliation.'};
   if(claim.status!=='claimed')return {status:claim.status,text:'A prior message is still processing or account linking is required.'};
   const old=claim.state||{},s=fresh();
   s.items=new Map(old.items||[]);s.fulfillment=old.fulfillment||null;s.paymentChoice=old.paymentChoice||'cash';s.pending=old.pending||null;s.last=old.last||null;s.addressLabel=old.addressLabel||null;
   const state=()=>({items:Array.from(s.items),fulfillment:s.fulfillment,paymentChoice:s.paymentChoice,pending:s.pending,last:s.last,addressLabel:s.addressLabel||null});
   const checkpoint=async()=>{claim.revision=await stateStore.checkpoint(claim,state());};
   let text;try{text=await handle(s,identity,event.body,checkpoint)}catch(e){text=e.message||'Could not complete request.'}
   const outboxId=await stateStore.complete(claim,state(),text);
   return {status:'simulated',text,outboxId};
  }
  let session=sessions.get(identity.uid);
  if(!session){if(sessions.size>=MAX_SESSIONS)return {status:'rejected',text:'Demo session limit reached.'};session=fresh();sessions.set(identity.uid,session)}
  const eventKey=event.id,job=session.tail.then(async()=>{
    if(session.events.has(eventKey))return session.events.get(eventKey);
    let text;try{text=await handle(session,identity,event.body)}catch(e){text=e.message||'Could not complete request.'}
    const result={status:'simulated',text};
    session.events.set(eventKey,result);if(session.events.size>MAX_EVENTS)session.events.delete(session.events.keys().next().value);return result;
  });
  session.tail=job.catch(()=>{});return job;
 }
 return {status:'SIMULATION_ONLY',onMessage};
}
module.exports={createWhatsAppAgent};
