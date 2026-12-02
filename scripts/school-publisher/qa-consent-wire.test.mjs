import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { QaConsentClient } from './qa-consent-wire.mjs';
const uuid=n=>'68000000-0000-4000-8000-'+String(n).padStart(12,'0'); // pii:ok synthetic QA UUID
const ctx={occurrenceId:uuid(1),chatId:'901',privateChat:true,verifiedTelegram:true};
const key='qa-only-bot-consent-key';
function fixture(){
 const calls=[],seen=new Set();let version=0,status='Unregistered',channel=null,failPut=false,losePutAck=false,httpPutStatus=200;
 const transport=async request=>{
  const url=new URL(request.url);assert.equal(url.origin,'http://127.0.0.1:8124');assert.equal(request.redirect,'error');calls.push(request);
  const payload=request.method==='GET'?url.search.slice(1):request.body;
  const prefix=request.method==='GET'?'school-bot-public-occurrence-registration-read.v1:':'school-bot-public-occurrence-registration-write.v1:';
  const expected='v1='+createHmac('sha256',key).update(prefix+request.headers['Tajrobeh-Timestamp']+':'+payload).digest('hex');
  assert.equal(request.headers['Tajrobeh-Signature'],expected);
  const id=request.method==='GET'?url.searchParams.get('requestId'):JSON.parse(request.body).requestId;
  assert.ok(!seen.has(id));seen.add(id);
  if(request.method==='GET')return Response.json({registrationId:version?uuid(2):null,version,status,channel,reviewToken:'qa_review_'+version});
  assert.equal(url.search,'');assert.equal(Buffer.byteLength(payload)<=1024,true);assert.doesNotMatch(payload,/[^\x20-\x7e]|\\/);
  const body=JSON.parse(payload);assert.deepEqual(Object.keys(body),['occurrenceId','chatId','requestId','actionId','expectedVersion','status','reviewToken']);
  if(failPut)throw Error('synthetic_timeout');if(httpPutStatus!==200)return Response.json({}, {status:httpPutStatus});
  version++;status=body.status;channel='Telegram';if(losePutAck)throw Error('response_lost_after_commit');return Response.json({registrationId:uuid(2),version,status,channel});
 };
 return {calls,transport,set inApp(value){channel=value?'InApp':null;},set failPut(value){failPut=value;},set losePutAck(value){losePutAck=value;},set httpPutStatus(value){httpPutStatus=value;}};
}
function client(f){let n=10;return new QaConsentClient({baseUrl:'http://127.0.0.1:8124/',botKey:key,transport:f.transport,now:()=>1796230000,requestId:()=>uuid(++n)});}
test('canonical GET and PUT use independent purposes and preserve returned registration identity',async()=>{
 const f=fixture(),c=client(f);const review=await c.read(ctx);
 assert.equal(f.calls[0].url.split('?')[1],'occurrenceId='+ctx.occurrenceId+'&chatId=901&requestId='+uuid(11));
 assert.equal(review.current.registrationId,null);assert.equal(review.current.reviewToken,undefined);
 const intent=c.intent(review,{actionId:uuid(3),status:'Confirmed',explicitChoice:'Telegram'});
 const result=await c.submit(intent);assert.equal(result.state,'acknowledged');assert.equal(result.current.registrationId,uuid(2));
 const next=await c.read(ctx);const withdrawn=c.intent(next,{actionId:uuid(4),status:'Withdrawn',explicitChoice:'WithdrawTelegram'});
 assert.equal((await c.submit(withdrawn)).current.status,'Withdrawn');assert.equal(f.calls.length,4);
});
test('InApp, lack of explicit choice and unverifiable/public chat cannot trigger Telegram consent',async()=>{
 const f=fixture(),c=client(f);
 for(const bad of [{...ctx,privateChat:false},{...ctx,verifiedTelegram:false},{...ctx,chatId:'-901'}, {...ctx,chatId:'9223372036854775808'}])await assert.rejects(c.read(bad),/verified_private_qa_context_required/);
 assert.equal(f.calls.length,0);const review=await c.read(ctx);
 assert.throws(()=>c.intent(review,{actionId:uuid(3),status:'Confirmed'}),/explicit_channel_choice_required/);
 f.inApp=true;const inApp=await c.read(ctx);
 assert.throws(()=>c.intent(inApp,{actionId:uuid(3),status:'Confirmed',explicitChoice:'Telegram'}),/inapp_consent_requires_browser/);
 assert.equal(f.calls.filter(r=>r.method==='PUT').length,0);
});
test('expired review or server precondition conflict requires another review, never a new automatic action',async()=>{
 const f=fixture();let clock=1796230000,n=100;
 const c=new QaConsentClient({baseUrl:'http://127.0.0.1:8124/',botKey:key,transport:f.transport,now:()=>clock,requestId:()=>uuid(++n)});
 const intent=c.intent(await c.read(ctx),{actionId:uuid(3),status:'Confirmed',explicitChoice:'Telegram'});
 clock+=300;assert.equal((await c.submit(intent)).state,'requires_review');assert.equal(f.calls.length,1);
 clock-=300;f.httpPutStatus=409;assert.equal((await c.submit(intent)).state,'requires_review');assert.equal(f.calls.length,2);
});
test('unknown write is not confirmed by an independent GET and does not retry automatically',async()=>{
 const f=fixture(),c=client(f);const intent=c.intent(await c.read(ctx),{actionId:uuid(3),status:'Confirmed',explicitChoice:'Telegram'});
 f.failPut=true;assert.equal((await c.submit(intent)).state,'unknown');const observation=await c.read(ctx);
 assert.equal(observation.state,'review');assert.equal(f.calls.filter(r=>r.method==='PUT').length,1);
 assert.equal(intent.actionId,uuid(3));assert.equal(intent.expectedVersion,0);
});
test('malformed reads and unbound registration acknowledgements cannot become confirmed consent',async()=>{
 let n=200;const c=new QaConsentClient({baseUrl:'http://127.0.0.1:8124/',botKey:key,now:()=>1796230000,requestId:()=>uuid(++n),
  transport:async()=>Response.json({version:0,status:'Unregistered'})});
 await assert.rejects(c.read(ctx),/review_token/);
 const f=fixture(),valid=client(f);const r=await valid.read(ctx);const intent=valid.intent(r,{actionId:uuid(3),status:'Confirmed',explicitChoice:'Telegram'});
 valid.transport=async()=>Response.json({version:1,status:'Confirmed',channel:'InApp',registrationId:uuid(2)});
 assert.equal((await valid.submit(intent)).state,'unknown');
});

test('current consent observed after a lost write response is not an action receipt',async()=>{
 const f=fixture(),c=client(f);const intent=c.intent(await c.read(ctx),{actionId:uuid(3),status:'Confirmed',explicitChoice:'Telegram'});
 f.losePutAck=true;assert.equal((await c.submit(intent)).state,'unknown');const observation=await c.read(ctx);
 assert.equal(observation.state,'review');assert.equal(observation.current.status,'Confirmed');
 assert.equal('actionId' in observation,false);assert.equal(f.calls.filter(r=>r.method==='PUT').length,1);
});
