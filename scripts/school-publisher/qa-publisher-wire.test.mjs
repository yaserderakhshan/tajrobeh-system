import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash,createHmac } from 'node:crypto';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { QaSourceJournal } from './qa-journal.mjs';
import { QaPublisherDestination,publisherSignature } from './qa-publisher-wire.mjs';
import { publisherPackets,fixtureKey } from './wire-fixture.mjs';
const timestamp=1796230000;
const nonce=n=>'67000000-0000-4000-8000-'+String(n).padStart(12,'0'); // pii:ok synthetic nonce
const first=JSON.parse(publisherPackets[0].body);
const packet=(i=0)=>({eventId:'a'.repeat(32),payload:JSON.parse(publisherPackets[i].body),payloadDigest:publisherPackets[i].payloadDigest});
function bridgeFixture(){
 const receipts=new Map(),calls=[],seen=new Set();let loseResponse=false;
 return {calls,receipts,set loseResponse(v){loseResponse=v;},transport:async request=>{
  const url=new URL(request.url);assert.equal(url.origin,'http://127.0.0.1:8123');assert.equal(url.search,'');
  const n=request.headers['Tajrobeh-Publisher-Nonce'];assert.ok(!seen.has(n));seen.add(n);calls.push(request);
  const purpose=request.method==='POST'?'school-qa-publisher-ingest.v1:':'school-qa-publisher-receipt.v1:';
  const payload=request.method==='POST'?request.body:url.pathname.split('/').at(-2);
  const signed=purpose+request.headers['Tajrobeh-Publisher-Timestamp']+':'+n+':'+payload;
  assert.equal(request.headers['Tajrobeh-Publisher-Signature'],'v1='+createHmac('sha256',fixtureKey).update(signed).digest('hex'));
  if(request.method==='GET')return receipts.has(payload)?Response.json(receipts.get(payload)):Response.json({}, {status:404});
  const body=JSON.parse(request.body),payloadDigest=createHash('sha256').update(request.body).digest('hex');
  const receipt={actionId:body.actionId,sourceOccurrenceId:body.sourceOccurrenceId,revision:body.revision,payloadDigest,
   requiresNotice:body.revision>1,acceptedAtUtc:'2026-12-02T20:00:00Z'};
  receipts.set(body.actionId,receipt);if(loseResponse){loseResponse=false;throw Error('response_lost');}return Response.json(receipt);
 }};
}
test('publisher POST and receipt GET match the independently supplied Bridge vectors',()=>{
 assert.equal(Buffer.byteLength(publisherPackets[0].body),307);
 assert.equal(publisherSignature(fixtureKey,'school-qa-publisher-ingest.v1:',timestamp,nonce(1),publisherPackets[0].body),
  'v1=10d4ca0afe4ac81de786e79ffb89baa61bd09d5d04fbd4399d5b005bca8d359c'); // pii:ok synthetic HMAC
 assert.equal(publisherSignature(fixtureKey,'school-qa-publisher-receipt.v1:',timestamp,nonce(2),first.actionId),
  'v1=338cb778c40affe5162904a8384773e8e999f618bd2d7b29787153b660830ff0'); // pii:ok synthetic HMAC
});
test('all three original byte bodies and digests survive the adapter without modification',async()=>{
 const fixture=bridgeFixture();let n=0;const client=new QaPublisherDestination({baseUrl:'http://127.0.0.1:8123/',key:fixtureKey,transport:fixture.transport,now:()=>timestamp,nonce:()=>nonce(++n)});
 for(let i=0;i<3;i++){const value=packet(i);const result=await client.send(value);assert.equal(result.bridgeReceipt.revision,i+1);
  assert.equal(fixture.calls.at(-1).body,publisherPackets[i].body);assert.equal(result.payloadDigest,publisherPackets[i].payloadDigest);
  assert.deepEqual(await client.readReceipt(value),result);}
 assert.equal(new Set(fixture.calls.map(c=>c.headers['Tajrobeh-Publisher-Nonce'])).size,6);
});
test('source-journal unknown is recovered by signed GET after adapter and journal restart',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'school-wire-qa-'));let j;const fixture=bridgeFixture();let n=10;
 const open=()=>j=new QaSourceJournal(join(dir,'source.sqlite'),{allowedSourceId:first.sourceOccurrenceId,now:()=>first.committedAt});
 const client=()=>new QaPublisherDestination({baseUrl:'http://127.0.0.1:8123/',key:fixtureKey,transport:fixture.transport,now:()=>timestamp,nonce:()=>nonce(++n)});
 open();t.after(()=>{j.close();rmSync(dir,{recursive:true,force:true});});
 const r=j.commit({actionId:first.actionId,sourceOccurrenceId:first.sourceOccurrenceId,expectedRevision:0,status:first.status,
  startsAtUtc:first.startsAtUtc,endsAtUtc:first.endsAtUtc,timeZoneId:first.timeZoneId});
 fixture.loseResponse=true;assert.equal((await j.dispatch(r.eventId,client())).state,'unknown');j.close();open();
 assert.equal((await j.dispatch(r.eventId,client())).state,'delivered');
 assert.deepEqual(fixture.calls.map(c=>c.method),['POST','GET']);assert.equal(fixture.receipts.size,1);
});
test('receipt scope/digest mismatch and missing receipt do not confirm a source action',async()=>{
 const fixture=bridgeFixture();let n=20;const client=new QaPublisherDestination({baseUrl:'http://127.0.0.1:8123/',key:fixtureKey,transport:fixture.transport,now:()=>timestamp,nonce:()=>nonce(++n)});
 assert.equal(await client.readReceipt(packet()),null);await client.send(packet());
 for(const field of ['actionId','sourceOccurrenceId','revision','payloadDigest']){
  const old=fixture.receipts.get(first.actionId);fixture.receipts.set(first.actionId,{...old,[field]:field==='revision'?9:'wrong'});
  await assert.rejects(client.readReceipt(packet()),/publisher_receipt_mismatch/);fixture.receipts.set(first.actionId,old);
 }
});
test('production destinations, changed packet bytes, extra fields and reused nonce fail closed',async()=>{
 for(const baseUrl of ['https://bridge.tajrobeh.life/','http://example.test/','http://127.0.0.1:8123/api','http://u:p@localhost/'])
  assert.throws(()=>new QaPublisherDestination({baseUrl,key:fixtureKey,transport:()=>{}}),/qa_loopback_origin_required/);
 const fixture=bridgeFixture();const client=new QaPublisherDestination({baseUrl:'http://127.0.0.1:8123/',key:fixtureKey,transport:fixture.transport,now:()=>timestamp,nonce:()=>nonce(30)});
 await assert.rejects(client.send({...packet(),payload:{...first,revision:9}}),/digest/);
 await assert.rejects(client.send({...packet(),payload:{...first,chatId:'not-a-source-field'}}),/invalid_publisher_packet/);
 await client.send(packet());await assert.rejects(client.readReceipt(packet()),/qa_nonce_reused/);
});
