'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createWhatsAppAgent}=require('../functions/whatsapp-agent.cjs');
const {createSyntheticBackend}=require('./fixtures/whatsapp-simulator.cjs');
const code=text=>text.match(/CONFIRM ([A-F0-9]{8})/)[1];
async function pickup(h){await h.message('ADD 1 2');await h.message('PICKUP 30');return code((await h.message('CHECKOUT')).text)}
test('prototype cannot be connected to a real provider; unknown contacts cannot order',async()=>{
 assert.throws(()=>createWhatsAppAgent({provider:{status:'LIVE'}}),/not connected/);
 const h=createSyntheticBackend();assert.equal((await h.message('ADD 1 2','unlinked')).status,'rejected');
 assert.equal((await h.agent.onMessage({source:'REAL',id:'x',contact:'demo-linked',body:'CONFIRM 12345678'})).status,'rejected');assert.equal(h.orders().length,0);
});
test('pickup quote requires explicit code, then normal order appears in owner dashboard exactly once',async()=>{
 const h=createSyntheticBackend();let visible=[];const dashboard=h.startOwnerDashboard(rows=>visible=rows);
 try{
 const menu=await h.message('MENU');assert.match(menu.text,/Demo rice/);
 const c=await pickup(h);
 assert.match((await h.message('CONFIRM BAD')).text,/exact confirmation code/);assert.equal(h.orders().length,0);
 const result=await h.message('CONFIRM '+c,'demo-linked','confirm-once');
 assert.match(result.text,/Order submitted/);assert.match(result.text,/₹40.00/);
 assert.equal(visible.length,1);assert.equal(visible[0].status,'Pending confirmation');assert.equal(visible[0].total,40);assert.equal(visible[0].paymentStatus,'Unpaid');assert.equal(h.records.get('products/1').stock,3);
 assert.deepEqual(await h.message('CONFIRM '+c,'demo-linked','confirm-once'),result);
 assert.match((await h.message('CONFIRM '+c)).text,/exact confirmation code/);assert.equal(h.orders().length,1);assert.equal(h.submissionCount(),1);
 }finally{dashboard.stop()}
});
test('delivery requires a saved address; quote includes fee/payment; stale price must be re-confirmed',async()=>{
 const h=createSyntheticBackend();assert.match((await h.message('DELIVERY unknown')).text,/saved address/);
 await h.message('ADD 1 1');await h.message('DELIVERY Demo home');await h.message('PAYMENT UPI');
 const quote=await h.message('CHECKOUT');assert.match(quote.text,/Delivery ₹25.00 · Total ₹45.00/);assert.match(quote.text,/UPI after store acceptance/);
 h.records.get('products/1').price=25;
 assert.match((await h.message('CONFIRM '+code(quote.text))).text,/not accepted/);assert.equal(h.orders().length,0);assert.equal(h.records.get('products/1').stock,5);
 const newQuote=await h.message('CHECKOUT');assert.match(newQuote.text,/Total ₹50.00/);
 await h.message('CONFIRM '+code(newQuote.text));const [o]=h.orders();assert.equal(o.total,50);assert.equal(o.fulfillment,'delivery');assert.equal(o.paymentMethod,'UPI');assert.equal(o.paymentStatus,'Unpaid');
});
test('lost response retries same request even after stock decrement; edits are blocked until recovered',async()=>{
 const h=createSyntheticBackend(),c=await pickup(h);h.loseNextAcknowledgment();
 assert.match((await h.message('CONFIRM '+c)).text,/outcome uncertain/i);assert.equal(h.orders().length,1);assert.equal(h.records.get('products/1').stock,3);
 assert.match((await h.message('ADD 2 1')).text,/uncertain/);
 assert.match((await h.message('CONFIRM '+c)).text,/Order submitted/);assert.equal(h.orders().length,1);assert.equal(h.records.get('products/1').stock,3);assert.equal(h.submissionCount(),2);
});
test('cart edits invalidate confirmation; duplicate messages and parallel confirmation cannot double-submit',async()=>{
 const h=createSyntheticBackend();const c=await pickup(h);
 await h.message('ADD 2 1','demo-linked','same-add');await h.message('ADD 2 1','demo-linked','same-add');
 assert.match((await h.message('CONFIRM '+c)).text,/exact confirmation code/);
 const next=await h.message('CHECKOUT');assert.match(next.text,/Total ₹90.00/);
 const token=code(next.text);await Promise.all([h.message('CONFIRM '+token),h.message('CONFIRM '+token)]);assert.equal(h.orders().length,1);assert.equal(h.records.get('products/2').stock,4);
});
