// Isolated integration runner. All credentials/context are synthetic values supplied by the Bridge test.
// Real HTTP is restricted by the clients to loopback. Google and Telegram are not contacted.
import { QaPublisherDestination } from './qa-publisher-wire.mjs';
import { normalRegistrationFixture } from './normal-registration-fixture.mjs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import assert from 'node:assert/strict';
const {BRIDGE_QA_URL:baseUrl,BRIDGE_QA_BOT_KEY:botKey,BRIDGE_QA_PUBLISHER_KEY:key,
 BRIDGE_QA_OCCURRENCE:occurrenceId,BRIDGE_QA_CHAT:chatId,BRIDGE_QA_FIXTURE:fixturePath}=process.env;
if(!fixturePath)throw Error('explicit_frozen_qa_fixture_required');
const trace=[];
const transport=async({url,...request})=>{
 const response=await fetch(url,request);trace.push({method:request.method,status:response.status,path:new URL(url).pathname});return response;
};
const gasHttp=request=>{
 const raw=execFileSync(process.execPath,[fileURLToPath(new URL('./qa-loopback-http.mjs',import.meta.url))],{
  input:JSON.stringify({baseUrl,request}),encoding:'utf8',timeout:15000,maxBuffer:32768});
 const result=JSON.parse(raw);trace.push({method:request.method,status:result.code,path:new URL(request.url).pathname});return result;
};
let hub=normalRegistrationFixture({http:gasHttp,chatId,occurrenceId,botKey});
assert.equal(hub.pick(),true);
assert.equal(hub.snapshot().length,2);assert.equal(hub.state().consent,null);
const choice=()=>hub.buttons().filter(b=>b.callback_data.startsWith('ev:srchoose:')).at(-1)?.callback_data;
assert.ok(choice());const confirmButton=choice();hub.callback(confirmButton);
const confirmed=hub.state();assert.equal(confirmed.action.state,'acknowledged');assert.equal(confirmed.consent.version,1);
hub.callback(confirmButton);assert.equal(trace.filter(x=>x.method==='PUT').length,1);
const localId=confirmed.localId;
hub=normalRegistrationFixture({snapshot:hub.snapshot(),http:gasHttp,chatId,occurrenceId,botKey});
assert.equal(hub.register().localRegistrationId,localId);assert.equal(hub.snapshot().length,2);
const {events}=JSON.parse(await readFile(fixturePath,'utf8'));
assert.equal(events.length,3);
const publisher=new QaPublisherDestination({baseUrl,key,transport}),receipts=[];
const reader=process.env.BRIDGE_QA_STEP_ACK==='1'?createInterface({input:process.stdin}):null;
const input=reader?.[Symbol.asyncIterator]();
for(const event of events){
 const result=await publisher.send(event);receipts.push(result.bridgeReceipt);
 assert.deepEqual((await publisher.readReceipt(event)).bridgeReceipt,result.bridgeReceipt);
 // Concurrent replay is the SAME action/body, never a new publication.
 const replay=await Promise.all([publisher.send(event),publisher.send(event)]);
 for(const row of replay)assert.deepEqual(row.bridgeReceipt,result.bridgeReceipt);
 if(input){
  console.log(JSON.stringify({checkpoint:'publication',revision:event.payload.revision,receipt:result.bridgeReceipt}));
  const next=await input.next();if(next.done||next.value!==String(event.payload.revision))throw Error('qa_dispatch_checkpoint_missing');
 }
}
hub.callback('ev:srview:'+localId);assert.ok(choice());hub.callback(choice());
const withdrawn=hub.state();
assert.equal(withdrawn.action.state,'acknowledged');assert.equal(withdrawn.consent.version,2);
assert.equal(withdrawn.registrationId,confirmed.registrationId);
assert.deepEqual(receipts.map(r=>r.requiresNotice),[false,true,true]);
console.log(JSON.stringify({checkpoint:'complete',registrationId:confirmed.registrationId,localRegistrationId:localId,
 hubRows:hub.snapshot().length-1,consent:withdrawn.consent,confirmedVersion:confirmed.consent.version,
 bridgeReceipts:receipts,trace,googleSheet:'local emulator; actual tgEvPick_/tgEvRegister_/tgOnEv_ and signed GAS HTTP formatter',realTelegramCalls:0}));
reader?.close();
process.stdin.unref();
process.exitCode=0;
