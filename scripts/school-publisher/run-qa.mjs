// Replays a sanitized Google QA readback file into the local source prototype.
import assert from 'node:assert/strict';
import { readFileSync,writeFileSync,mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { QaSourceJournal } from './qa-journal.mjs';
import { FakeQaDestination } from './fake-destination.mjs';
if(process.argv.length!==4)throw Error('usage: node run-qa.mjs <sanitized-google-qa.json> <result.json>');
globalThis.fetch=()=>{throw Error('Network disabled for local source QA');};
const bytes=readFileSync(process.argv[2]),source=JSON.parse(bytes);
assert.equal(source.versions.length,3);assert.equal(new Set(source.versions.map(v=>v.sourceEventId)).size,1);
assert.ok(source.versions.every(v=>v.key==='school-qa-reschedule-20261202'));
const sourceId=source.versions[0].sourceEventId,dir=mkdtempSync(join(tmpdir(),'school-source-writer-qa-'));
const paths={source:join(dir,'source.sqlite'),destination:join(dir,'destination.sqlite')};
const actionIds=[1,2,3].map(n=>'62000000-0000-4000-8000-'+String(n).padStart(12,'0')); // pii:ok explicit synthetic client action UUIDs
let journal,destination,rollbackOnce=true;
function open(){journal=new QaSourceJournal(paths.source,{allowedSourceId:sourceId,fault:stage=>{
 if(rollbackOnce && stage==='before_commit' && journal.snapshot()?.revision===2){rollbackOnce=false;throw Error('synthetic_rollback');}
}});destination=new FakeQaDestination(paths.destination);}
open();const receipts=[],intents=[];
for(let i=0;i<3;i++){
 const frame=source.versions[i];const intent={actionId:actionIds[i],sourceOccurrenceId:sourceId,
  expectedRevision:journal.snapshot()?.revision || 0,status:frame.sourceStatus==='cancelled'?'Cancelled':'Scheduled',
  startsAtUtc:frame.start,endsAtUtc:frame.end,timeZoneId:'Asia/Tehran'};
 // A frozen client intent, not the Google file's ordinal, owns this action key.
 intents.push(intent);writeFileSync(join(dir,'frozen-intents.json'),JSON.stringify(intents,null,2));
 if(i===1){assert.throws(()=>journal.commit(intent),/synthetic_rollback/);assert.equal(journal.snapshot().revision,1);
  assert.equal(journal.list().length,1);assert.equal(journal.readAction(actionIds[i]),null);}
 receipts.push(journal.commit(intent));
}
assert.deepEqual(receipts.map(r=>r.revision),[1,2,3]);
for(let i=0;i<3;i++)assert.deepEqual(journal.commit(intents[i]),receipts[i]);
assert.equal(journal.list().length,3);
const publisherFixturePath=process.argv[3].replace(/\.json$/,'.publisher-fixture.json');
if(publisherFixturePath===process.argv[3])throw Error('result_path_must_end_in_json');
writeFileSync(publisherFixturePath,JSON.stringify({environment:'Local QA capture after source commit, before any destination call',
 sourceSha256:createHash('sha256').update(bytes).digest('hex'),wireContractPinned:false,
 events:journal.list().map(row=>({eventId:row.event_id,payloadDigest:row.digest,outboxState:row.state,payload:row.payload}))},null,2)+'\n');
await journal.dispatch(receipts[0].eventId,destination);destination.loseNextResponse=true;
assert.equal((await journal.dispatch(receipts[1].eventId,destination)).state,'unknown');
assert.equal((await journal.dispatch(receipts[2].eventId,destination)).state,'blocked_prior_version');
journal.close();destination.close();open();
const recovered=await journal.dispatch(receipts[1].eventId,destination);assert.equal(recovered.state,'delivered');
await journal.dispatch(receipts[2].eventId,destination);
const before=destination.stats().sendCalls;
for(const receipt of receipts)await journal.dispatch(receipt.eventId,destination);
assert.equal(destination.stats().sendCalls,before);assert.equal(before,3);
assert.deepEqual(destination.stats().notices,[{kind:'cancelled',n:1},{kind:'changed',n:1}]);
const output={executedAtUtc:new Date().toISOString(),environment:'Local Node SQLite source journal + independent SQLite fake destination; no WordPress/MySQL, Bridge, Google API or Telegram calls',
 sourceSha256:createHash('sha256').update(bytes).digest('hex'),sourceOccurrenceId:sourceId,
 sourceVersionsAllocatedByWriter:receipts.map(r=>r.revision),googleOrdinalsUsedAsVersions:false,
 atomicRollbackVerified:true,replayedActionsAdditionalVersions:0,unknownSendRecoveredByReceiptOnly:true,
 laterVersionBlockedWhileUnknown:true,dispatchReplayAdditionalSends:0,
 publisherFixturePath,sourceReceipts:receipts,sourceSnapshot:journal.snapshot(),outbox:journal.list().map(r=>({eventId:r.event_id,revision:r.revision,state:r.state,attempts:r.attempts})),
 destination:destination.stats(),databases:paths,externalNetworkCalls:0,realRecipients:0,registrationOrConsentWritten:false,
 limits:['Local SQLite transaction proof only, not a WordPress/MySQL implementation','Payload schema is local, not the unsigned/unpinned publisher HTTP contract','Receipt signatures and QA credentials are not implemented or created','No production flag, registration writer or identity mapping is changed']};
writeFileSync(process.argv[3],JSON.stringify(output,null,2)+'\n');journal.close();destination.close();
console.log(JSON.stringify({passed:true,sourceVersions:3,rollback:true,replayAdditionalVersions:0,sendCalls:3,changed:1,cancelled:1,duplicateSends:0,realRecipients:0}));
