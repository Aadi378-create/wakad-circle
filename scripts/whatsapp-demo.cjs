'use strict';
const readline=require('node:readline/promises');
const {createSyntheticBackend}=require('../tests/fixtures/whatsapp-simulator.cjs');
async function run(){const h=createSyntheticBackend(),dashboard=h.startOwnerDashboard(orders=>{if(orders.length)console.log('[SIMULATED SHOPKEEPER] '+orders.map(o=>o.id+' '+o.status+' ₹'+o.total).join(', '))});
 const rl=readline.createInterface({input:process.stdin,output:process.stdout,terminal:process.stdout.isTTY});
 console.log('WAKAD WHATSAPP SIMULATOR — NOT CONNECTED. Synthetic orders only. MENU or HELP. EXIT quits.');
 try{for await(const line of rl){if(line.trim().toUpperCase()==='EXIT')break;console.log((await h.message(line)).text)}}finally{rl.close();dashboard.stop();}}
run().catch(e=>{console.error(e.message);process.exitCode=1});
