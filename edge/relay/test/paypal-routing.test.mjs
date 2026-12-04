import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import worker from '../src/index.js';
import {describeTelegram,Store,PAYPAL_CONTACT_TTL_MS} from '../src/core.js';
import {makeEnv,upd,tgReq} from './helpers.mjs';
const endpoint='https://bridge.example.invalid/api/v2/communication/webhooks/telegram-webhook';
const describe=(u,on=true)=>describeTelegram(JSON.stringify(u),u,false,false,false,on);
function contact(id,chat=8,owner=chat){const u=upd(id,chat);delete u.message.text;u.message.contact={user_id:owner,phone_number:'+0000000000'};return u;} // pii:ok synthetic own-contact fixture
test('PayPal commands use their own flag and only the sender private chat; ordinary billing commands are not widened',()=>{
 for(const text of ['/start pa_Synthetic123','/ok_abc123','/no_abc123','/ok_abc123@example_bot']){
  const u=upd(1,8,text);assert.equal(describe(u).target,'bridge');assert.equal(describe(u,false).target,'bot');
  u.message.from.id=9;assert.equal(describe(u).target,'bot');u.message.from.id=8;u.message.chat.type='group';assert.equal(describe(u).target,'bot');
 }
 const collision=upd(8,8,'/start pa_'+'x'.repeat(40));
 assert.equal(describeTelegram(JSON.stringify(collision),collision,true,false,false,false).target,'bot');
 for(const text of ['/start pa_','/start pa_'+'x'.repeat(49),'/ok_'+'x'.repeat(17),'/ok_abc extra','/ok_bad-code','/pay','/start pay_example','/start tu_'+'a'.repeat(32)])assert.equal(describe(upd(1,8,text)).target,'bot');
});
test('routing lease survives SQLite reopen, expires, is not renewed by replay and is cleared by another start',()=>{
 const dir=mkdtempSync(join(tmpdir(),'paypal-relay-')),file=join(dir,'q.sqlite');let db,s;
 const reopen=()=>{db?.close();db=new DatabaseSync(file);s=new Store({exec(q,...args){const st=db.prepare(q);if(/^\s*(select|with|pragma)\b/i.test(q))return {toArray:()=>st.all(...args)};return {rowsWritten:Number(st.run(...args).changes),toArray:()=>[]};}});};
 try{
  reopen();const item=describe(upd(1,8,'/start pa_Synthetic123'));assert.equal(s.add(item,1000),true);reopen();
  assert.equal(s.paypalContactActive('tg:8',2,1001),true);assert.equal(s.paypalContactActive('tg:9',2,1001),false);
  assert.equal(s.paypalContactActive('tg:8',0,1001),false);
  assert.equal(s.add(item,1000+PAYPAL_CONTACT_TTL_MS),false);assert.equal(s.paypalContactActive('tg:8',2,1000+PAYPAL_CONTACT_TTL_MS),false);
  s.add(describe(upd(2,8,'/start other')),1002);assert.equal(s.paypalContactActive('tg:8',3,1003),false);
 }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
test('contact requires a live routing flow, own contact and flag; accepted contact closes flow without claiming a financial decision',async()=>{
 const E=makeEnv({BRIDGE_PAYPAL_ENABLED:'1',BRIDGE_LINK_ENDPOINT:endpoint,BRIDGE_LINK_SECRET:'synthetic-receiver'});
 E.obj.store.setPaused(true);
 const enqueue=async u=>{assert.equal((await worker.fetch(tgReq(u),E.env,E.ctx)).status,200);await E.settle();};
 await enqueue(contact(1));assert.equal(E.obj.store.rows('SELECT target FROM q WHERE k=?','tg:1')[0].target,'bot');
 await enqueue(upd(2,8,'/start pa_Synthetic123'));
 await enqueue(contact(3,8,9));assert.equal(E.obj.store.rows('SELECT target FROM q WHERE k=?','tg:3')[0].target,'bot');
 const own=contact(4);await enqueue(own);assert.equal(E.obj.store.rows('SELECT target FROM q WHERE k=?','tg:4')[0].target,'bridge');
 await enqueue(own);assert.equal(E.obj.store.rows('SELECT count(*) n FROM q WHERE k=?','tg:4')[0].n,1);
 E.obj.store.delivered({k:'tg:4'},Date.now());await enqueue(contact(5));assert.equal(E.obj.store.rows('SELECT target FROM q WHERE k=?','tg:5')[0].target,'bot');
 await enqueue(upd(6,8,'/start pa_Synthetic123'));E.env.BRIDGE_PAYPAL_ENABLED='0';await enqueue(contact(7));assert.equal(E.obj.store.rows('SELECT target FROM q WHERE k=?','tg:7')[0].target,'bot');
 E.env.BRIDGE_PAYPAL_ENABLED='1';await enqueue(contact(8));assert.equal(E.obj.store.rows('SELECT target FROM q WHERE k=?','tg:8')[0].target,'bot');
});
test('actual worker and durable queue forward unchanged commands/contact once to a synthetic Bridge receiver',async()=>{
 const E=makeEnv({BRIDGE_PAYPAL_ENABLED:'1',BRIDGE_LINK_ENDPOINT:endpoint,BRIDGE_LINK_SECRET:'synthetic-receiver'}),seen=[];
 const previous=globalThis.fetch;globalThis.fetch=async(url,request)=>{
  assert.equal(url,endpoint);assert.equal(new Headers(request.headers).get('X-Telegram-Bot-Api-Secret-Token'),'synthetic-receiver');
  seen.push(JSON.parse(request.body));return Response.json({accepted:true});
 };
 try{
  const events=[upd(10,8,'/start pa_Synthetic123'),contact(11),upd(12,8,'/ok_abc123'),upd(13,8,'/no_abc123')];
  for(const u of events){assert.equal((await worker.fetch(tgReq(u),E.env,E.ctx)).status,200);await E.settle();}
  for(const u of events){await worker.fetch(tgReq(u),E.env,E.ctx);await E.settle();}
  assert.deepEqual(seen,events);assert.equal(E.obj.store.health(Date.now()).pending,0);
  assert.equal(E.obj.store.paypalContactActive('tg:8',14,Date.now()),false);
 }finally{globalThis.fetch=previous;}
});
