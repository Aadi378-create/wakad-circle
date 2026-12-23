(function(root){
 function normalize(value){const result={};if(!value||typeof value!=='object'||Array.isArray(value))return result;for(const [id,qty]of Object.entries(value))if(/^[1-9]\d*$/.test(id)&&Number.isSafeInteger(Number(id))&&Number.isInteger(qty)&&qty>0&&qty<=100)result[id]=qty;return result}
 function reconcile(value,products){const result=normalize(value),byId=new Map(products.map(p=>[String(p.id),p]));for(const id of Object.keys(result)){const product=byId.get(id);if(!product||product.stock<1)delete result[id];else result[id]=Math.min(result[id],product.stock)}return result}
 async function checkoutAttempt(storage,uid,payload,crypto,confirmChange){
  if(typeof uid!=='string'||!uid)throw Error('Sign in first.');
  const key='wc-checkout-attempt-'+uid;
  const canonical=JSON.stringify({...payload,items:[...payload.items].sort((a,b)=>a.id-b.id)});
  const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical))),x=>x.toString(16).padStart(2,'0')).join('');
  let prior;try{prior=JSON.parse(storage.getItem(key)||'null')}catch{throw Error('Checkout storage is unavailable. Check your browser settings before ordering.')}
  if(prior?.fingerprint===fingerprint&&/^[a-zA-Z0-9-]{16,80}$/.test(prior.requestId))return {key,requestId:prior.requestId};
  if(prior&&!await confirmChange())throw Error('Review My orders before starting a different checkout.');
  const requestId=crypto.randomUUID();
  try{storage.setItem(key,JSON.stringify({requestId,fingerprint}))}catch{throw Error('Checkout storage is unavailable. Check your browser settings before ordering.')}
  return {key,requestId};
 }
 function clearCheckoutAttempt(storage,attempt){try{const current=JSON.parse(storage.getItem(attempt.key)||'null');if(current?.requestId===attempt.requestId)storage.removeItem(attempt.key)}catch{}}
 const api={normalize,reconcile,checkoutAttempt,clearCheckoutAttempt};if(typeof module==='object')module.exports=api;else root.WCCart=api;
})(typeof window==='object'?window:this);
