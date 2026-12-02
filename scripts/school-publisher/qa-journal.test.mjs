import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { QaSourceJournal } from './qa-journal.mjs';
import { FakeQaDestination } from './fake-destination.mjs';
const source='qa/source/one-occurrence';
const id=n=>'61000000-0000-4000-8000-'+String(n).padStart(12,'0'); // pii:ok synthetic action UUID
const intent=(n,patch={})=>({actionId:id(n),sourceOccurrenceId:source,expectedRevision:n-1,
 status:n===3?'Cancelled':'Scheduled',startsAtUtc:n===1?'2026-12-05T16:00:00+03:30':'2026-12-05T17:00:00+03:30',
 endsAtUtc:n===1?'2026-12-05T16:30:00+03:30':'2026-12-05T17:30:00+03:30',timeZoneId:'Asia/Tehran',...patch});
function setup(t,options={}){
 const dir=mkdtempSync(join(tmpdir(),'school-source-journal-test-'));let journal,destination;
 const open=()=>journal=new QaSourceJournal(join(dir,'source.sqlite'),{allowedSourceId:source,...options});
 open();destination=new FakeQaDestination(join(dir,'receiver.sqlite'));
 t.after(()=>{journal.close();destination.close();rmSync(dir,{recursive:true,force:true});});
 return {get j(){return journal;},get d(){return destination;},restart(){journal.close();destination.close();open();destination=new FakeQaDestination(join(dir,'receiver.sqlite'));}};
}
test('snapshot, action receipt and pending outbox survive restart as one commit',t=>{
 const f=setup(t);const receipt=f.j.commit(intent(1));assert.equal(receipt.revision,1);
 f.restart();assert.deepEqual(f.j.readAction(id(1)),receipt);assert.equal(f.j.snapshot().revision,1);
 assert.equal(f.j.list().length,1);assert.equal(f.j.list()[0].state,'pending');
 assert.equal(f.d.stats().sendCalls,0);
});
for(const stage of ['after_snapshot','before_commit'])test('rollback at '+stage+' leaves no new snapshot/action/outbox',t=>{
 let inject=false;const f=setup(t,{fault:at=>{if(inject && at===stage)throw Error('synthetic_rollback');}});
 f.j.commit(intent(1));inject=true;assert.throws(()=>f.j.commit(intent(2)),/synthetic_rollback/);
 f.restart();assert.equal(f.j.snapshot().revision,1);assert.equal(f.j.readAction(id(2)),null);assert.equal(f.j.list().length,1);
});
test('lost commit response is recovered with the same action, not a second version',t=>{
 let inject=true;const f=setup(t,{fault:stage=>{if(inject && stage==='after_commit_before_response'){inject=false;throw Error('lost_commit_response');}}});
 assert.throws(()=>f.j.commit(intent(1)),/lost_commit_response/);f.restart();
 const first=f.j.readAction(id(1));assert.equal(first.revision,1);assert.deepEqual(f.j.commit(intent(1)),first);
 assert.equal(f.j.list().length,1);
});
test('replay preserves receipt; conflicting action, stale CAS and unchanged source do not allocate versions',t=>{
 const f=setup(t);const first=f.j.commit(intent(1));f.j.commit(intent(2));f.j.commit(intent(3));
 assert.deepEqual(f.j.commit(intent(1)),first);assert.equal(f.j.snapshot().revision,3);
 assert.throws(()=>f.j.commit(intent(1,{status:'Cancelled'})),/action_conflict/);
 assert.throws(()=>f.j.commit(intent(4,{expectedRevision:2})),/source_version_conflict/);
 assert.throws(()=>f.j.commit(intent(4,{status:'Cancelled'})),/source_unchanged/);
 assert.equal(f.j.list().length,3);
 const restored=f.j.commit(intent(4,{startsAtUtc:intent(1).startsAtUtc,endsAtUtc:intent(1).endsAtUtc}));
 assert.equal(restored.revision,4);
});
test('unknown send is looked up after both stores restart, without resend; later version waits',async t=>{
 const f=setup(t);const receipts=[1,2,3].map(n=>f.j.commit(intent(n)));
 assert.equal((await f.j.dispatch(receipts[2].eventId,f.d)).state,'blocked_prior_version');
 await f.j.dispatch(receipts[0].eventId,f.d);f.d.loseNextResponse=true;
 assert.equal((await f.j.dispatch(receipts[1].eventId,f.d)).state,'unknown');
 assert.equal((await f.j.dispatch(receipts[2].eventId,f.d)).state,'blocked_prior_version');
 f.restart();assert.equal((await f.j.dispatch(receipts[1].eventId,f.d)).state,'delivered');
 await f.j.dispatch(receipts[2].eventId,f.d);
 for(const row of receipts)await f.j.dispatch(row.eventId,f.d);
 assert.equal(f.d.stats().sendCalls,3);assert.equal(f.d.stats().events,3);
 assert.deepEqual(f.d.stats().notices,[{kind:'cancelled',n:1},{kind:'changed',n:1}]);
 assert.ok(f.j.list().every(row=>row.state==='delivered'));
});
test('missing or mismatched unknown receipt never authorizes another send',async t=>{
 const f=setup(t);const receipt=f.j.commit(intent(1));
 const destination={send:async()=>{throw Error('timeout');},readReceipt:async()=>null};
 assert.equal((await f.j.dispatch(receipt.eventId,destination)).state,'unknown');
 let sends=0;const mismatched={send:async()=>{sends++;},readReceipt:async()=>({status:'accepted',eventId:'other',payloadDigest:'wrong',receiptId:'wrong'})};
 assert.equal((await f.j.dispatch(receipt.eventId,mismatched)).state,'unknown');
 assert.equal(sends,0);assert.equal(f.j.event(receipt.eventId).attempts,1);
});
test('concurrent dispatch claims only one send',async t=>{
 const f=setup(t);const receipt=f.j.commit(intent(1));
 await Promise.all(Array.from({length:4},()=>f.j.dispatch(receipt.eventId,f.d)));
 assert.equal(f.d.stats().sendCalls,1);assert.equal(f.d.stats().events,1);
 assert.equal((await f.j.recover(receipt.eventId,f.d)).state,'delivered');
});
test('no recipient fields, invalid dates or source outside QA scope can enter the journal',t=>{
 const f=setup(t);
 assert.throws(()=>f.j.commit({...intent(1),chatId:'not-a-source-field'}),/invalid_source_intent/);
 assert.throws(()=>f.j.commit(intent(1,{startsAtUtc:'2026-02-31T12:00:00Z'})),/invalid_source_time/);
 assert.throws(()=>f.j.commit(intent(1,{sourceOccurrenceId:'qa/source/other'})),/qa_source_not_allowed/);
 assert.equal(f.j.list().length,0);
});
test('receiver acceptance followed by a receipt-store failure recovers without resending',async t=>{
 const f=setup(t);const receipt=f.j.commit(intent(1));
 f.j.db.exec("CREATE TRIGGER lost_ack BEFORE UPDATE OF state ON source_outbox WHEN NEW.state='delivered' BEGIN SELECT RAISE(FAIL,'synthetic receipt-store failure'); END");
 assert.equal((await f.j.dispatch(receipt.eventId,f.d)).state,'unknown');assert.equal(f.d.stats().events,1);
 f.j.db.exec('DROP TRIGGER lost_ack');f.restart();
 assert.equal((await f.j.dispatch(receipt.eventId,f.d)).state,'delivered');assert.equal(f.d.stats().sendCalls,1);
});
