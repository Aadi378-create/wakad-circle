const test=require('node:test'),assert=require('node:assert/strict');
const {match,decode}=require('../functions/match.cjs'),{chat}=require('../functions/chat.cjs');
const {quote}=require('../functions/domain.cjs'),{signed}=require('../functions/whatsapp.cjs');
const milk={id:1,name:'Amul Taaza toned milk',unit:'500 ml',price:30,stock:5};
const catalog=[milk,{...milk,id:2,name:'Other milk',unit:'1 L'}];
test('misspellings, Hindi and compatible packs',()=>{
 assert.equal(match('amul taza दूध',catalog)[0].id,1);
 assert.equal(match('1 litre amul milkk',catalog)[0].qty,2);
 for(const q of ['milk 200ml','7 amul','bread','0 milk','milk 1 kg'])assert.deepEqual(match(q,catalog),[]);
});
test('ambiguous matches need selection then explicit confirmation',async()=>{
 const s={step:'items',cart:[]},ctx={catalog:async()=>catalog,product:async()=>milk};
 for(const q of ['milk','yes','1']){await chat(s,q,ctx);assert.equal(s.cart.length,0)}
 await chat(s,'yes',ctx);assert.equal(s.cart[0].id,1);
 await chat(s,'milk',ctx);await chat(s,'no',ctx);assert.equal(s.cart[0].qty,1);
});
test('AI suggestions resolved through catalog only and stock changes block add',async()=>{
 const s={step:'items',cart:[]},ctx={catalog:async()=>catalog,product:async()=>({...milk,stock:0}),ai:async()=>['amul milk']};
 assert.match(await chat(s,'unknown',ctx),/Amul Taaza/);
 await chat(s,'yes',ctx);assert.equal(s.cart.length,0);
 assert.equal((await decode('unknown',catalog,async()=>['invented']))[0].hits.length,0);
});
test('WhatsApp fee boundary in paise',()=>{
 for(const [price,fee] of [[499,25],[500,25],[500.01,0]])assert.equal(quote([{id:1,qty:1}],new Map([[1,{...milk,price}]]),'delivery',true).deliveryFee,fee);
});
test('bad signature cannot start a turn',()=>assert.equal(signed(Buffer.from('x'),'sha256='+'0'.repeat(64),'test'),false));
