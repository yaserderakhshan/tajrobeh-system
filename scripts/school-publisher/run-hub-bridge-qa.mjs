// Isolated integration runner. All credentials/context are synthetic values supplied by the Bridge test.
// Real HTTP is restricted by the clients to loopback. Google and Telegram are not contacted.
import { QaConsentClient } from './qa-consent-wire.mjs';
import { QaPublisherDestination } from './qa-publisher-wire.mjs';
import { openQaHub,writeHubConsent } from './qa-hub-writer.mjs';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import assert from 'node:assert/strict';
const {BRIDGE_QA_URL:baseUrl,BRIDGE_QA_BOT_KEY:botKey,BRIDGE_QA_PUBLISHER_KEY:key,
 BRIDGE_QA_OCCURRENCE:occurrenceId,BRIDGE_QA_CHAT:chatId,BRIDGE_QA_FIXTURE:fixturePath}=process.env;
if(!fixturePath)throw Error('explicit_frozen_qa_fixture_required');
const context={occurrenceId,chatId,privateChat:true,verifiedTelegram:true};
const localId=randomUUID(),trace=[];
const transport=async({url,...request})=>{
 const response=await fetch(url,request);trace.push({method:request.method,status:response.status,path:new URL(url).pathname});return response;
};
const client=new QaConsentClient({baseUrl,botKey,transport});
let hub=openQaHub();hub.register(context,localId);hub.register(context,localId);
assert.equal(hub.snapshot().length,2);assert.equal(hub.get(context,localId).consent,null);
const review=await client.read(context);assert.equal(review.state,'review');
assert.equal(review.current.status,'Unregistered');
const confirmed=await writeHubConsent({hub,client,context,localId,review,actionId:randomUUID(),status:'Confirmed',explicitChoice:'Telegram'});
assert.equal(confirmed.action.state,'acknowledged');assert.equal(confirmed.consent.version,1);
hub=openQaHub(hub.snapshot());assert.equal(hub.get(context,localId).registrationId,confirmed.registrationId);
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
const latest=await client.read(context);hub.observe(context,localId,latest);
assert.equal(hub.get(context,localId).registrationId,confirmed.registrationId);
const withdrawn=await writeHubConsent({hub,client,context,localId,review:latest,actionId:randomUUID(),status:'Withdrawn',explicitChoice:'WithdrawTelegram'});
assert.equal(withdrawn.action.state,'acknowledged');assert.equal(withdrawn.consent.version,2);
assert.equal(withdrawn.registrationId,confirmed.registrationId);
assert.deepEqual(receipts.map(r=>r.requiresNotice),[false,true,true]);
console.log(JSON.stringify({checkpoint:'complete',registrationId:confirmed.registrationId,localRegistrationId:localId,
 hubRows:hub.snapshot().length-1,consent:withdrawn.consent,confirmedVersion:confirmed.consent.version,
 bridgeReceipts:receipts,trace,googleSheet:'local emulator of actual schoolreg.gs',realTelegramCalls:0}));
reader?.close();
process.stdin.unref();
process.exitCode=0;
