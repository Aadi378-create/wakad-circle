'use strict';
// Read-only and explicit user intent routing before native product matching.
// Model classification is restricted to read-only intents; it cannot alter a basket or order.
const {chat}=require('./chat.cjs'),{quote}=require('./domain.cjs');
const SHOP_ROOT='https://wakad-circle.web.app/',SHOP_CATALOG=SHOP_ROOT+'#products-section';
function websiteLink(kind){return kind==='catalog'?SHOP_CATALOG:SHOP_ROOT;}
const norm=text=>text.trim().toLowerCase().replace(/[?!.,]+$/g,'').replace(/\s+/g,' ');
const rupee=n=>'₹'+Number(n).toFixed(2);
const fresh=(fulfillment='pickup')=>({step:'items',cart:[],name:'Demo Customer',fulfillment,...(fulfillment==='delivery'?{address:'Synthetic Demo Address Wakad 411057'}:{pickupMinutes:30})});
const welcome='Hi there! 👋 I’m Rupesh Traders, your automated grocery assistant.\n\nFor the easiest self-service experience, visit our shop website to browse the full catalog, choose your packs and check out yourself.\n\nPrefer help here? I’m happy to answer questions or help build your basket. What can I get for you today?';
const wordQty={one:1,two:2,three:3,four:4,five:5,ek:1,do:2,teen:3,char:4,paanch:5,'एक':1,'दो':2,'तीन':3,'चार':4,'पाँच':5,'पांच':5};
function relativeQty(text){const t=norm(text);const m=t.match(/^(?:(?:actually|no[, ]+|nahi[, ]+|please)\s*)?(?:(?:make|change|set)\s+(?:it|that|this|quantity)\s*(?:to\s*)?|(?:qty|quantity)\s+|(?:sirf|only)\s+)?(\d+|one|two|three|four|five|ek|do|teen|char|paanch|एक|दो|तीन|चार|पाँच|पांच)(?:\s*(?:packs?|packets?|pieces?|pcs|पैकेट))?$/i);if(!m)return null;if(/^\d+$/.test(t))return null;const qty=wordQty[m[1]]??Number(m[1]);return Number.isInteger(qty)&&qty>=1&&qty<=100?qty:null;}
function intent(text){
 const t=norm(text).replace(/^(?:please |can you |could you |would you )/,'').replace(/ please$/,'');
 if(/^(?:no|nahi|nahin|नहीं)\s*(?:[,;]\s*|actually\s+|instead\s+)\S/.test(t))return 'correction';
 if(relativeQty(t)!==null)return 'relativeQty';
 if(/^(cancel edit|skip edit|never mind|nevermind|rehne do)$/.test(t))return 'cancelEdit';
 if(/^(human|human help|staff|talk to (?:a )?(?:real )?(?:human|person|staff)|speak to (?:a )?(?:person|human|staff)|customer service|contact(?: the)? store|support|real person|insaan se baat|स्टाफ से बात|मदद चाहिए इंसान से)$/.test(t))return 'human';
 if(/^(reorder|repeat(?: my| the)?(?: last| previous)? order|order (?:the )?same again|same as last time|buy again|repeat last order|phir se wahi order|वही ऑर्डर फिर से)$/.test(t))return 'reorder';
 if(/^(website|shop website|website link|send (?:me )?(?:the )?(?:website|link)|order online|open (?:the )?(?:website|shop)|shop online|webstore|वेबसाइट)$/.test(t))return 'website';
 if(/^(reset|start over|new order|naya order|फिर से|नया ऑर्डर)$/.test(t))return 'reset';
 if(/^(hello|hi|hey|hey there|namaste|namaskar|नमस्ते|हेलो|good (morning|evening|afternoon))(?:\s|$)/.test(t)&&t.split(' ').length<=4)return 'greet';
 if(/^(help|commands|what can you do|how (does this work|do i order)|kaise order|मदद|कैसे ऑर्डर)/.test(t))return 'help';
 if(/^(status|track(?: my)? order|where(?: is|'s) my order|order status|is my order ready|mera order|order ka status|ऑर्डर का स्टेटस)$/.test(t))return 'status';
 if(/^(cart|basket|checkout|review(?: my)? (?:cart|basket|order)|show(?: me)? (?:my |the )?(?:cart|basket)|proceed to checkout|check out|bill(?: please)?|बिल|कार्ट)$/.test(t))return 'review';
 if(/\b(what(?:'s| is) in (?:my |the )?(?:cart|basket)|what (?:have|did) i (?:add|choose|order)|how many items|my (?:cart|basket)(?: total)?|how much(?: is it| will it cost| is my total)|total(?: price| cost| amount)?|basket mein|cart mein|kitna hua|kul kitna)\b|कार्ट में|कितना हुआ|कुल कितने/.test(t))return 'basket';
 if(/\b(?:under|within|budget(?: of)?|below|up to|tak)\s*(?:₹|rs\.?\s*)?\d+(?:\.\d{1,2})?\b|\d+\s*(?:ke andar|tak|रुपये में|के अंदर)/i.test(t))return 'budget';
 if(/^(?:do you (?:have|stock|carry)|is .+ available|have you got)\b|\b(?:available hai|hai kya|milta hai kya)\b|(?:क्या .+ है|उपलब्ध है)/i.test(t))return 'availability';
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
function createConversation({context,classify=async()=>null,initialSnapshot=null}){
 let state=fresh(),lastOrder=null,lastDraft=null,tail=Promise.resolve(),locale='en',turns=0,lastOffer=-10,websiteCTA=false,websiteKind='root';
 if(initialSnapshot){const s=structuredClone(initialSnapshot);if(!s.state||!Array.isArray(s.state.cart)||!['items','choose','confirm','ordered'].includes(s.state.step))throw Error('Invalid internal conversation snapshot');state=s.state;lastOrder=s.lastOrder||null;lastDraft=s.lastDraft||null;locale=s.locale==='hi'?'hi':'en';turns=Number.isSafeInteger(s.turns)?s.turns:0;lastOffer=Number.isSafeInteger(s.lastOffer)?s.lastOffer:-10;}
 function snapshot(){return structuredClone({state,lastOrder,lastDraft,locale,turns,lastOffer});}
 const reviewState=()=>{if(state.editPrompt)return 'Please tell me which basket item you want to change, or say cancel edit before reviewing.';if(state.step==='ordered')return 'That order has already been sent. Say STATUS for updates, or RESET for a new basket.';if(state.step==='choose')return 'Before reviewing the order, choose a listed pack, say YES to add it or NO to skip it. You can also ask what is already in your basket.';if(!state.cart.length)return 'Your basket is empty. Tell me a product and quantity to get started, like “two milk packs”.';return null};
 const list=()=>state.cart.map(p=>'• '+p.qty+' × '+p.name+' ('+p.unit+') — '+rupee(p.price*p.qty)).join('\n');
 function basket(){if(!state.cart.length)return 'Your basket is empty.'+(state.step==='choose'?' There’s a suggested pack waiting for your approval; say YES to add it or NO to skip it.':' Tell me what you’d like to buy.');const bill=quote(state.cart,new Map(state.cart.map(p=>[p.id,{...p,stock:p.qty}])),state.fulfillment,true);return 'Here’s what is in your basket:\n\n'+list()+'\n\nSubtotal '+rupee(bill.total-bill.deliveryFee)+(bill.deliveryFee?' + delivery '+rupee(bill.deliveryFee):'')+' = '+rupee(bill.total)+'.'+(state.step==='choose'?' There is also a pack awaiting your decision.':' You can review the full order before confirming.')};
 async function status(){const id=state.id||lastOrder;if(!id)return 'No synthetic order has been placed yet. Ask to review your basket when you’re ready.';const o=await context.order(id);return o?'Your latest synthetic order is '+o.status+' · '+rupee(o.total)+' · '+o.paymentStatus+'.':'No order found in this local session.'}
 async function catalog(text,priceOnly=false,availability=false){const all=await context.catalog(),rows=all.filter(p=>p.stock>0);
  if(!all.length)return 'The synthetic store has no catalog products.';
  if(priceOnly||availability){
   const {match}=require('./match.cjs'),clean=text.replace(/\b(?:what|is|the|price|of|for|how|much|cost|rate|daam|kitne|ka|does|please|do you have|do you stock|do you carry|have you got|available hai|available|hai kya|milta hai kya)\b/gi,' ').replace(/क्या|उपलब्ध है/g,' ').trim(),terms=clean.split(/[,;]|\b(?:and|aur)\b|और/i).map(t=>t.trim()).filter(Boolean);
   const found=new Map(),missing=[];for(const term of terms.slice(0,5)){const hits=match(term,all.map(p=>({...p,stock:100})));if(!hits.length)missing.push(term);else for(const h of hits){const p=all.find(x=>x.id===h.id);if(p)found.set(p.id,p)}}
   if(!found.size)return 'I couldn’t identify that exact product in the demo catalog. Could you tell me its brand or pack size?';
   return (availability?'Here’s the current availability:':'Here are matching catalog prices:')+'\n\n'+[...found.values()].map(p=>'• '+p.name+' ('+p.unit+') — '+rupee(p.price)+' · '+(p.stock>0?p.stock+' available':'out of stock')).join('\n')+(missing.length?'\n\nNo match for: '+missing.join(', ')+'.':'')+'\n\nWould you like me to help choose a pack?';
  }
  if(!rows.length)return 'The synthetic store has no available products.';
  return 'Here is what’s available in the synthetic store:\n\n'+rows.slice(0,20).map(p=>'• '+p.name+' ('+p.unit+') — '+rupee(p.price)+' · '+p.stock+' available').join('\n')+'\n\nTell me which pack and quantity you’d like.';
 }
 async function budget(text){const m=norm(text).match(/\b(?:under|within|budget(?: of)?|below|up to|tak)\s*(?:₹|rs\.?\s*)?(\d+(?:\.\d{1,2})?)/i)||norm(text).match(/(\d+(?:\.\d{1,2})?)\s*(?:ke andar|tak|रुपये में|के अंदर)/i),amount=Number(m?.[1]);if(!(amount>0&&amount<=100000))return 'What’s your budget in rupees?';
 const rows=(await context.catalog()).filter(p=>p.stock>0&&p.price<=amount).sort((a,b)=>a.price-b.price).slice(0,5);if(!rows.length)return 'No available single pack fits '+rupee(amount)+'. Would you like to see the catalog?';
 return 'Here are available packs within '+rupee(amount)+':\n\n'+rows.map(p=>'• '+p.name+' ('+p.unit+') — '+rupee(p.price)).join('\n')+'\n\nIndividual pack prices; delivery may cost extra. Which one would you like?';}
 function selected(term){const t=norm(term);if(/^(it|that|this|same|yeh|ye|वही|यह)$/.test(t))return state.cart.length===1?state.cart:[];const {match}=require('./match.cjs');const hits=match(t,state.cart.map(p=>({...p,stock:100})));return state.cart.filter(p=>norm(p.name+' '+p.unit).includes(t)||hits.some(h=>h.id===p.id));}
 async function edit(text,kind){if(state.step==='ordered')return 'That order has already been sent. RESET starts a new basket.';if(!state.cart.length)return 'Your basket is empty.';
 text=norm(text).replace(/^(?:please |can you |could you |would you )/,'');const parts=kind==='remove'?text.match(/^(?:remove|delete|take out|hat[a-z]*|हटाओ)\s+(.+)$/i):text.match(/^(?:change|set|make)\s+(.+)\s+(?:to|as)\s+(\d+)$/i);
 if(!parts)return 'Tell me the exact item and quantity to change.';
 const hits=selected(parts[1]);if(hits.length!==1){state.editPrompt={kind,qty:kind==='remove'?0:Number(parts[2])};return 'Which basket item do you mean?\n'+list();}
 delete state.editPrompt;const p=hits[0],qty=kind==='remove'?0:Number(parts[2]);if(!Number.isInteger(qty)||qty<0||qty>100)return 'Choose a quantity from 0 to 100.';
 if(qty){const live=await context.product(p.id);if(!live||live.stock<qty||live.name!==p.name||live.unit!==p.unit||live.price!==p.price)return 'That pack or quantity is no longer available at the reviewed price. Remove it and choose again.';p.qty=qty}else state.cart=state.cart.filter(x=>x.id!==p.id);
 if(state.step!=='choose')state.step='items';delete state.total;return (qty?'Updated '+p.name+' to '+qty+'.':'Removed '+p.name+'.')+'\n'+basket()}
 function suggestions(){
  if(state.step==='choose')return state.queue[0]?.hits?.length===1?[{label:'Add this pack',text:'yes'},{label:'Skip this item',text:'no'},{label:'My basket',text:'what is in my basket?'}]:[...state.queue[0].hits.map((p,i)=>({label:'Option '+(i+1),text:String(i+1)})),{label:'Skip',text:'no'}];
  if(state.step==='confirm')return [{label:'Confirm order',text:'confirm order'},{label:'Keep shopping',text:'more'},{label:state.fulfillment==='pickup'?'Switch to delivery':'Switch to pickup',text:state.fulfillment==='pickup'?'delivery':'pickup'}];
  if(state.step==='ordered')return [{label:'Track order',text:'where is my order?'},{label:'Repeat last order',text:'repeat last order'},{label:'Start another order',text:'reset'}];
  return state.cart.length?[{label:'My basket',text:'what is in my basket?'},{label:'Review order',text:'review my order'},{label:'Browse groceries',text:'what is available?'}]:[{label:'Browse groceries',text:'what is available?'},...(lastDraft?[{label:'Repeat last order',text:'repeat last order'}]:[{label:'2 milk packs',text:'2 amul taza doodh'},{label:'1 kg atta',text:'1 kg atta'}])];
 }
 function choice(){
  const current=state.queue?.[0];if(!current?.hits?.length)return '';
  const options=current.hits.map((p,i)=>(current.hits.length>1?(i+1)+'. ':'• ')+p.qty+' × '+p.name+' ('+p.unit+') — '+rupee(p.price*p.qty)).join('\n');
  return (locale==='hi'?'Yeh pack mila:':'Here’s what I found:')+'\n\n'+options+'\n\n'+(current.hits.length===1?'Would you like me to add this? Reply YES or NO.':'Which pack would you prefer? Choose an option.');
 }
 async function changeRelative(qty){
 if(state.step==='choose'){const current=state.queue[0];if(current.hits.length!==1)return 'Which pack should I change first?\n\n'+choice();
 const p=current.hits[0],live=await context.product(p.id),already=state.cart.find(x=>x.id===p.id)?.qty||0;
 if(!live||live.stock<already+qty||already+qty>100||live.price!==p.price||live.name!==p.name||live.unit!==p.unit)return 'That quantity is not available at the shown price. Choose a smaller quantity or skip this pack.';
 current.hits=[{...p,qty}];return 'Sure — I’ve changed the suggested quantity. Nothing has been added yet.\n\n'+choice();
 }
 if(!state.cart.length)return 'Which product would you like '+qty+' of?';
 if(state.cart.length!==1){state.editPrompt={kind:'quantity',qty};return 'Which item should I set to '+qty+' packs?\n'+list()}
 return edit('change '+state.cart[0].name+' to '+qty,'quantity');
 }
 async function friendlyNative(text){
  const before=state.step,answer=await chat(state,text,context);
  if(state.step==='choose'){
   const added=answer.match(/^Added ([^\n]+)/),missed=answer.match(/No available match for [^\n]+/);
   return (added?(locale==='hi'?'Ho gaya! ':'Nice choice! ')+'Added '+added[1]+'\n\n':missed?missed[0]+'\n\n':'')+choice();
  }
  if(/No available match/.test(answer)){
    const rows=(await context.catalog()).filter(p=>p.stock>0).slice(0,3);
    return 'I couldn’t find that exact pack. Could you share the brand or size?'+(rows.length?'\n\nHere are a few items actually available:\n'+rows.map(p=>'• '+p.name+' ('+p.unit+') — '+rupee(p.price)).join('\n'):'');
  }
  if(/^Added /.test(answer)){return (locale==='hi'?'Ho gaya! ':'Done! ')+answer.split('\n')[0]+'\n\n'+(state.cart.length?'Anything else, or shall I review your basket?':'What else would you like?');}
  if(before==='choose'&&text==='no')return 'No problem, I’ve skipped that item. What else can I get for you?';
  return answer;
 }
 async function repeatLast(){
  if(!lastDraft)return 'There’s no completed checkout to repeat in this test session yet. Tell me which groceries you need and I can help.';
  if(state.cart.length||state.step==='choose')return 'You already have a basket or pack choice in progress. Review it or clear it first; I won’t replace it without your say.';
  const prior=await context.order(lastDraft.id);
  if(!prior||!Array.isArray(prior.items)||prior.items.length!==lastDraft.items.length||!lastDraft.items.every(p=>prior.items.some(x=>x.id===p.id&&x.name===p.name&&x.qty===p.qty&&x.price===p.price)))return 'I couldn’t verify the earlier order in this synthetic session. Let’s build a new basket from the current catalog.';
  const draft=fresh(lastDraft.fulfillment),skipped=[],changed=[];
  for(const p of lastDraft.items){
   const live=await context.product(p.id);
   if(!live||live.stock<p.qty||live.name!==p.name||live.unit!==p.unit){skipped.push(p.name+' ('+p.unit+')');continue}
   if(!Number.isFinite(live.price)||live.price<0||!Number.isInteger(p.qty)||p.qty<1||p.qty>100){skipped.push(p.name);continue}
   if(live.price!==p.price)changed.push(p.name+': '+rupee(p.price)+' → '+rupee(live.price)+' per pack');
   draft.cart.push({id:live.id,name:live.name,unit:live.unit,qty:p.qty,price:live.price});
  }
  if(!draft.cart.length)return 'Sorry, none of the exact packs from your earlier order are available in the requested quantities. Nothing was added. Ask to see the available catalog.';
  state=draft;
  return 'I’ve copied the available packs from your last order into a new editable basket. No order has been placed.\n\n'+basket()+(changed.length?'\n\nPrice changes:\n• '+changed.join('\n• '):'')+(skipped.length?'\n\nUnavailable packs not added:\n• '+skipped.join('\n• '):'')+'\n\nWant to change anything before reviewing the new order?';
 }
 function reviewCopy(prefix=''){
  return prefix+'Let’s check your order together.\n\n'+list()+'\n\n'+(state.fulfillment==='pickup'?'Pickup · in 30 min (demo)\nPay at the store':'Delivery · synthetic address\nSimulated prepaid UPI only')+'\nTotal: '+rupee(state.total)+'\n\nDoes this look right? Say “confirm order” to place the test order, or keep shopping.';
 }
 async function respond(text){
  context.beginTurn?.();turns++;websiteCTA=false;websiteKind='root';const t=norm(text);let action=intent(text);
  if(/[\u0900-\u097f]|\b(haan|nahi|kitna|chahiye|kya|bhai|kar do|namaste)\b/i.test(text))locale='hi';else if(text.split(/\s+/).length>4)locale='en';
  if(action==='unknown'&&/\?|^(what|how|where|can you tell|could you tell|tell me|kya|kitna|kaise)\b/i.test(text)){
   const inferred=await classify(text);if(['basket','catalog','price','status','help'].includes(inferred))action=inferred;
  }
  if(['website','greet','reset','human'].includes(action)||(turns-lastOffer>=3&&(['catalog','price','budget','availability'].includes(action)||(action==='unknown'&&state.step==='items')))){websiteCTA=true;lastOffer=turns;websiteKind=['catalog','price','budget','availability','unknown'].includes(action)?'catalog':'root';}
  if(state.demoAttempt&&!['status','confirm','help','website','human','basket','catalog','price','availability','budget','greet'].includes(action))return 'I’m still checking whether your reviewed order went through. To avoid a duplicate, please ask for STATUS or say “confirm order” to retry that exact order. I won’t change the basket yet.';
  switch(action){
   case 'cancelEdit':if(state.editPrompt){delete state.editPrompt;return 'No problem, the basket is unchanged.'}return 'No edit is in progress.';
   case 'relativeQty':return changeRelative(relativeQty(text));
   case 'correction':{if(state.step!=='choose')return 'No changes made. Tell me which item you’d like to change.';const skipped=await friendlyNative('no');if(state.step==='choose')return skipped;const rest=text.replace(/^(?:no|nahi|nahin|नहीं)\s*(?:[,;]\s*|actually\s+|instead\s+)/i,'');return 'No problem, I skipped that pack.\n\n'+await friendlyNative(rest)}
   case 'availability':return catalog(text,false,true);
   case 'human':return 'Of course. I’m an automated assistant, and this demo is not connected to a live staff inbox. You can open the shop website to find its published contact options. You don’t need to share personal details here.';
   case 'reorder':return repeatLast();
   case 'website':return 'Here’s the shop website. You can browse the full catalog, choose packs and complete your order yourself. I’ll be here if you’d rather ask questions or need help.';
   case 'reset':if(state.id)lastOrder=state.id;state=fresh();return welcome;
   case 'greet':return state.cart.length?'Hi again! '+basket():(locale==='hi'?'Namaste! 👋 Main Rupesh Traders ka automated shopping assistant hoon. Aaj kya chahiye?':welcome);
   case 'help':return 'Happy to help!\n\n• Tell me what you need and the quantity.\n• I’ll show you matching packs and prices.\n• Review your basket, then explicitly confirm the test order.\n\nWhat would you like to buy?';
   case 'basket':return basket();
   case 'status':{if(state.demoAttempt&&context.reconcile){try{const o=await context.reconcile(state.demoAttempt);if(!o)return 'I can’t confirm the order outcome yet. Please retry “confirm order” for exactly the reviewed basket; I won’t create a new one.';const a=state.demoAttempt;lastOrder=o.id;lastDraft={id:o.id,items:a.items,fulfillment:a.fulfillment};state={...fresh(a.fulfillment),step:'ordered',id:o.id};}catch{return 'I couldn’t verify the last checkout yet. Do not start another order; try STATUS again or use human help.'}}return status()}
   case 'catalog':return (await catalog(text))+(websiteCTA?'\n\nFor the full catalog and self-checkout, the shop website is a convenient option.':'');
   case 'budget':return (await budget(text))+(websiteCTA?'\n\nYou can compare more packs and check out independently on the shop website.':'');
   case 'price':return (await catalog(text,true))+(websiteCTA?'\n\nThe shop website lets you browse current options and check out yourself.':'');
   case 'review':{const block=reviewState();if(block)return block;state.step='items';await chat(state,'cart',context);return reviewCopy()}
   case 'confirm':{const block=reviewState();if(block)return block;if(state.step!=='confirm'){state.step='items';await chat(state,'cart',context);return reviewCopy('Let’s review before placing anything.\n\n')}const reviewed={items:state.cart.map(({id,name,unit,qty,price})=>({id,name,unit,qty,price})),fulfillment:state.fulfillment};let answer;try{answer=await chat(state,'confirm',context)}catch{if(state.demoAttempt)return 'I’m checking whether your order went through. No new basket or payment is needed. Ask STATUS, or retry “confirm order” for the exact reviewed order.';throw Error('Checkout unavailable')}if(state.id){lastOrder=state.id;const order=await context.order(state.id);if(order&&Array.isArray(order.items))lastDraft={id:state.id,...reviewed};return 'Order received! ✅\n\n'+answer+'\n\nThis is a synthetic order; no real payment or delivery. '+(order?.status?'Status: '+order.status+'. ':'')+'You can ask me for an update anytime.'}return answer}
   case 'yes':if(state.step==='choose')return friendlyNative('yes');if(state.step==='confirm')return 'Please explicitly say “confirm order” if you agree with the reviewed total and fulfillment.';return 'What would you like me to add? Tell me a product and quantity.';
   case 'no':if(state.editPrompt){delete state.editPrompt;return 'No problem, the basket is unchanged.'}if(state.step==='choose')return friendlyNative('no');if(state.step==='confirm'){state.step='items';return 'No order was placed. Your basket is still here; edit or review it whenever you’re ready.'}return 'No changes made.';
   case 'select':if(state.step==='choose'&&state.queue[0]?.hits?.length===1&&/^\d+$/.test(t)&&Number(t)>1)return changeRelative(Number(t));if(state.step!=='choose')return 'There isn’t a pending pack choice. Tell me which product you want.';{const words=['first','second','third','fourth','fifth'];const index=words.findIndex(x=>t.startsWith(x));return friendlyNative(index>=0?String(index+1):t.replace(/^(option|number)\s+/,''))}
   case 'more':if(state.step==='ordered')return 'RESET starts a new basket.';if(state.step==='choose')return 'Please choose, add or skip the suggested pack first.';state.step='items';return 'Sure, what else would you like?';
   case 'clear':if(state.step==='ordered')return 'That order has already been placed; RESET starts a new basket.';state=fresh(state.fulfillment);return 'Your basket is empty now. What would you like to add?';
   case 'pickup':case 'delivery':if(state.step==='ordered')return 'RESET starts a new basket.';if(state.step==='confirm')state.step='items';state.fulfillment=action;delete state.total;if(action==='pickup'){state.pickupMinutes=30;delete state.address}else{state.address='Synthetic Demo Address Wakad 411057';delete state.pickupMinutes}return 'Synthetic '+action+' selected.'+(state.cart.length?' '+basket():' What groceries would you like?');
   case 'remove':case 'quantity':return edit(text,action);
   default:
    if(state.editPrompt){const hits=selected(text);if(hits.length===1){const e=state.editPrompt;delete state.editPrompt;return edit(e.kind==='remove'?'remove '+hits[0].name:'change '+hits[0].name+' to '+e.qty,e.kind)}return 'Which basket item did you mean?\n'+list()}
    if(state.step==='ordered')return 'Your synthetic order has been placed. Ask for STATUS or say RESET to start another order.';
    if(state.step==='confirm'){state.step='items';delete state.total;}
    if(state.step==='choose'){
      if(/^\d{1,3}$/.test(t)&&state.queue[0]?.hits?.length===1&&Number(t)>0&&Number(t)<=100)return changeRelative(Number(t));
      const current=state.queue[0],term=norm(text).replace(/^(?:i want|the|please|only)\s+/,'');
      const hits=current.hits.filter(p=>norm(p.name+' '+p.unit).replace(/\s/g,'').includes(term.replace(/\s/g,'')));
      if(hits.length===1){current.hits=hits;return choice()}
      return 'Let’s choose the right pack first.\n\n'+choice();
    }
    return friendlyNative(text);
  }
 }
 return {welcome,suggestions,snapshot,queue(text){const job=tail.then(()=>respond(text));tail=job.catch(()=>{});return job},get state(){return state},get websiteCTA(){return websiteCTA},get websiteHref(){return websiteCTA?websiteLink(websiteKind):null}};
}
module.exports={createConversation,intent,fresh,welcome,websiteLink};
