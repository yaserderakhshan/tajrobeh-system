import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
function renderer() {
  const html=readFileSync(new URL('../../pages/505409-events.html',import.meta.url),'utf8');
  const start=html.indexOf('function kindG('),end=html.indexOf("try{fetch('/wp-json/tj/v1/events-live'",start);
  assert.ok(start>0 && end>start);
  const ctx=vm.createContext({AMP:'&',EV:[],byId:{},toJ:()=>({}),TODAY:'2026-12-02',AND:(...x)=>x.every(Boolean),
    week(){},render(){},openEv(){},location:{hash:''},dr:null});
  vm.runInContext(html.slice(start,end),ctx);return ctx;
}
const event=(revision,status='confirmed',time='16:00')=>({code:'school-qa-reschedule-20261202',dateIso:'2026-12-05',time,
  title:'QA fixture',revision,status,register:true,botLink:'https://t.me/fixture_bot',place:'test location'});
test('same occurrence refreshes in place; duplicate and out-of-order revisions cannot undo cancellation',()=>{
  const ctx=renderer();
  for(const item of [event(1),event(1),event(2,'confirmed','17:00'),event(2,'confirmed','17:00'),event(3,'cancelled','17:00'),event(1),event(2)])ctx.addLive([item]);
  assert.equal(ctx.EV.length,1);const row=ctx.byId[event(1).code];
  assert.equal(row._liveRevision,3);assert.equal(row.t,'17:00');assert.equal(row.cancelled,true);
  assert.equal(row.ln,'');assert.equal(row.pl,'');
});
test('same canonical ID can refresh a static row; title similarity cannot assign a different ID',()=>{
  const ctx=renderer();const original={i:event(1).code,d:'2026-12-05',ttl:'QA fixture',p:[]};
  ctx.EV.push(original);ctx.byId[original.i]=original;ctx.addLive([event(2,'confirmed','17:00')]);
  assert.equal(ctx.EV.length,1);assert.equal(ctx.byId[original.i].t,'17:00');
  ctx.addLive([{...event(3,'cancelled'),code:'different-canonical-id'}]);assert.equal(ctx.EV.length,2);
});

test('the opted-in public journal CTA carries the exact key and revision, and disappears on cancellation',()=>{
  const ctx=renderer();
  const gs=readFileSync(new URL('../../../bot/telegram.gs',import.meta.url),'utf8');
  const start=gs.indexOf('function tgApiEvents_(p)');
  const code=event(1).code;
  const source={code,title:'Synthetic journal club','تاریخ':new Date('2026-12-05T16:30:00+03:30'),
    'نوع':'ژورنال کلاب','ساعت':'16:30','ثبت‌نام ژورنال کلاب در بریج':'بله','نسخهٔ انتشار ژورنال کلاب':'1'};
  const gas=vm.createContext({tgEvAll_:()=>[source],Date,TG_TZ:'Asia/Tehran',tgJDateFull_:()=>'',
    Utilities:{formatDate:()=>event(1).dateIso},TG_EV_STAGE:{ann:'ann'},tgEvSlug_:()=>code,tgBotName_:()=>'fixture_bot'});
  vm.runInContext(gs.slice(start,gs.indexOf('function tgEvText_',start)),gas);
  const [published]=gas.tgApiEvents_({}).events;
  assert.equal(published.register,false);
  ctx.addLive([published]);
  const key=published.code;
  const url=new URL(ctx.journalRegistrationUrl(ctx.byId[key]));
  assert.equal(url.origin,'https://bridge.tajrobeh.life');
  assert.equal(url.pathname,'/school/calendar');
  assert.equal(url.searchParams.get('journalSource'),key);
  assert.equal(url.searchParams.get('journalRevision'),'1');
  source['وضعیت']='لغو';source['نسخهٔ انتشار ژورنال کلاب']='2';
  ctx.addLive(gas.tgApiEvents_({}).events);
  ctx.addLive([published]);
  assert.equal(ctx.journalRegistrationUrl(ctx.byId[key]),'');
  ctx.addLive([{...published,code:'unapproved',journalBridge:false}]);
  assert.equal(ctx.journalRegistrationUrl(ctx.byId.unapproved),'');
  ctx.addLive([{...published,code:'member-journal',access:'دانشجو'}]);
  assert.equal(ctx.journalRegistrationUrl(ctx.byId['member-journal']),'');
});
