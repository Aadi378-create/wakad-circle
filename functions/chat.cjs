const {decode}=require('./match.cjs');
const {quote}=require('./domain.cjs');
const help='Send groceries, e.g. 2 Amul taza 500ml, 1 kg atta. CART reviews your basket. RESET starts over without cancelling placed orders.';
const line=p=>p.qty+' × '+p.name+' · '+p.unit+' @ ₹'+p.price;
function suggest(s){
 const missed=[];
 while(s.queue.length&&!s.queue[0].hits.length)missed.push(s.queue.shift().part);
 const prefix=missed.length?'No available match for '+missed.join(', ')+'. Please resend with brand and size.\n':'';
 if(!s.queue.length){s.step='items';return prefix+help}
 const {part,hits}=s.queue[0];
 s.step='choose';
 return prefix+'For “'+part+'”\n'+hits.map((p,i)=>(i+1)+'. '+line(p)).join('\n')+
 '\n'+(hits.length===1?'Reply YES to add.':'Reply with a number to review.')+' NO skips this item.';
}
async function chat(s,input,ctx){
 const t=input.trim(),cmd=t.toLowerCase(),yes=['yes','haan','ha','हाँ'].includes(cmd);
 if(!s.step||cmd==='reset'){
  for(const k of Object.keys(s))delete s[k];
  Object.assign(s,{step:'name',cart:[]});
  if(cmd!=='reset'&&t.length<=500&&/\d|,/.test(t)&&!/@|\d{6}/.test(t))s.first=t;
  return 'Welcome to Rupesh Traders, the WhatsApp ordering assistant! What is your full name?';
 }
 if(!t||t.length>500)return 'Send a short text message (up to 500 characters).';
 function startItems(){
  s.step='items';
  const first=s.first;delete s.first;
  return first?chat(s,first,ctx):help;
 }
 switch(s.step){
 case 'name':
  if(t.length<2||t.length>80||!/\p{L}/u.test(t))return 'Please type your name.';
  s.name=t;s.step='phone';return 'Confirm your phone number by typing your 10-digit WhatsApp mobile number.';
 case 'phone':
  if(t.replace(/\D/g,'').replace(/^91(?=\d{10}$)/,'')!==ctx.from.slice(2))return 'Please enter the number you are messaging from.';
  s.step='address';return 'Enter your full address with PIN. We deliver in 411057. For store pickup you can type PICKUP.';
 case 'address':
  if(cmd==='pickup'){s.step='eta';s.fulfillment='pickup';return 'Arriving in how many minutes? 15, 30, 45, 60, 90 or 120.'}
  if(t.length<10||t.length>300||!/\b411057\b/.test(t))return 'Enter a full local address with PIN 411057 or type PICKUP.';
  s.address=t;s.step='mode';return 'DELIVERY (prepaid UPI, ₹25 up to ₹500, free above) or PICKUP (pay at store)?';
 case 'mode':
  if(cmd==='pickup'){s.step='address';return chat(s,t,ctx)}
  if(cmd!=='delivery')return 'Choose DELIVERY or PICKUP.';
  s.fulfillment='delivery';return startItems();
 case 'eta':
  if(![15,30,45,60,90,120].includes(Number(t)))return 'Choose 15, 30, 45, 60, 90 or 120 minutes.';
  s.pickupMinutes=Number(t);return startItems();
 case 'choose':{
  const hits=s.queue[0].hits;
  if(cmd==='no'){s.queue.shift();return suggest(s)}
  if(hits.length>1&&hits[Number(t)-1]){
   s.queue[0].hits=[hits[Number(t)-1]];return suggest(s);
  }
  if(!yes||hits.length!==1)return suggest(s);
  const p=hits[0],old=s.cart.find(i=>i.id===p.id),qty=(old?.qty||0)+p.qty;
  const live=await ctx.product(p.id);
  s.queue.shift();
  if(!live||live.name!==p.name||live.price!==p.price||live.unit!==p.unit||live.stock<qty||qty>100||(!old&&s.cart.length>=15))
   return 'Could not add that pack. Check stock, price or basket limits.\n'+suggest(s);
  if(old)Object.assign(old,p,{qty});else s.cart.push(p);
  return 'Added '+line(p)+'.\n'+suggest(s);
 }
 case 'items':
  if(cmd==='clear'){s.cart=[];return 'Basket cleared. '+help}
  if(cmd==='cart'||cmd==='checkout'){
   if(!s.cart.length)return 'Basket empty. '+help;
   const bill=quote(s.cart,new Map(s.cart.map(p=>[p.id,{...p,stock:p.qty}])),s.fulfillment,true);
   s.total=bill.total;s.step='confirm';
   return s.cart.map(line).join('\n')+'\n'+(s.fulfillment==='pickup'?'Pickup in '+s.pickupMinutes+' min · pay at store':'Delivery ₹'+bill.deliveryFee+' to '+s.address+' · prepay by UPI')+'\nTotal ₹'+bill.total+'. Reply CONFIRM to place, MORE to edit or CLEAR to empty.';
  }
  s.queue=await decode(t,await ctx.catalog(),ctx.ai);
  return suggest(s);
 case 'confirm':
  if(cmd==='clear'||cmd==='more'){s.step='items';return cmd==='clear'?chat(s,t,ctx):help}
  if(cmd!=='confirm')return 'Reply CONFIRM, MORE or CLEAR.';
  try{
   const pickup=s.fulfillment==='pickup';
   const result=await ctx.place({items:s.cart,expectedTotal:s.total,name:s.name,fulfillment:s.fulfillment,
    ...(pickup?{pickupMinutes:s.pickupMinutes,paymentChoice:'cash'}:{address:s.address,pin:'411057',paymentChoice:'upi'})});
   s.step='ordered';s.id=result.id;delete s.address;delete s.name;s.cart=[];
   return 'Order '+result.id.slice(-8)+' sent to Wakad Circle via Rupesh Traders. '+(pickup?'Pay ₹'+result.total+' at pickup.':ctx.paymentInstruction||'Pay ₹'+result.total.toFixed(2)+' via UPI to 8262924901@axisbank (Aadi Jain). Send the 12-digit UTR here. The store must verify payment before acceptance. Never share your PIN.')+' Reply STATUS for updates.';
  }catch(e){
   if(!['failed-precondition','invalid-argument','resource-exhausted'].includes(e.code))throw e;
   s.step='items';return e.message+' Type CLEAR to rebuild your cart or CART to review.';
  }
 case 'ordered':{
  if(/^\d{12}$/.test(t)&&s.fulfillment==='delivery'){
   try{await ctx.claim(s.id,t);return 'Reference submitted for bank verification. Reply STATUS to check.'}
   catch(e){if(e.code!=='failed-precondition')throw e}
  }
  const o=await ctx.order(s.id);
  return o.status+' · ₹'+o.total+' · '+o.paymentStatus+' '+(o.paymentIssue||'')+' Reply RESET for another order.';
 }
 }
}
module.exports={chat};
