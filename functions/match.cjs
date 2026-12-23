const aliases={
 doodh:'milk',dudh:'milk',दूध:'milk',taaza:'taza',दही:'curd',dahi:'curd',
 aloo:'potato',alu:'potato',आलू:'potato',pyaaz:'onion',pyaz:'onion',kanda:'onion',कांदा:'onion',
 tamatar:'tomato',टमाटर:'tomato',chawal:'rice',chaval:'rice',चावल:'rice',aata:'atta',आटा:'atta',
 chini:'sugar',cheeni:'sugar',shakkar:'sugar',namak:'salt',tel:'oil',anda:'egg',eggs:'egg',
 bread:'bread',kela:'banana',seb:'apple',daal:'dal',ek:'1',do:'2',teen:'3',char:'4',two:'2',one:'1',three:'3',paanch:'5','एक':'1','दो':'2','तीन':'3','चार':'4','पांच':'5','पाँच':'5','लीटर':'l','किलो':'kg','ग्राम':'g','मिलीलीटर':'ml'
};
function normalize(s){
 return s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\d.]+/gu,' ').trim().split(/\s+/).map(w=>Object.hasOwn(aliases,w)?aliases[w]:w).join(' ');
}
function size(s){
 const m=s.match(/(\d+(?:\.\d+)?)\s*(kg|kilos?|gms?|grams?|g|ml|litres?|liters?|ltr|l)\b/i);
 if(!m)return null;
 const u=m[2].toLowerCase();
 return {text:m[0],type:/^(m|l)/.test(u)?'volume':'mass',n:Number(m[1])*(/^(k|l)/.test(u)?1000:1)};
}
function near(a,b){
 if(a===b)return 1;
 if(Math.min(a.length,b.length)<4||Math.abs(a.length-b.length)>2)return 0;
 let row=Array.from({length:b.length+1},(_,i)=>i);
 for(const x of a){
  const next=[row[0]+1];
  for(let i=0;i<b.length;i++)next.push(Math.min(next[i]+1,row[i+1]+1,row[i]+Number(x!==b[i])));
  row=next;
 }
 return row.at(-1) <= (a.length>=7 ? 2 : 1) ? 0.78 : 0;
}
function match(query,catalog){
 let q=normalize(query),wanted=size(q);
 if(wanted)q=q.replace(wanted.text,' ');
 const counts=q.match(/\d+(?:\.\d+)?/g)||[],qty=Number(counts[0]||1);
 if(counts.length>1||!Number.isInteger(qty)||qty<1||qty>100)return [];
 const words=q.replace(/\d+/g,' ').split(/\s+/).filter(w=>w&&!/^(please|pls|send|want|need|i|mujhe|chahiye|dena|packets?|packs?|bottles?|pcs|x|of|give|me|bhejo|lao|ke|ka|ki|mujhko|चाहिए|मुझे|देना|भेजो|के|का|की|पैकेट|पैक|बोतल)$/.test(w));
 if(!words.length)return [];
 const hits=[];
 for(const p of catalog){
  let count=qty;
  if(wanted){
   const pack=size(p.unit);
   if(!pack||pack.type!==wanted.type||!wanted.n||!pack.n)continue;
   const ratio=wanted.n/pack.n;
   if(!Number.isInteger(ratio)||(counts.length&&ratio!==1))continue;
   count*=ratio;
  }
  if(count>100||count>p.stock)continue;
  const tokens=normalize(p.name).split(' ');
  const score=words.reduce((s,w)=>s+Math.max(...tokens.map(t=>near(w,t))),0)/words.length;
  if(score>=.7)hits.push({id:p.id,name:p.name,unit:p.unit,price:p.price,qty:count,score});
 }
 return hits.sort((a,b)=>b.score-a.score||a.qty-b.qty).slice(0,5);
}
async function decode(text,catalog,ai){
 const parts=text.split(/[,;+\n]|\b(?:and|aur|ani)\b|और/i).map(s=>s.trim()).filter(Boolean);
 if(!parts.length||parts.length>10)return [];
 const results=[];
 for(const part of parts){
  let hits=match(part,catalog);
  if(!hits.length&&ai&&!/\d{7}|@|https?:/i.test(part)){
   const queries=await ai(part).catch(()=>[]);
   if(queries.length){
    for(const query of queries)results.push({part,hits:match(query,catalog)});
    continue;
   }
  }
  results.push({part,hits});
 }
 return results;
}
module.exports={match,decode};
