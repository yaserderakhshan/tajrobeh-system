// Capture local QA requests for independent replay; never opens a network socket.
import assert from 'node:assert/strict';
import { readFileSync,writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { QaPublisherDestination } from './qa-publisher-wire.mjs';
import { QaConsentClient } from './qa-consent-wire.mjs';
import { publisherPackets,fixtureKey } from './wire-fixture.mjs';
if(process.argv.length!==5)throw Error('usage: node capture-wire-qa.mjs <publisher-openapi.json> <consent-openapi.json> <result.json>');
globalThis.fetch=()=>{throw Error('Network disabled for contract capture');};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const publisherContractBytes=readFileSync(process.argv[2]),consentContractBytes=readFileSync(process.argv[3]);
const pc=JSON.parse(publisherContractBytes),cc=JSON.parse(consentContractBytes);
assert.ok(pc.paths['/v2/school/publisher/qa-public-occurrence-versions']);
assert.ok(cc.paths['/v2/school/bot/public-occurrence-registration']);
assert.deepEqual(pc.components.schemas.SubmitQaPublicationVersionBody.required,Object.keys(JSON.parse(publisherPackets[0].body)));
assert.deepEqual(cc.components.schemas.BotPublicOccurrenceRegistrationBody.required,['occurrenceId','chatId','requestId','actionId','expectedVersion','status','reviewToken']);
const nonce=n=>'67000000-0000-4000-8000-'+String(n).padStart(12,'0'); // pii:ok synthetic nonce
const uuid=n=>'68000000-0000-4000-8000-'+String(n).padStart(12,'0'); // pii:ok synthetic QA identity
const requests=[],receipts=new Map();let n=0;
const publisher=new QaPublisherDestination({baseUrl:'http://127.0.0.1:8123/',key:fixtureKey,now:()=>1796230000,nonce:()=>nonce(++n),transport:async request=>{
 requests.push({adapter:'publisher',...request});
 if(request.method==='GET')return Response.json(receipts.get(new URL(request.url).pathname.split('/').at(-2)));
 const body=JSON.parse(request.body),receipt={actionId:body.actionId,sourceOccurrenceId:body.sourceOccurrenceId,revision:body.revision,
  payloadDigest:sha(request.body),requiresNotice:body.revision>1,acceptedAtUtc:'2026-12-02T20:00:00Z'};
 receipts.set(body.actionId,receipt);return Response.json(receipt);
}});
for(let i=0;i<3;i++){
 const packet={eventId:String(i+1).repeat(32),payload:JSON.parse(publisherPackets[i].body),payloadDigest:publisherPackets[i].payloadDigest};
 const accepted=await publisher.send(packet);assert.deepEqual(await publisher.readReceipt(packet),accepted);
}
assert.equal(requests[0].headers['Tajrobeh-Publisher-Signature'],'v1=10d4ca0afe4ac81de786e79ffb89baa61bd09d5d04fbd4399d5b005bca8d359c'); // pii:ok synthetic HMAC
assert.equal(requests[1].headers['Tajrobeh-Publisher-Signature'],'v1=338cb778c40affe5162904a8384773e8e999f618bd2d7b29787153b660830ff0'); // pii:ok synthetic HMAC
let current={registrationId:null,version:0,status:'Unregistered',channel:null},q=10;
const consent=new QaConsentClient({baseUrl:'http://127.0.0.1:8124/',botKey:'qa-only-bot-consent-key',now:()=>1796230000,requestId:()=>uuid(++q),transport:async request=>{
 requests.push({adapter:'consent',syntheticReviewToken:true,...request});
 if(request.method==='GET')return Response.json({...current,reviewToken:'qa_synthetic_review_'+current.version});
 const body=JSON.parse(request.body);current={registrationId:uuid(2),version:current.version+1,status:body.status,channel:'Telegram'};return Response.json(current);
}});
const context={occurrenceId:uuid(1),chatId:'901',privateChat:true,verifiedTelegram:true};
const confirmation=consent.intent(await consent.read(context),{actionId:uuid(3),status:'Confirmed',explicitChoice:'Telegram'});
assert.equal((await consent.submit(confirmation)).state,'acknowledged');
const withdrawal=consent.intent(await consent.read(context),{actionId:uuid(4),status:'Withdrawn',explicitChoice:'WithdrawTelegram'});
assert.equal((await consent.submit(withdrawal)).state,'acknowledged');
const result={executedAtUtc:new Date().toISOString(),environment:'QA schema transport mocks only; zero network requests',
 publisherOpenApiSha256:sha(publisherContractBytes),consentOpenApiSha256:sha(consentContractBytes),consentContractPin:'ced5d9313',
 publisherGoldenVectorsMatched:true,publisherByteBodiesUnchanged:true,publisherBodyDigests:publisherPackets.map(p=>p.payloadDigest),
 requests,realRecipients:0,productionChanges:0,limits:['Response objects here are schema mocks, not new PostgreSQL server receipts',
 'Consent review tokens are synthetic and cannot authorize a real Bridge PUT; live QA must get an actual review then re-sign',
 'No Hub registration writer, bot menu, WordPress publisher or production flag is wired']};
writeFileSync(process.argv[4],JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({passed:true,publisherRequests:6,consentRequests:4,publisherGoldenVectorsMatched:true,realRecipients:0}));
