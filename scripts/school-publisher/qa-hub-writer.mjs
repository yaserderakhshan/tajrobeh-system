// Executes the actual Apps Script Hub writer against the local Sheets emulator.
// This adapter has no live Google/Telegram access. Context comes from the isolated Bridge harness.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { makeGlobals } from '../../.github/scripts/gas-local.mjs';
export function openQaHub(snapshot){
 const env=makeGlobals(),ctx=vm.createContext(env.g);
 vm.runInContext(readFileSync(new URL('../../bot/schoolreg.gs',import.meta.url),'utf8'),ctx);
 const sheet=env.g.SpreadsheetApp.openById('SYNTHETIC_SCHOOL_HUB').insertSheet('QA registration');
 if(snapshot?.length)sheet.getRange(1,1,snapshot.length,1).setValues(snapshot);
 const call=(name,...args)=>JSON.parse(JSON.stringify(ctx[name](sheet,...args)));
 return {register:(context,id)=>call('srHub_',context,id,true).value,
  get:(context,id)=>call('srHub_',context,id,false).value,
  prepare:(context,id,intent)=>call('srHubPrepare_',context,id,intent),
  result:(context,id,result)=>call('srHubResult_',context,id,result),
  claim:(context,id,actionId)=>call('srHubClaim_',context,id,actionId),
  observe:(context,id,review)=>call('srHubObserve_',context,id,review),
  snapshot:()=>sheet.getLastRow()?sheet.getRange(1,1,sheet.getLastRow(),1).getValues():[]};
}
export async function writeHubConsent({hub,client,context,localId,review,actionId,status,explicitChoice}){
 const intent=client.intent(review,{actionId,status,explicitChoice});
 const record=hub.prepare(context,localId,intent); // durable before HTTP
 if(record.action.state!=='prepared')return record; // unknown/ack never automatically resent
 if(!hub.claim(context,localId,actionId))return hub.get(context,localId); // atomic pre-network claim
 const result=await client.submit(intent);
 return hub.result(context,localId,result);
}
