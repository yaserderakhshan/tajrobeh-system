// QA-only adapter for the tested publisher wire. No production transport defaults.
import { createHash,createHmac,randomUUID } from 'node:crypto';
const route='/v2/school/publisher/qa-public-occurrence-versions';
const uuid=value=>typeof value==='string' && value!=='00000000-0000-0000-0000-000000000000' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const utc=value=>typeof value==='string' && /(?:Z|\+00:00)$/.test(value) && Number.isFinite(Date.parse(value));
const sha=body=>createHash('sha256').update(body).digest('hex');
export function publisherSignature(key,purpose,timestamp,nonce,payload) {
  if(!['school-qa-publisher-ingest.v1:','school-qa-publisher-receipt.v1:'].includes(purpose) ||
    !/^[0-9]+$/.test(String(timestamp)) || !uuid(nonce))throw Error('invalid_publisher_signature_input');
  return 'v1='+createHmac('sha256',key).update(purpose+timestamp+':'+nonce+':').update(payload,'utf8').digest('hex');
}
export function qaOrigin(value) {
  const url=new URL(value);
  if(url.protocol!=='http:' || !['127.0.0.1','localhost','[::1]'].includes(url.hostname) ||
    url.username || url.password || url.search || url.hash || url.pathname!=='/')throw Error('qa_loopback_origin_required');
  return url.origin;
}
export function sourcePacket({eventId,payloadDigest,payload}) {
  const keys=['schemaVersion','actionId','sourceOccurrenceId','revision','status','startsAtUtc','endsAtUtc','timeZoneId','committedAt'];
  if(typeof eventId!=='string' || !/^[a-f0-9]{32}$/.test(eventId) || !payload ||
    Object.keys(payload).sort().join()!==keys.toSorted().join() || payload.schemaVersion!==1 || !uuid(payload.actionId) ||
    typeof payload.sourceOccurrenceId!=='string' || !payload.sourceOccurrenceId || payload.sourceOccurrenceId.length>250 ||
    !Number.isSafeInteger(payload.revision) || payload.revision<1 || !['Scheduled','Cancelled'].includes(payload.status) ||
    ![payload.startsAtUtc,payload.endsAtUtc,payload.committedAt].every(utc) || Date.parse(payload.endsAtUtc)<=Date.parse(payload.startsAtUtc) ||
    typeof payload.timeZoneId!=='string' || !payload.timeZoneId || payload.timeZoneId.length>100)throw Error('invalid_publisher_packet');
  const body=JSON.stringify(payload);
  if(Buffer.byteLength(body,'utf8')>2048 || sha(body)!==payloadDigest)throw Error('publisher_packet_digest_or_size');
  return {eventId,payloadDigest,payload,body};
}
export class QaPublisherDestination {
  constructor({baseUrl,key,transport,now=()=>Math.floor(Date.now()/1000),nonce=randomUUID}) {
    this.origin=qaOrigin(baseUrl);
    if(typeof key!=='string' || !key || typeof transport!=='function')throw Error('qa_key_and_injected_transport_required');
    this.key=key;this.transport=transport;this.now=now;this.nonce=nonce;this.used=new Set();
  }
  headers(purpose,payload) {
    const timestamp=String(this.now()),nonce=this.nonce();
    if(this.used.has(nonce))throw Error('qa_nonce_reused');
    const signature=publisherSignature(this.key,purpose,timestamp,nonce,payload);this.used.add(nonce);
    return {'Tajrobeh-Publisher-Timestamp':timestamp,'Tajrobeh-Publisher-Nonce':nonce,'Tajrobeh-Publisher-Signature':signature};
  }
  validateReceipt(packet,value) {
    if(!value || value.actionId!==packet.payload.actionId || value.sourceOccurrenceId!==packet.payload.sourceOccurrenceId ||
      value.revision!==packet.payload.revision || value.payloadDigest!==packet.payloadDigest ||
      typeof value.requiresNotice!=='boolean' || !utc(value.acceptedAtUtc))throw Error('publisher_receipt_mismatch');
    return {status:'accepted',eventId:packet.eventId,payloadDigest:packet.payloadDigest,receiptId:value.actionId,bridgeReceipt:value};
  }
  async send(value) {
    const packet=sourcePacket(value);
    const response=await this.transport({url:this.origin+route,method:'POST',redirect:'error',headers:{
      ...this.headers('school-qa-publisher-ingest.v1:',packet.body),'Content-Type':'application/json'},body:packet.body});
    if(response.status!==200)throw Error('publisher_submit_not_acknowledged');
    return this.validateReceipt(packet,await response.json());
  }
  async readReceipt(value) {
    // Payload is supplied by the durable journal, not a transient adapter map.
    const packet=sourcePacket(value),action=packet.payload.actionId;
    const response=await this.transport({url:this.origin+route+'/'+action+'/receipt',method:'GET',redirect:'error',
      headers:this.headers('school-qa-publisher-receipt.v1:',action)});
    if(response.status===404)return null;
    if(response.status!==200)throw Error('publisher_lookup_not_acknowledged');
    return this.validateReceipt(packet,await response.json());
  }
}
