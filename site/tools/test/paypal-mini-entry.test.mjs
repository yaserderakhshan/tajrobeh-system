import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {loadBot} from '../../../.github/scripts/gas-local.mjs';
const html=readFileSync(new URL('../../pages/503886-app.html',import.meta.url),'utf8');
const source=html.split('/* tj:paypal-entry:start */')[1].split('/* tj:paypal-entry:end */')[0];
const browser=vm.createContext({URL,Array});vm.runInContext(source,browser);
const root='https://bridge.tajrobeh.life/auth/telegram/mini-app?returnTo=';
const receipt='6b000000-0000-4000-8000-000000000001'; // pii:ok synthetic QA receipt
function gas(){const b=loadBot(fileURLToPath(new URL('../../../bot',import.meta.url)));assert.deepEqual(b.loadErrors,[]);const c=b.ctx;c.TG_DRY=true;c.TG_MEM={};c.TG_OUTBOX=[];
 const settings={BRIDGE_PAYPAL_MINI_APP:'1',BRIDGE_PAYPAL_MINI_APP_CHATS:['901']};const cfg=c.cfg_;c.cfg_=(k,f)=>Object.hasOwn(settings,k)?settings[k]:cfg(k,f);return {c,settings};}
test('chat entry is private and allowlisted, produces only a WebApp sign-in destination and no payment effect',()=>{
 const {c,settings}=gas(),m={chat:{id:901,type:'private'},from:{id:901}};
 assert.equal(c.ppEntryChat_(901,m,'/paypal'),true);assert.equal(c.TG_OUTBOX.length,1);
 assert.equal(c.TG_OUTBOX[0].markup.inline_keyboard[0][0].web_app.url,root+encodeURIComponent('/wallet/paypal'));
 assert.equal(c.ppEntryChat_(902,{chat:{id:902,type:'private'},from:{id:902}},'/paypal'),false);
 assert.equal(c.ppEntryChat_(901,{...m,from:{id:902}},'/paypal'),false);
 assert.equal(c.ppEntryChat_(901,{...m,chat:{id:901,type:'group'}},'/paypal'),false);
 assert.equal(c.ppEntryChat_(901,m,'/ok_example'),false);
 settings.BRIDGE_PAYPAL_MINI_APP='0';assert.equal(c.ppEntryChat_(901,m,'/paypal'),false);
 assert.equal(c.TG_OUTBOX.length,1);
});
test('API requires its existing authenticated user boundary and validates receipt target, never a payer or amount',()=>{
 const {c,settings}=gas();c.tgApiWho_=()=>null;assert.equal(c.ppEntryApi_({}).error,'auth');
 c.tgApiWho_=()=>({chat:'901'});
 assert.equal(c.ppEntryApi_({receiptId:receipt}).paypalMiniAppUrl,root+encodeURIComponent('/wallet/paypal?receiptId='+receipt));
 for(const id of ['../other',receipt+'&amount=100',receipt.toUpperCase(),'00000000-0000-0000-0000-000000000000'])assert.equal(c.ppEntryApi_({receiptId:id}).error,'bad');
 c.tgApiRoles_=()=>({roles:['مراجع']});assert.ok(c.tgApiCap_({}).caps.some(x=>x.api==='paypal.open'));
 settings.BRIDGE_PAYPAL_MINI_APP='0';assert.equal(c.tgApiCap_({}).caps.some(x=>x.api==='paypal.open'),false);
 c.tgApiWho_=()=>({chat:'902'});assert.equal(c.ppEntryApi_({}).error,'unavailable');
});
test('actual Mini App navigation passes the live credential only in a fragment, replaces history and keeps exact return target',()=>{
 for(const target of ['/wallet/paypal','/wallet/paypal?receiptId='+receipt]){
  const calls=[];browser.paypalMiniEntry({ok:true,paypalMiniAppUrl:root+encodeURIComponent(target)},'synthetic-init-data',url=>calls.push(url),false);
  assert.equal(calls.length,1);const url=new URL(calls[0]);assert.equal(url.searchParams.get('returnTo'),target);
  assert.equal(url.searchParams.has('tgWebAppData'),false);assert.equal(new URLSearchParams(url.hash.slice(1)).get('tgWebAppData'),'synthetic-init-data');
 }
});
test('open redirects, foreign origin, query credentials, malformed receipts, absent initData and pilot-to-production are blocked before navigation',()=>{
 const urls=[
  'https://other.example.test/auth/telegram/mini-app?returnTo=%2Fwallet%2Fpaypal',
  'https://bridge.tajrobeh.life.evil.example.test/auth/telegram/mini-app?returnTo=%2Fwallet%2Fpaypal',
  'https://user@bridge.tajrobeh.life/auth/telegram/mini-app?returnTo=%2Fwallet%2Fpaypal', // pii:ok URL userinfo rejection fixture, not an email address
  root+encodeURIComponent('https://other.example.test/'),root+encodeURIComponent('/wallet/paypal?receiptId='+receipt+'&amount=100'),
  root+encodeURIComponent('/wallet/paypal')+'&userId=synthetic',root+encodeURIComponent('/wallet/paypal')+'#existing',
  root+encodeURIComponent('/wallet/paypal?receiptId=00000000-0000-0000-0000-000000000000')
 ];
 for(const url of urls)assert.throws(()=>browser.paypalMiniEntry({ok:true,paypalMiniAppUrl:url},'synthetic',()=>assert.fail('navigation forbidden'),false));
 for(const [data,pilot] of [['',false],['synthetic',true]])assert.throws(()=>browser.paypalMiniEntry({ok:true,paypalMiniAppUrl:root+'%2Fwallet%2Fpaypal'},data,()=>assert.fail('navigation forbidden'),pilot));
});
test('actual Mini App response dispatcher navigates inside the WebApp without requiring a pilot global or leaking credentials to query',async()=>{
 const runSource=html.slice(html.indexOf('  function run(api, extra, first)'),html.indexOf('  function legacy(host, api, r)'));
 for(const pilot of [false,true]){
  const navigation=[],errors=[],host={appendChild(node){node.parentNode=this;},removeChild(node){node.parentNode=null;}};
  const ctx=vm.createContext({URL,Array,RUNSEQ:0,SEC:{host,key:'pay'},TG:{initData:'synthetic-live-credential'},
   document:{createElement:()=>({})},scrollEnd(){},setTimeout:()=>0,clearTimeout(){},
   call:async()=>({ok:true,paypalMiniAppUrl:root+encodeURIComponent('/wallet/paypal')}),
   location:{replace:url=>navigation.push(url)},flash:(_host,error)=>errors.push(error)});
  if(pilot)ctx.PILOT_MINI_APP=true;
  vm.runInContext(source+runSource,ctx);ctx.run('paypal.open',{},false);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(navigation.length,pilot?0:1);assert.equal(errors.length,pilot?1:0);
  if(!pilot){const url=new URL(navigation[0]);assert.equal(url.searchParams.get('returnTo'),'/wallet/paypal');assert.equal(url.searchParams.has('tgWebAppData'),false);}
 }
});

test('payment home offers the wallet without looking up an empty tether invoice and preserves invoice links', () => {
  const {c}=gas();
  const call = (code) => JSON.parse(c.tgApiRoute_({api:'pay.open',code}).getContent());
  assert.equal(call('').ok,false);
  c.tgApiGuard_=()=>null;
  const invoices=[];
  c.tgApiT_=(_p,_role,text)=>{invoices.push(text);return {ok:true,out:['synthetic invoice']};};
  assert.deepEqual(call(' '),{ok:true,walletMiniAppUrl:root+'%2Fwallet'});
  assert.deepEqual(invoices,[]);
  assert.deepEqual(call(' P17 '),{ok:true,out:['synthetic invoice']});
  assert.deepEqual(invoices,['/start pay_P17']);
});

test('the WebView payment form opens the authenticated wallet only on click and submits only an explicit invoice',()=>{
  const createElement = tag => ({tag,children:[],appendChild(child){this.children.push(child);}});
  const ctx=vm.createContext({document:{createElement}});vm.runInContext(source,ctx);
  const destination=root+'%2Fwallet';
  const host=createElement('div'),navigation=[],codes=[];
  ctx.paymentHome(host,{walletMiniAppUrl:destination},'synthetic session',false,url=>navigation.push(url),code=>codes.push(code));
  assert.deepEqual(navigation,[]);
  const [wallet,form]=host.children;
  assert.equal(wallet.textContent,'بازکردن کیف پول');wallet.onclick();
  const url = new URL(navigation[0]);
  assert.equal(url.searchParams.get('returnTo'),'/wallet');assert.equal(url.searchParams.has('tgWebAppData'),false);
  assert.equal(new URLSearchParams(url.hash.slice(1)).get('tgWebAppData'),'synthetic session');
  const input=form.children[0].children[0];input.value='  ';form.onsubmit({preventDefault(){}});
  assert.deepEqual(codes,[]);input.value=' P17 ';form.onsubmit({preventDefault(){}});assert.deepEqual(codes,['P17']);
  for(const [target,session,pilot] of [[destination,'',false],[destination,'synthetic',true],[destination+'&userId=1','synthetic',false],['https://other.example.test','synthetic',false]]) {
    const closed=createElement('div');ctx.paymentHome(closed,{walletMiniAppUrl:target},session,pilot,()=>assert.fail('forbidden destination'),()=>{});
    assert.deepEqual(closed.children.map(x=>x.tag),['form']);
  }
});
