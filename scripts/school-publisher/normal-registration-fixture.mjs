// Actual normal GAS route and callback; only local Google service emulators are available.
import {loadBot} from '../../.github/scripts/gas-local.mjs';
import {fileURLToPath} from 'node:url';
export const occurrence='6a000000-0000-4000-8000-000000000001'; // pii:ok synthetic QA occurrence
export function normalRegistrationFixture({snapshot,http,enabled=true,chatId='901',occurrenceId=occurrence,botKey='qa-only-normal-registration-key'}={}){
 const bot=loadBot(fileURLToPath(new URL('../../bot',import.meta.url)));
 if(bot.loadErrors.length)throw Error(bot.loadErrors.join('\n'));
 const c=bot.ctx;c.TG_DRY=true;c.TG_MEM={};c.TG_OUTBOX=[];
 const sh=c.SpreadsheetApp.openById('SYNTHETIC_NORMAL_HUB').insertSheet('registrations');
 if(snapshot?.length)sh.getRange(1,1,snapshot.length,11).setValues(snapshot);
 else sh.appendRow(['تاریخ ثبت','کد رویداد','عنوان رویداد','نام','شماره','نقش','کد منبع','کانال','chat_id','وضعیت']);
 const config={BRIDGE_SCHOOL_REGISTRATION_QA:enabled?'1':'0',BRIDGE_SCHOOL_REGISTRATION_QA_CHATS:[chatId],BRIDGE_SCHOOL_REGISTRATION_QA_OCCURRENCES:{'QA-EVENT':occurrenceId}};
 const original=c.cfg_;c.cfg_=(k,f)=>Object.hasOwn(config,k)?config[k]:original(k,f);
 c.tgEvSheet_=()=>sh;c.brHandoffSecret_=()=>botKey;
 c.TG_MEM['sre:http']=http;
 const event={id:'QA-EVENT',title:'رویداد ساختگی',cap:3,link:''};
 c.tgEvRows_=()=>[event];c.tgWhoPerson_=()=>null;
 const message={chat:{id:chatId,type:'private'},from:{id:chatId,is_bot:false}};
 const clone=v=>JSON.parse(JSON.stringify(v));
 return {ctx:c,sheet:sh,event,message,config,
  register:(m=message)=>clone(c.tgEvRegister_(event,'','','','',chatId,'بات',m)),
  pick:()=>c.tgEvPick_(chatId,event.title,message),
  callback:data=>{const parts=data.split(':');return c.tgOnEv_({message,from:message.from},parts.slice(1).join(':'));},
  state:()=>sh.getLastRow()>1?clone(JSON.parse(sh.getRange(2,11).getValue())):null,
  snapshot:()=>sh.getRange(1,1,sh.getLastRow(),11).getValues(),
  buttons:()=>clone(c.TG_OUTBOX.flatMap(m=>m.markup?.inline_keyboard?.flat()??[])),
  requests:()=>c.TG_MEM['sre:requests']??[]};
}
