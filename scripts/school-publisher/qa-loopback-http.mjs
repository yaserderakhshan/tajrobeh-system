// Synchronous GAS test seam launches this child. Never contacts the production URL from GAS.
import {qaOrigin} from './qa-publisher-wire.mjs';
let input='';for await(const chunk of process.stdin)input+=chunk;
const {baseUrl,request}=JSON.parse(input),origin=qaOrigin(baseUrl),source=new URL(request.url);
if(source.origin!=='https://bridge.tajrobeh.life'||source.pathname!=='/api/v2/school/bot/public-occurrence-registration')throw Error('unexpected_gas_qa_route');
const url=origin+source.pathname.slice(4)+source.search;
const response=await fetch(url,{method:request.method,headers:request.headers,body:request.body,redirect:'error',signal:AbortSignal.timeout(12000)});
const text=await response.text();if(text.length>16384)throw Error('qa_response_too_large');
let body;try{body=JSON.parse(text);}catch{body=null;}
console.log(JSON.stringify({code:response.status,body}));
