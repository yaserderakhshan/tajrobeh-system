import test from 'node:test';
import assert from 'node:assert/strict';
import {openQaHub,writeHubConsent} from './qa-hub-writer.mjs';
const id=n=>'69000000-0000-4000-8000-'+String(n).padStart(12,'0'); // pii:ok synthetic QA UUID
const context={occurrenceId:id(1),chatId:'901',privateChat:true,verifiedTelegram:true};
const intent={context,actionId:id(3),expectedVersion:0,status:'Confirmed',expectedRegistrationId:null,explicitChoice:'Telegram',reviewToken:'TEST'};
const ack={actionId:id(3),state:'acknowledged',current:{registrationId:id(4),version:1,status:'Confirmed',channel:'Telegram'}};
test('GAS Hub writer persists one local row and binds only an explicit acknowledged consent',()=>{
 let h=openQaHub();h.register(context,id(2));h.register(context,id(2));assert.equal(h.snapshot().length,2);
 assert.equal(h.get(context,id(2)).consent,null);h.prepare(context,id(2),intent);
 assert.doesNotMatch(JSON.stringify(h.snapshot()),/reviewToken|TEST/);
 h=openQaHub(h.snapshot());h.result(context,id(2),ack);
 assert.equal(h.get(context,id(2)).registrationId,id(4));
 assert.equal(h.result(context,id(2),ack).consent.version,1);
 assert.throws(()=>h.register(context,id(8)),/identity_conflict/);
});
test('unknown action survives restart and observed Confirmed never becomes acknowledgement or a retry',async()=>{
 let h=openQaHub();h.register(context,id(2));h.prepare(context,id(2),intent);h.result(context,id(2),{state:'unknown',actionId:id(3)});
 h=openQaHub(h.snapshot());h.observe(context,id(2),{state:'review',context,current:ack.current});
 assert.equal(h.get(context,id(2)).registrationId,null);assert.equal(h.get(context,id(2)).action.state,'unknown');
 let calls=0;const client={intent:()=>intent,submit:()=>{calls++;throw Error('must_not_send');}};
 const result=await writeHubConsent({hub:h,client,context,localId:id(2),review:{},...intent});
 assert.equal(result.action.state,'unknown');assert.equal(calls,0);
 assert.throws(()=>h.prepare(context,id(2),{...intent,actionId:id(5)}),/unresolved/);
});
test('cross account, missing explicit choice, stale action and binding changes fail closed',()=>{
 const h=openQaHub();h.register(context,id(2));
 assert.throws(()=>h.prepare(context,id(2),{...intent,explicitChoice:undefined}),/explicit/);
 assert.throws(()=>h.get({...context,chatId:'902'},id(2)),/identity/);
 assert.throws(()=>h.register({...context,privateChat:false},id(8)),/private/);
 h.prepare(context,id(2),intent);
 assert.throws(()=>h.result(context,id(2),{...ack,actionId:id(8)}),/not_current/);
 assert.throws(()=>h.result(context,id(2),{...ack,current:{...ack.current,version:0}}),/binding/);
 h.result(context,id(2),ack);
 assert.throws(()=>h.prepare(context,id(2),{...intent,actionId:id(5),expectedRegistrationId:id(9)}),/binding/);
 assert.throws(()=>h.prepare(context,id(2),{...intent,status:'Withdrawn',explicitChoice:'WithdrawTelegram'}),/conflict/);
});
test('decline is a local registration with zero Bridge writes; withdrawal keeps the canonical registration id',()=>{
 const h=openQaHub();h.register(context,id(2));assert.equal(h.get(context,id(2)).action,null);
 h.prepare(context,id(2),intent);h.result(context,id(2),ack);
 h.prepare(context,id(2),{...intent,actionId:id(5),expectedVersion:1,expectedRegistrationId:id(4),status:'Withdrawn',explicitChoice:'WithdrawTelegram'});
 h.result(context,id(2),{...ack,actionId:id(5),current:{...ack.current,version:2,status:'Withdrawn',channel:null}});
 assert.equal(h.get(context,id(2)).registrationId,id(4));assert.equal(h.get(context,id(2)).consent.status,'Withdrawn');
});
test('network boundary is claimed before submission and a legacy sheet is never converted',async()=>{
 let h=openQaHub();h.register(context,id(2));let calls=0;
 const client={intent:()=>intent,submit:async()=>{
  calls++;assert.equal(h.get(context,id(2)).action.state,'unknown');throw Error('synthetic_process_failure_after_commit');
 }};
 await assert.rejects(writeHubConsent({hub:h,client,context,localId:id(2),review:{},...intent}),/process_failure/);
 h=openQaHub(h.snapshot());
 assert.equal((await writeHubConsent({hub:h,client,context,localId:id(2),review:{},...intent})).action.state,'unknown');
 assert.equal(calls,1);
 const legacy=[['legacy registration header'],['old registration without consent']],old=openQaHub(legacy);
 assert.throws(()=>old.register(context,id(2)),/isolated_qa_sheet/);
 assert.deepEqual(old.snapshot(),legacy);
});

test('only one pre-network claim is granted and restart cannot reclaim unknown',()=>{
 let h=openQaHub();h.register(context,id(2));h.prepare(context,id(2),intent);
 assert.equal(h.claim(context,id(2),intent.actionId),true);
 assert.equal(h.claim(context,id(2),intent.actionId),false);
 h=openQaHub(h.snapshot());assert.equal(h.claim(context,id(2),intent.actionId),false);
});
