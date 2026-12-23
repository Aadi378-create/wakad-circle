const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8085')throw Error('This suite must run only in the isolated audit emulator.');
process.env.GCLOUD_PROJECT='demo-wakad-circle-audit';
process.env.WHATSAPP_ENABLED='true';
const api=require('../functions/index.cjs'),{getFirestore}=require('node:module').createRequire(require('node:path').resolve('functions/package.json'))('firebase-admin/firestore');
const db=getFirestore(),{initializeTestEnvironment}=require('@firebase/rules-unit-testing'),{doc,onSnapshot,setLogLevel}=require('firebase/firestore');setLogLevel('silent');
const customer={uid:'flow-customer',token:{phone_number:'+919999999999'}},shopkeeper={uid:'flow-shop',token:{phone_number:'+919999999999',shopkeeper:true}};
let env,stop=()=>{};after(async()=>{stop();await env?.cleanup();await db.terminate()});
test('connected apps: price, stock, order, payment and refund transitions stay consistent',async()=>{
 env=await initializeTestEnvironment({projectId:'demo-wakad-circle-audit',firestore:{host:'127.0.0.1',port:8085,rules:fs.readFileSync('firestore.rules','utf8')}});
 const id=700001,product=db.doc('products/'+id);await product.set({id,name:'Integration item',unit:'1 pack',cat:3,price:20,mrp:20,stock:20,revision:0,emoji:'🍿'});
 const request={auth:customer,data:{requestId:'flow-order-request-0001',name:'Integration Customer',fulfillment:'pickup',pickupMinutes:30,paymentChoice:'upi',expectedTotal:40,items:[{id,qty:2}]}};
 const placed=await api.placeOrder.run(request),order=db.doc('orders/'+placed.id);assert.equal(placed.total,40);assert.equal((await product.get()).data().stock,18);await api.placeOrder.run(request);assert.equal((await product.get()).data().stock,18);
 const client=env.authenticatedContext(customer.uid,{phone_number:customer.token.phone_number}).firestore(),states=[];let receive;
 stop=onSnapshot(doc(client,'orders',placed.id),snap=>{states.push(snap.data()?.status);receive?.(snap.data())});
 async function observed(status,action){const wait=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Customer listener did not receive '+status)),5000);receive=data=>{if(data?.status===status){clearTimeout(timer);resolve()}}});await action();await wait}
 await observed('Accepted',()=>api.setOrderStatus.run({auth:shopkeeper,data:{id:placed.id,status:'Accepted'}}));
 await api.saveProduct.run({auth:shopkeeper,data:{id,name:'Integration item',unit:'1 pack',cat:3,price:22,mrp:22,stock:18,revision:1}});
 assert.equal((await product.get()).data().price,22);assert.equal((await order.get()).data().total,40); // A saved order keeps its agreed price.
 await assert.rejects(api.saveProduct.run({auth:shopkeeper,data:{id,name:'Integration item',unit:'1 pack',cat:3,price:21,mrp:22,stock:20,revision:1}}),{code:'failed-precondition'});assert.equal((await product.get()).data().stock,18);
 await api.submitPaymentReference.run({auth:customer,data:{id:placed.id,reference:'111222333444'}});assert.equal((await order.get()).data().paymentStatus,'Verification pending');
 await api.managePayment.run({auth:shopkeeper,data:{id:placed.id,action:'confirm',reference:'111222333444',amount:40,checkedBank:true}});assert.equal((await order.get()).data().paymentStatus,'Paid');
 await observed('Rejected',()=>api.setOrderStatus.run({auth:shopkeeper,data:{id:placed.id,status:'Rejected',reason:'Integration cancellation'}}));
 assert.equal((await order.get()).data().paymentStatus,'Refund required');assert.equal((await product.get()).data().stock,20);
 await api.setOrderStatus.run({auth:shopkeeper,data:{id:placed.id,status:'Rejected'}});assert.equal((await product.get()).data().stock,20);
 await api.managePayment.run({auth:shopkeeper,data:{id:placed.id,action:'refund',reference:'444333222111',amount:40,checkedBank:true}});assert.equal((await order.get()).data().paymentStatus,'Refunded');assert.ok(states.includes('Accepted')&&states.includes('Rejected'));
});
test('connected apps: stale checkout quote is rejected before inventory changes',async()=>{
 const id=700001,before=(await db.doc('products/'+id).get()).data().stock;
 await assert.rejects(api.placeOrder.run({auth:{...customer,uid:'quote-customer'},data:{requestId:'flow-order-request-0002',name:'Integration Customer',fulfillment:'pickup',pickupMinutes:15,paymentChoice:'upi',expectedTotal:20,items:[{id,qty:1}]}}),{code:'failed-precondition'});
 assert.equal((await db.doc('products/'+id).get()).data().stock,before);
});

test('saved addresses: real transactions isolate accounts and share a save/delete rate limit',async()=>{
 const auth={...customer,uid:'address-flow-customer'},data={id:'home',label:'Home',name:'Integration Customer',address:'Integration address, Wakad',pin:'411057'};
 await api.saveAddress.run({auth,data});
 const ref=db.doc('users/'+auth.uid+'/addresses/home');assert.equal((await ref.get()).data().label,'Home');
 await api.deleteAddress.run({auth,data:{id:'home'}});assert.equal((await ref.get()).exists,false);
 for(let n=0;n<18;n++)await api.saveAddress.run({auth,data});
 await assert.rejects(api.deleteAddress.run({auth,data:{id:'home'}}),{code:'resource-exhausted'});
 assert.equal((await ref.get()).exists,true);assert.equal((await db.doc('addressLimits/'+auth.uid).get()).data().count,20);
 assert.equal((await db.doc('users/another-customer/addresses/home').get()).exists,false);
});

let nextId=710000,nextRequest=0;
async function nextOrder(paymentChoice='cash'){const id=++nextId;await db.doc('products/'+id).set({id,name:'Next release item',unit:'1 pack',cat:3,price:20,mrp:20,stock:20,revision:0});const placed=await api.placeOrder.run({auth:customer,data:{requestId:'next-release-request-'+(++nextRequest),name:'Integration Customer',fulfillment:'pickup',pickupMinutes:30,paymentChoice,expectedTotal:40,items:[{id,qty:2}]}});return {id,placed,ref:db.doc('orders/'+placed.id)}}
test('next release: cash orders generate exact order-linked UPI and require bank verification',async()=>{const {placed,ref}=await nextOrder();await api.setOrderStatus.run({auth:shopkeeper,data:{id:placed.id,status:'Accepted'}});await assert.rejects(api.collectOrderPayment.run({auth:customer,data:{id:placed.id,action:'upi'}}),{code:'permission-denied'});const qr=await api.collectOrderPayment.run({auth:shopkeeper,data:{id:placed.id,action:'upi'}});assert.equal(qr.total,40);assert.match(qr.paymentRef,/^WC/);assert.equal((await ref.get()).data().paymentStatus,'Unpaid');await api.submitPaymentReference.run({auth:customer,data:{id:placed.id,reference:'121212121212'}});await api.managePayment.run({auth:shopkeeper,data:{id:placed.id,action:'confirm',reference:'121212121212',amount:40,checkedBank:true}});assert.equal((await ref.get()).data().paymentStatus,'Paid');await assert.rejects(api.collectOrderPayment.run({auth:shopkeeper,data:{id:placed.id,action:'upi'}}),{code:'failed-precondition'})});
test('next release: cash collection validates amount and tracks externally returned cash refunds',async()=>{const {placed,ref}=await nextOrder();await api.setOrderStatus.run({auth:shopkeeper,data:{id:placed.id,status:'Accepted'}});await assert.rejects(api.collectOrderPayment.run({auth:shopkeeper,data:{id:placed.id,action:'cash',amount:39,checkedCash:true}}),{code:'invalid-argument'});await api.collectOrderPayment.run({auth:shopkeeper,data:{id:placed.id,action:'cash',amount:40,checkedCash:true}});assert.equal((await ref.get()).data().paymentStatus,'Paid');await api.setOrderStatus.run({auth:shopkeeper,data:{id:placed.id,status:'Rejected'}});assert.equal((await ref.get()).data().paymentStatus,'Refund required');await api.collectOrderPayment.run({auth:shopkeeper,data:{id:placed.id,action:'cash-refund',amount:40,checkedCash:true}});assert.equal((await ref.get()).data().paymentStatus,'Refunded')});
test('next release: revised baskets need customer consent and reserve replacement stock exactly once',async()=>{const {id,placed,ref}=await nextOrder(),replacement=++nextId;await db.doc('products/'+replacement).set({id:replacement,name:'Replacement item',unit:'1 pack',cat:3,price:15,mrp:15,stock:5,revision:0});const result=await api.proposeOrderChange.run({auth:shopkeeper,data:{id:placed.id,note:'One item unavailable. Alternative offered.',items:[{id,qty:1},{id:replacement,qty:1}]}});assert.equal(result.proposal.total,35);assert.equal((await db.doc('products/'+replacement).get()).data().stock,5);await assert.rejects(api.setOrderStatus.run({auth:shopkeeper,data:{id:placed.id,status:'Accepted'}}),{code:'failed-precondition'});const payload={id:placed.id,proposalId:result.proposal.id,accept:true,expectedTotal:35};await assert.rejects(api.respondOrderChange.run({auth:{...customer,uid:'another-person'},data:payload}),{code:'permission-denied'});await api.respondOrderChange.run({auth:customer,data:payload});await api.respondOrderChange.run({auth:customer,data:payload});assert.equal((await ref.get()).data().total,35);assert.equal((await db.doc('products/'+id).get()).data().stock,19);assert.equal((await db.doc('products/'+replacement).get()).data().stock,4);await api.setOrderStatus.run({auth:shopkeeper,data:{id:placed.id,status:'Accepted'}})});
test('next release: cancellation and declined proposals release stock once',async()=>{const {id,placed,ref}=await nextOrder();const result=await api.proposeOrderChange.run({auth:shopkeeper,data:{id:placed.id,note:'Only one pack available.',items:[{id,qty:1}]}});await api.respondOrderChange.run({auth:customer,data:{id:placed.id,proposalId:result.proposal.id,accept:false}});await api.cancelOrder.run({auth:customer,data:{id:placed.id}});assert.equal((await ref.get()).data().status,'Rejected');assert.equal((await db.doc('products/'+id).get()).data().stock,20)});
test('next release: private profile is UID-derived and bulk writes are atomic on revision conflict',async()=>{await api.saveProfile.run({auth:customer,data:{displayName:'Integration Name',uid:'another-person',shopkeeper:true}});const profile=(await db.doc('users/'+customer.uid).get()).data();assert.equal(profile.displayName,'Integration Name');assert.equal(profile.shopkeeper,undefined);assert.equal((await db.doc('users/another-person').get()).exists,false);const a={id:++nextId,name:'Bulk A',unit:'1 pack',cat:3,price:20,mrp:20,stock:10,revision:0},b={...a,id:++nextId,name:'Bulk B'};await db.doc('products/'+a.id).set(a);await db.doc('products/'+b.id).set({...b,revision:1});await assert.rejects(api.bulkSaveProducts.run({auth:shopkeeper,data:{products:[{...a,price:21},b]}}),{code:'failed-precondition'});assert.equal((await db.doc('products/'+a.id).get()).data().price,20);await api.bulkSaveProducts.run({auth:shopkeeper,data:{products:[{...a,price:21},{...b,revision:1,stock:12}]}});assert.equal((await db.doc('products/'+a.id).get()).data().price,21)});
test('next release: pausing blocks new orders before stock reservations',async()=>{const id=++nextId;await db.doc('products/'+id).set({id,name:'Closed shop item',unit:'1 pack',cat:3,price:20,mrp:20,stock:10,revision:0});await api.saveStoreSettings.run({auth:shopkeeper,data:{paused:true,openMinute:0,closeMinute:1440,pickupAddress:'Integration pickup location, Wakad',pauseMessage:'Back soon'}});await assert.rejects(api.placeOrder.run({auth:customer,data:{requestId:'next-release-paused-request',name:'Integration Customer',fulfillment:'pickup',pickupMinutes:30,expectedTotal:20,items:[{id,qty:1}]}}),{code:'failed-precondition'});assert.equal((await db.doc('products/'+id).get()).data().stock,10);await db.doc('store/config').delete()});
test('diagnostics: sub-rupee UPI checkout is rejected before stock changes; cash remains usable',async()=>{const id=++nextId,product=db.doc('products/'+id);await product.set({id,name:'Small test item',unit:'1 piece',cat:3,price:.5,mrp:.5,stock:10,revision:0});const data={requestId:'diagnostic-minimum-upi-request',name:'Integration Customer',fulfillment:'pickup',pickupMinutes:30,paymentChoice:'upi',expectedTotal:.5,items:[{id,qty:1}]};await assert.rejects(api.placeOrder.run({auth:{...customer,uid:'minimum-upi-customer'},data}),{code:'invalid-argument'});assert.equal((await product.get()).data().stock,10);const placed=await api.placeOrder.run({auth:{...customer,uid:'minimum-upi-customer'},data:{...data,paymentChoice:'cash'}});assert.equal(placed.total,.5);assert.equal((await product.get()).data().stock,9)});
test('signed WhatsApp messages through checkout, owner bank verification, acceptance and pickup',async()=>{
 const crypto=require('node:crypto'),prod=db.doc('products/898989');
 await prod.set({id:898989,name:'Amul Taaza toned milk',unit:'500 ml',stock:10,price:250});
 const secret=crypto.randomUUID();
 Object.assign(process.env,{WA_VERSION:'test',WA_PHONE_ID:'test',WA_BUSINESS_ID:'test',WA_TOKEN:'test',WA_SECRET:secret});
 const original=global.fetch,replies=[];
 global.fetch=async(url,args)=>{
  if(!String(url).startsWith('https://graph.facebook.com/'))return original(url,args);
  replies.push(JSON.parse(args.body).text.body);return {ok:true};
 };
 async function say(body,id=crypto.randomUUID()){
  const message={id,from:'919888888888',timestamp:Math.floor(Date.now()/1000),text:{body}};
  const payload={entry:[{id:'test',changes:[{field:'messages',value:{metadata:{phone_number_id:'test'},messages:[message]}}]}]};
  const rawBody=Buffer.from(JSON.stringify(payload));
  let status;
  await api.whatsappOrders({method:'POST',headers:{},body:payload,rawBody,get:()=> 'sha256='+crypto.createHmac('sha256',secret).update(rawBody).digest('hex')},{sendStatus:n=>{status=n}});
  assert.equal(status,200);
 }
 try{
  for(const t of ['hi','Test Person','9888888888','Block 4 Wakad 411057','delivery','2 amul taza doodh','yes','cart'])await say(t);
  assert.match(replies.at(-1),/₹525/);
  await prod.update({price:251});await say('confirm');assert.match(replies.at(-1),/changed/);
  await prod.update({price:250});await say('cart');
  await say('confirm','same-message');await say('confirm','same-message');
  assert.match(replies.at(-1),/UTR/);
  const orders=await db.collection('orders').where('source','==','whatsapp').get();
  assert.equal(orders.size,1);assert.equal((await prod.get()).data().stock,8);
  const id=orders.docs[0].id,accept=()=>api.setOrderStatus.run({auth:shopkeeper,data:{id,status:'Accepted'}});
  await assert.rejects(accept(),/bank payment/);
  await say('876543219876');await assert.rejects(accept(),/bank payment/);
  await api.managePayment.run({auth:shopkeeper,data:{id,action:'confirm',amount:525,reference:'876543219876',checkedBank:true}});
  await accept();await say('status');assert.match(replies.at(-1),/Accepted.*Paid/);
  for(const t of ['reset','Test Person','9888888888','pickup','30','amul milk','yes','cart','confirm'])await say(t);
  assert.match(replies.at(-1),/₹250 at pickup/);
 }finally{global.fetch=original}
});
