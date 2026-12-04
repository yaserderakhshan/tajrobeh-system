import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {normalRegistrationFixture} from './normal-registration-fixture.mjs';
const registrationId='6a000000-0000-4000-8000-000000000002'; // pii:ok synthetic QA registration
function server(){
 let version=0,status='Unregistered',channel=null,lose=false,reads=0,puts=0;const nonces=new Set();
 return {set lose(v){lose=v;},get puts(){return puts;},get reads(){return reads;},http:r=>{
  const u=new URL(r.url),payload=r.method==='GET'?u.search.slice(1):r.body;
  const prefix=r.method==='GET'?'read':'write';
  assert.equal(r.headers['Tajrobeh-Signature'],'v1='+createHmac('sha256','qa-only-normal-registration-key').update('school-bot-public-occurrence-registration-'+prefix+'.v1:'+r.headers['Tajrobeh-Timestamp']+':'+payload).digest('hex'));
  const id=r.method==='GET'?u.searchParams.get('requestId'):JSON.parse(r.body).requestId;
  assert.ok(!nonces.has(id));nonces.add(id);
  if(r.method==='GET'){reads++;return {code:200,body:{registrationId:version?registrationId:null,version,status,channel,reviewToken:'TEST'+version}};}
  puts++;const body=JSON.parse(r.body);assert.deepEqual(Object.keys(body),['occurrenceId','chatId','requestId','actionId','expectedVersion','status','reviewToken']);
  if(body.expectedVersion!==version)return {code:409};version++;status=body.status;channel=status==='Confirmed'?'Telegram':null;
  if(lose)return {code:0};return {code:200,body:{registrationId,version,status,channel}};
 }};
}
const choice=f=>f.buttons().filter(b=>b.callback_data.startsWith('ev:srchoose:')).at(-1).callback_data;
test('normal picker writes one ordinary Hub row; explicit callback binds Bridge id and withdrawal updates same row',()=>{
 const s=server(),f=normalRegistrationFixture({http:s.http});assert.equal(f.pick(),true);
 assert.equal(f.snapshot().length,2);assert.equal(f.snapshot()[1][1],'QA-EVENT');assert.equal(f.state().registrationId,null);assert.equal(s.puts,0);
 const button=choice(f);assert.ok(Buffer.byteLength(button)<=64);
 f.callback(button);assert.equal(s.puts,1);assert.equal(f.state().registrationId,registrationId);assert.equal(f.state().consent.version,1);
 f.callback(button);assert.equal(s.puts,1);
 const id=f.state().localId;assert.equal(f.register().localRegistrationId,id);assert.equal(f.snapshot().length,2);
 f.callback('ev:srview:'+id);f.callback(choice(f));assert.equal(f.state().consent.status,'Withdrawn');assert.equal(f.state().consent.version,2);assert.equal(f.state().registrationId,registrationId);
 assert.doesNotMatch(JSON.stringify(f.snapshot()),/reviewToken|TEST/);
});
test('lost PUT acknowledgement is persisted unknown before HTTP and GET after restart does not bind or resubmit',()=>{
 const s=server(),f=normalRegistrationFixture({http:r=>{if(r.method==='PUT')assert.equal(f.state().action.state,'unknown');return s.http(r);}});
 f.pick();s.lose=true;const button=choice(f);f.callback(button);
 assert.equal(f.state().action.state,'unknown');assert.equal(f.state().registrationId,null);
 const g=normalRegistrationFixture({snapshot:f.snapshot(),http:s.http});g.callback('ev:srview:'+g.state().localId);
 assert.equal(g.state().observedCurrent.status,'Confirmed');assert.equal(g.state().registrationId,null);assert.equal(g.state().action.state,'unknown');assert.equal(s.puts,1);
 assert.equal(g.buttons().some(b=>b.callback_data.startsWith('ev:srchoose:')),false);
});
test('disabled feature preserves legacy route; old rows, foreign actor and changed mapping cannot acquire consent',()=>{
 const s=server(),off=normalRegistrationFixture({enabled:false,http:s.http});off.pick();assert.equal(off.snapshot().length,1);assert.equal(s.reads,0);assert.equal(s.puts,0);
 const f=normalRegistrationFixture({http:s.http});assert.throws(()=>f.register({...f.message,from:{id:'902'}}),/private_actor/);assert.equal(f.snapshot().length,1);
 f.sheet.appendRow(['','QA-EVENT','','','','','','بات','901','ثبت شد']);
 assert.throws(()=>f.register(),/legacy/);assert.equal(f.snapshot().length,2);assert.equal(s.puts,0);assert.equal(f.sheet.getRange(1,11).getValue(),'');
 const g=normalRegistrationFixture({http:s.http});g.pick();const button=choice(g);g.config.BRIDGE_SCHOOL_REGISTRATION_QA_OCCURRENCES={};g.callback(button);assert.equal(s.puts,0);
});
test('site form and a mapped event outside the chat allowlist never infer Telegram consent',()=>{
 const s=server(),f=normalRegistrationFixture({http:s.http});
 const r=f.ctx.tgEvFromForm_({event:f.event.id,name:'',phone:'',role:'',code:''});assert.equal(r.ok,true);assert.equal(f.snapshot().length,1);assert.equal(s.reads,0);
 f.config.BRIDGE_SCHOOL_REGISTRATION_QA_CHATS=[];f.pick();assert.equal(s.reads,0);assert.equal(s.puts,0);
});
test('changing source row during HTTP rejects binding; stale or foreign callbacks cannot submit',()=>{
 const s=server();let f;
 f=normalRegistrationFixture({http:r=>{const response=s.http(r);if(r.method==='PUT')f.sheet.getRange(2,9).setValue('902');return response;}});
 f.pick();f.callback(choice(f));assert.equal(s.puts,1);assert.equal(f.state().registrationId,null);assert.equal(f.state().action.state,'unknown');
 const g=normalRegistrationFixture({http:s.http});g.pick();const button=choice(g);
 const key='sre:'+button.split(':')[2],cached=JSON.parse(g.ctx.CacheService.getScriptCache().get(key));
 cached.review.receivedAt-=301;g.ctx.CacheService.getScriptCache().put(key,JSON.stringify(cached),300);
 g.callback(button);assert.equal(s.puts,1);
 g.config.BRIDGE_SCHOOL_REGISTRATION_QA='0';g.callback('ev:srview:'+g.state().localId);assert.equal(s.puts,1);
});
