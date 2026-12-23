'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{translate,modelAvailable}=require('../scripts/rupesh-local-demo.cjs');
test('model discovery and interpretation only target fixed loopback Qwen endpoint',async()=>{
 const calls=[];const fetcher=async(url,opts)=>{calls.push(url);if(url.endsWith('/api/tags'))return {ok:true,json:async()=>({models:[{name:'qwen3:1.7b'}]})};const req=JSON.parse(opts.body);assert.equal(req.model,'qwen3:1.7b');assert.equal(req.stream,false);assert.equal(req.think,false);return {ok:true,json:async()=>({message:{content:JSON.stringify({queries:['2 Amul Taaza 500ml']})}})}};
 assert.equal(await modelAvailable(fetcher),true);assert.deepEqual(await translate('two packs Amul milk',fetcher),['2 Amul Taaza 500ml']);assert.deepEqual(calls,['http://127.0.0.1:11434/api/tags','http://127.0.0.1:11434/api/chat']);
});
test('model unavailable, personal-looking input and malformed result fall back safely',async()=>{
 let calls=0;const fetcher=async()=>{calls++;throw Error('offline')};assert.equal(await modelAvailable(fetcher),false);assert.deepEqual(await translate('milk',fetcher),[]);assert.deepEqual(await translate('1234567890',fetcher),[]);assert.equal(calls,2);
 assert.deepEqual(await translate('milk',async()=>({ok:true,json:async()=>({message:{content:'{"queries":["https://example.invalid"]}'}})})),[]);
});
