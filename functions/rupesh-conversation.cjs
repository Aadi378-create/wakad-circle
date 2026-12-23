'use strict';
// Read-only and explicit user intent routing before native product matching.
// Model classification is restricted to read-only intents; it cannot alter a basket or order.
const {chat}=require('./chat.cjs'),{quote}=require('./domain.cjs');
const norm=text=>text.trim().toLowerCase().replace(/[?!.,]+$/g,'').replace(/\s+/g,' ');
const rupee=n=>'₹'+Number(n).toFixed(2);
const fresh=(fulfillment='pickup')=>({step:'items',cart:[],name:'Demo Customer',fulfillment,...(fulfillment==='delivery'?{address:'Synthetic Demo Address Wakad 411057'}:{pickupMinutes:30})});
const welcome='Hi! I’m Rupesh Traders, your local test shopping assistant. Tell me what you need, e.g. “two milk packs and 1 kg atta”. Ask what’s available, what’s in your basket, or the total. I’ll show you the exact pack and price before adding it, and review the full bill before placing any synthetic order.';
function intent(text){
 const t=norm(text);
 if(/^(reset|start over|new order|naya order|फिर से|नया ऑर्डर)$/.test(t))return 'reset';
 if(/^(hello|hi|hey|hey there|namaste|namaskar|नमस्ते|हेलो|good (morning|evening|afternoon))\b/.test(t)&&t.split(' ').length<=4)return 'greet';
 if(/^(help|commands|what can you do|how (does this work|do i order)|kaise order|मदद|कैसे ऑर्डर)/.test(t))return 'help';
 if(/^(status|track(?: my)? order|where(?: is|'s) my order|order status|is my order ready|mera order|order ka status|ऑर्डर का स्टेटस)$/.test(t))return 'status';
 if(/^(cart|basket|checkout|review(?: my)? (?:cart|basket|order)|show(?: me)? (?:my |the )?(?:cart|basket)|proceed to checkout|check out|bill(?: please)?|बिल|कार्ट)$/.test(t))return 'review';
 if(/\b(what(?:'s| is) in (?:my |the )?(?:cart|basket)|what (?:have|did) i (?:add|choose|order)|how many items|my (?:cart|basket)(?: total)?|how much(?: is it| will it cost| is my total)|total(?: price| cost| amount)?|basket mein|cart mein|kitna hua|kul kitna)\b|कार्ट में|कितना हुआ|कुल कितने/.test(t))return 'basket';
 if(/^(menu|catalog(?:ue)?|products|what(?:'s| is) available|what (?:do you (?:have|sell)|can i (?:buy|order))|show(?: me)? (?:the |your )?(?:products|catalog|menu|items)|kya available|kya milta hai|क्या उपलब्ध|क्या मिलता)/.test(t))return 'catalog';
 if(/^(?:(?:what(?:'s| is) the )?price (?:of|for) |how much (?:is|for) |(?:what does) )/.test(t)||/\b(?:price|cost|rate|daam|kitne ka)\b|दाम|कीमत/.test(t))return 'price';
 if(/^(confirm(?: (?:(?:my|the) )?order)?|yes[, ]+(?:please )?(?:place|confirm)(?: my| the)? order|place(?: my| the)? order(?: please)?|order (?:kar do|kardo)|confirm kar do|ऑर्डर कर दो|कन्फर्म)$/.test(t))return 'confirm';
 if(/^(yes|yeah|yep|yes please|sure|okay|ok|add it|add this|haan|ha|han|haan please|हाँ|हां|ठीक है)$/.test(t))return 'yes';
 if(/^(no|no thanks|nope|skip(?: it)?|not this|cancel|not now|nahi|nahin|nah|नहीं|नही)$/.test(t))return 'no';
 if(/^(more|continue shopping|keep shopping|add more|और चाहिए)$/.test(t))return 'more';
 if(/^(clear(?: (?:my|the) (?:cart|basket))?|empty(?: (?:my|the) (?:cart|basket))?|remove all|cart khali|कार्ट खाली)$/.test(t))return 'clear';
 if(/^(pickup|pick up|i(?:'ll| will) pick (?:it )?up|store pickup|pickup karunga|पिकअप)$/.test(t))return 'pickup';
 if(/^(delivery|deliver(?: it)?(?: please)?|home delivery|ghar pe delivery|डिलीवरी)$/.test(t))return 'delivery';
 if(/^(remove|delete|take out|hat[a-z]*|हटाओ)\s+/.test(t))return 'remove';
 if(/^(change|set|make)\s+.+\s+(?:to|as)\s+\d+$/.test(t))return 'quantity';
 if(/^\s*(?:option |number )?([1-5])$/.test(t)||/^(first|second|third|fourth|fifth)(?: one)?$/.test(t))return 'select';
 return 'unknown';
}
function createConversation({context,classify=async()=>null}){
 let state=fresh(),lastOrder=null,tail=Promise.resolve();
 const reviewState=()=>{if(state.step==='ordered')return 'That order has already been sent. Say STATUS for updates, or RESET for a new basket.';if(state.step==='choose')return 'Before reviewing the order, choose a listed pack, say YES to add it or NO to skip it. You can also ask what is already in your basket.';if(!state.cart.length)return 'Your basket is empty. Tell me a product and quantity to get started, like “two milk packs”.';return null};
 const list=()=>state.cart.map(p=>p.qty+' × '+p.name+' · '+p.unit+' @ '+rupee(p.price)).join('\n');
 function basket(){if(!state.cart.length)return 'Your basket is empty.'+(state.step==='choose'?' There’s a suggested pack waiting for your approval; say YES to add it or NO to skip it.':' Tell me what you’d like to buy.');const bill=quote(state.cart,new Map(state.cart.map(p=>[p.id,{...p,stock:p.qty}])),state.fulfillment,true);return 'Here’s what is in your basket:\n'+list()+'\nSubtotal '+rupee(bill.total-bill.deliveryFee)+(bill.deliveryFee?' + delivery '+rupee(bill.deliveryFee):'')+' = '+rupee(bill.total)+'.'+(state.step==='choose'?' There is also a pack awaiting your decision.':' You can review the full order before confirming.')};
 async function status(){const id=state.id||lastOrder;if(!id)return 'No synthetic order has been placed yet. Ask to review your basket when you’re ready.';const o=await context.order(id);return o?'Your latest synthetic order is '+o.status+' · '+rupee(o.total)+' · '+o.paymentStatus+'.':'No order found in this local session.'}
 async function catalog(text,priceOnly=false){const rows=(await context.catalog()).filter(p=>p.stock>0);
 if(!rows.length)return 'The synthetic store has no available products.';
 let filtered=rows;
 if(priceOnly){const {match}=require('./match.cjs');const clean=text.replace(/\b(?:what|is|the|price|of|for|how|much|cost|rate|daam|kitne|ka|does|please)\b/gi,' ').trim();if(clean){const hits=match(clean,rows);if(hits.length)filtered=rows.filter(p=>hits.some(h=>h.id===p.id));else return 'Which product do you mean? Available products:\n'+rows.slice(0,20).map(p=>p.name+' · '+p.unit+' — '+rupee(p.price)).join('\n')}}
 return (priceOnly?'Here are matching catalog prices:':'Here is what’s available in the synthetic store:')+'\n'+filtered.slice(0,20).map(p=>p.name+' · '+p.unit+' — '+rupee(p.price)+' ('+p.stock+' available)').join('\n')+'\nTell me which pack and quantity you’d like.'}
 function selected(term){const t=norm(term);return state.cart.filter(p=>norm(p.name).includes(t)||norm(p.name+' '+p.unit).includes(t));}
 async function edit(text,kind){if(state.step==='ordered')return 'That order has already been sent. RESET starts a new basket.';if(!state.cart.length)return 'Your basket is empty.';
 const parts=kind==='remove'?text.match(/^(?:remove|delete|take out|hat[a-z]*|हटाओ)\s+(.+)$/i):text.match(/^(?:change|set|make)\s+(.+)\s+(?:to|as)\s+(\d+)$/i);
 if(!parts)return 'Tell me the exact item and quantity to change.';
 const hits=selected(parts[1]);if(hits.length!==1)return 'Which basket item do you mean?\n'+list();
 const p=hits[0],qty=kind==='remove'?0:Number(parts[2]);if(!Number.isInteger(qty)||qty<0||qty>100)return 'Choose a quantity from 0 to 100.';
 if(qty){const live=await context.product(p.id);if(!live||live.stock<qty||live.name!==p.name||live.unit!==p.unit||live.price!==p.price)return 'That pack or quantity is no longer available at the reviewed price. Remove it and choose again.';p.qty=qty}else state.cart=state.cart.filter(x=>x.id!==p.id);
 if(state.step!=='choose')state.step='items';delete state.total;return (qty?'Updated '+p.name+' to '+qty+'.':'Removed '+p.name+'.')+'\n'+basket()}
 async function respond(text){
  context.beginTurn?.();const t=norm(text);let action=intent(text);
  if(action==='unknown'&&/\?|^(what|how|where|can you tell|could you tell|tell me|kya|kitna|kaise)\b/i.test(text)){
   const inferred=await classify(text);if(['basket','catalog','price','status','help'].includes(inferred))action=inferred;
  }
  switch(action){
   case 'reset':if(state.id)lastOrder=state.id;state=fresh();return welcome;
   case 'greet':return state.cart.length?'Hi again! '+basket():welcome;
   case 'help':return welcome+' Say “what’s in my basket?”, “remove milk”, “review my order”, or “confirm order” after review.';
   case 'basket':return basket();
   case 'status':return status();
   case 'catalog':return catalog(text);
   case 'price':return catalog(text,true);
   case 'review':{const block=reviewState();if(block)return block;state.step='items';return (await chat(state,'cart',context)).replace('Reply CONFIRM to place, MORE to edit or CLEAR to empty.','Say “confirm order” to place this synthetic order, “more” to keep shopping, or “clear”.')}
   case 'confirm':{const block=reviewState();if(block)return block;if(state.step!=='confirm'){state.step='items';return 'Let’s review before placing anything.\n'+(await chat(state,'cart',context))+'\nPlease explicitly confirm after checking the bill.'}const answer=await chat(state,'confirm',context);if(state.id)lastOrder=state.id;return answer}
   case 'yes':if(state.step==='choose')return chat(state,'yes',context);if(state.step==='confirm')return 'Please explicitly say “confirm order” if you agree with the reviewed total and fulfillment.';return 'What would you like me to add? Tell me a product and quantity.';
   case 'no':if(state.step==='choose')return chat(state,'no',context);if(state.step==='confirm'){state.step='items';return 'No order was placed. Your basket is still here; edit or review it whenever you’re ready.'}return 'No changes made.';
   case 'select':if(state.step!=='choose')return 'There isn’t a pending pack choice. Tell me which product you want.';{const words=['first','second','third','fourth','fifth'];const index=words.findIndex(x=>t.startsWith(x));return chat(state,index>=0?String(index+1):t.replace(/^(option|number)\s+/,''),context)}
   case 'more':if(state.step==='ordered')return 'RESET starts a new basket.';if(state.step==='choose')return 'Please choose, add or skip the suggested pack first.';state.step='items';return 'Sure, what else would you like?';
   case 'clear':if(state.step==='ordered')return 'That order has already been placed; RESET starts a new basket.';state=fresh(state.fulfillment);return 'Your basket is empty now. What would you like to add?';
   case 'pickup':case 'delivery':if(state.step==='ordered')return 'RESET starts a new basket.';if(state.step==='confirm')state.step='items';state.fulfillment=action;delete state.total;if(action==='pickup'){state.pickupMinutes=30;delete state.address}else{state.address='Synthetic Demo Address Wakad 411057';delete state.pickupMinutes}return 'Synthetic '+action+' selected.'+(state.cart.length?' '+basket():' What groceries would you like?');
   case 'remove':case 'quantity':return edit(text,action);
   default:
    if(state.step==='ordered')return 'Your synthetic order has been placed. Ask for STATUS or say RESET to start another order.';
    if(state.step==='confirm'){state.step='items';delete state.total;}
    if(state.step==='choose')return 'I’m waiting for a decision on the suggested pack. Choose a number, YES to add or NO to skip. You can also ask about your basket or prices.';
    return chat(state,text,context);
  }
 }
 return {welcome,queue(text){const job=tail.then(()=>respond(text));tail=job.catch(()=>{});return job},get state(){return state}};
}
module.exports={createConversation,intent,fresh,welcome};
