'use strict';
// Dedicated local sandbox process. Never deploy as Firebase Function or import into production.
const http=require('node:http');
const {createMetaWebhook,createNodeWebhookHandler}=require('../functions/whatsapp-meta-adapter.cjs');
const {createSyntheticBackend}=require('../tests/fixtures/whatsapp-simulator.cjs');
const ASSIGNED=Object.freeze({wabaId:'1364834919046339',phoneId:'1549533331577899',appId:'1501175121341493'});
function createSandbox(env,transport,now=Date.now){
 if(env.WAKAD_META_TEST_ENABLED!=='1')return {webhook:createMetaWebhook(),backend:null};
 if(env.WAKAD_META_WABA_ID!==ASSIGNED.wabaId||env.WAKAD_META_PHONE_ID!==ASSIGNED.phoneId||env.WAKAD_META_APP_ID!==ASSIGNED.appId||!/^\d{8,15}$/.test(env.WAKAD_META_TEST_RECIPIENT||'')||typeof transport!=='function')throw Error('Missing assigned sandbox IDs, one explicitly enrolled test recipient, or transport.');
 const backend=createSyntheticBackend(),recipient=env.WAKAD_META_TEST_RECIPIENT;
 const webhook=createMetaWebhook({mode:'meta-test-sandbox',config:{...ASSIGNED,version:env.WAKAD_META_GRAPH_VERSION,verifyToken:env.WAKAD_META_VERIFY_TOKEN,appSecret:env.WAKAD_META_APP_SECRET,accessToken:env.WAKAD_META_ACCESS_TOKEN},testRecipient:recipient,agent:backend.agent,resolveLinkedIdentity:async from=>from===recipient?{verifiedAccountLink:true,synthetic:true,waId:from,contact:'demo-linked'}:null,http:transport,now,supportRoute:'https://wakad-circle.web.app/'});
 return {webhook,backend};
}
function launch(env=process.env){
 // Actual sandbox sends require a separate explicit operator switch. No network by default.
 if(env.WAKAD_META_TEST_ENABLED==='1'&&env.WAKAD_META_TEST_SEND!=='1')throw Error('Explicit test transport activation required.');
 const sandbox=createSandbox(env,(url,options)=>fetch(url,options));
 const server=http.createServer({requestTimeout:15000,headersTimeout:10000,maxHeaderSize:8192},createNodeWebhookHandler(sandbox.webhook));
 const port=Number(env.WAKAD_META_TEST_PORT||8788);if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid local port');
 server.listen(port,'127.0.0.1',()=>console.log('Wakad test webhook: '+sandbox.webhook.status+' on loopback port '+port));
 return server;
}
if(require.main===module){try{launch()}catch{console.error('Wakad sandbox configuration rejected; no server started.');process.exitCode=1}}
module.exports={createSandbox,launch,ASSIGNED};
