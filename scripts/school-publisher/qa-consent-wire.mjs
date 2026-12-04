// Local QA formatter/consumer only; no bot menu, Hub writer or production endpoint.
import { createHmac,randomUUID } from 'node:crypto';
import { qaOrigin } from './qa-publisher-wire.mjs';
const route='/v2/school/bot/public-occurrence-registration';
const uuid=value=>typeof value==='string' && value!=='00000000-0000-0000-0000-000000000000' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const token=value=>typeof value==='string' && /^[A-Za-z0-9_-]{1,512}$/.test(value);
function context(value){
 if(!value || value.privateChat!==true || value.verifiedTelegram!==true || !uuid(value.occurrenceId) ||
   typeof value.chatId!=='string' || !/^[1-9][0-9]{0,18}$/.test(value.chatId) || BigInt(value.chatId)>9223372036854775807n)throw Error('verified_private_qa_context_required');
 return Object.freeze({occurrenceId:value.occurrenceId,chatId:value.chatId,privateChat:true,verifiedTelegram:true});
}
function registration(value){
 if(!value || !Number.isInteger(value.version) || value.version<0 || value.version>2147483646 ||
   !['Unregistered','Confirmed','Withdrawn'].includes(value.status) || ![null,'Telegram','InApp'].includes(value.channel ?? null) ||
   (value.registrationId!=null && !uuid(value.registrationId)))throw Error('invalid_registration_readback');
 if(value.status==='Confirmed' && !uuid(value.registrationId))throw Error('invalid_registration_readback');
 return Object.freeze({registrationId:value.registrationId??null,version:value.version,status:value.status,channel:value.channel??null,consentGrantedAtUtc:value.consentGrantedAtUtc??null,withdrawnAtUtc:value.withdrawnAtUtc??null});
}
export function consentSignature(key,purpose,timestamp,payload){
 if(!['school-bot-public-occurrence-registration-read.v1:','school-bot-public-occurrence-registration-write.v1:'].includes(purpose) ||
   !/^[0-9]+$/.test(String(timestamp)))throw Error('invalid_consent_signature_input');
 return 'v1='+createHmac('sha256',key).update(purpose+timestamp+':').update(payload,'utf8').digest('hex');
}
export class QaConsentClient {
 constructor({baseUrl,botKey,transport,now=()=>Math.floor(Date.now()/1000),requestId=randomUUID}){
  this.origin=qaOrigin(baseUrl);if(typeof botKey!=='string'||!botKey||typeof transport!=='function')throw Error('qa_bot_key_and_transport_required');
  this.key=botKey;this.transport=transport;this.now=now;this.requestId=requestId;this.used=new Set();
 }
 nextId(){const id=this.requestId();if(!uuid(id)||this.used.has(id))throw Error('qa_consent_request_id_invalid_or_reused');this.used.add(id);return id;}
 headers(purpose,payload){const ts=String(this.now());return {'Tajrobeh-Timestamp':ts,'Tajrobeh-Signature':consentSignature(this.key,purpose,ts,payload)};}
 async read(input){
  const ctx=context(input);const query='occurrenceId='+ctx.occurrenceId+'&chatId='+ctx.chatId+'&requestId='+this.nextId();
  if(Buffer.byteLength(query)>256)throw Error('qa_consent_query_too_large');
  const response=await this.transport({url:this.origin+route+'?'+query,method:'GET',redirect:'error',headers:this.headers('school-bot-public-occurrence-registration-read.v1:',query)});
  if(response.status!==200)return {state:'unavailable',status:response.status};
  const value=await response.json();const current=registration(value);if(!token(value.reviewToken))throw Error('missing_or_invalid_review_token');
  return Object.freeze({state:'review',context:ctx,current,reviewToken:value.reviewToken,receivedAt:this.now()});
 }
 intent(review,{actionId,status,explicitChoice}){
  if(review?.state!=='review' || !uuid(actionId) || !['Confirmed','Withdrawn'].includes(status) || !token(review.reviewToken))throw Error('invalid_consent_intent');
  context(review.context);registration(review.current);
  if(review.current.channel==='InApp')throw Error('inapp_consent_requires_browser');
  if(explicitChoice!==(status==='Confirmed'?'Telegram':'WithdrawTelegram'))throw Error('explicit_channel_choice_required');
  if(status==='Withdrawn' && (!review.current.registrationId || review.current.channel!=='Telegram'))throw Error('no_telegram_consent_to_withdraw');
  return Object.freeze({context:review.context,actionId,expectedVersion:review.current.version,status,reviewToken:review.reviewToken,reviewedAt:review.receivedAt,explicitChoice,expectedRegistrationId:review.current.registrationId});
 }
 async submit(intent){
  const ctx=context(intent.context);
  if(intent.explicitChoice!==(intent.status==='Confirmed'?'Telegram':'WithdrawTelegram'))throw Error('explicit_channel_choice_required');
  if(!uuid(intent.actionId)||!Number.isInteger(intent.expectedVersion)||intent.expectedVersion<0||intent.expectedVersion>2147483646 ||
    !['Confirmed','Withdrawn'].includes(intent.status)||!token(intent.reviewToken))throw Error('invalid_consent_intent');
  if(!Number.isFinite(intent.reviewedAt)||this.now()<intent.reviewedAt||this.now()-intent.reviewedAt>=300)return {state:'requires_review',actionId:intent.actionId};
  const body=JSON.stringify({occurrenceId:ctx.occurrenceId,chatId:ctx.chatId,requestId:this.nextId(),actionId:intent.actionId,
   expectedVersion:intent.expectedVersion,status:intent.status,reviewToken:intent.reviewToken});
  if(Buffer.byteLength(body)>1024 || /[^\x20-\x7e]|\\/.test(body))throw Error('consent_body_not_canonical_ascii');
  let response;try { response=await this.transport({url:this.origin+route,method:'PUT',redirect:'error',headers:{
   ...this.headers('school-bot-public-occurrence-registration-write.v1:',body),'Content-Type':'application/json'},body});
  }catch{return {state:'unknown',actionId:intent.actionId};}
  if([409,422].includes(response.status))return {state:'requires_review',actionId:intent.actionId,status:response.status};
  if(response.status!==200)return {state:response.status>=500?'unknown':'rejected',actionId:intent.actionId,status:response.status};
  let current;try {current=registration(await response.json());}catch{return {state:'unknown',actionId:intent.actionId};}
  if((intent.expectedRegistrationId!=null && current.registrationId!==intent.expectedRegistrationId) || current.status!==intent.status || current.version<intent.expectedVersion || !current.registrationId ||
   (intent.status==='Confirmed' && current.channel!=='Telegram') || (intent.status==='Withdrawn' && current.channel==='InApp'))return {state:'unknown',actionId:intent.actionId};
  return {state:'acknowledged',actionId:intent.actionId,current};
 }
}
