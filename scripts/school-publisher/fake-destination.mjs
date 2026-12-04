// A durable local receiver for QA. Never calls a network or user channel.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export class FakeQaDestination {
  constructor(path) {
    this.db=new DatabaseSync(path);this.loseNextResponse=false;
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS received(event_id TEXT PRIMARY KEY,digest TEXT,payload TEXT,receipt TEXT);
      CREATE TABLE IF NOT EXISTS notices(event_id TEXT PRIMARY KEY,kind TEXT);
      CREATE TABLE IF NOT EXISTS transport_calls(id INTEGER PRIMARY KEY,kind TEXT);`);
  }
  close(){this.db.close();}
  async send({eventId,payloadDigest,payload}) {
    this.db.prepare("INSERT INTO transport_calls(kind) VALUES('send')").run();
    if(hash(payload)!==payloadDigest)throw Error('fake_payload_digest_mismatch');
    const existing=this.db.prepare('SELECT digest,receipt FROM received WHERE event_id=?').get(eventId);
    if(existing){if(existing.digest!==payloadDigest)throw Error('fake_event_conflict');return JSON.parse(existing.receipt);}
    const previous=this.db.prepare('SELECT payload FROM received ORDER BY rowid DESC LIMIT 1').get();
    if(previous && JSON.parse(previous.payload).revision>=payload.revision)throw Error('fake_stale_revision');
    const receipt={status:'accepted',eventId,payloadDigest,receiptId:'qa-receipt-'+eventId};
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('INSERT INTO received VALUES(?,?,?,?)').run(eventId,payloadDigest,JSON.stringify(payload),JSON.stringify(receipt));
      if(previous)this.db.prepare('INSERT INTO notices VALUES(?,?)').run(eventId,payload.status==='Cancelled'?'cancelled':'changed');
      this.db.exec('COMMIT');
    } catch(e){this.db.exec('ROLLBACK');throw e;}
    if(this.loseNextResponse){this.loseNextResponse=false;throw Error('synthetic_response_lost_after_commit');}
    return receipt;
  }
  async readReceipt({eventId,payloadDigest}) {
    this.db.prepare("INSERT INTO transport_calls(kind) VALUES('lookup')").run();
    const row=this.db.prepare('SELECT digest,receipt FROM received WHERE event_id=?').get(eventId);
    return row && row.digest===payloadDigest ? JSON.parse(row.receipt):null;
  }
  stats(){return {sendCalls:this.db.prepare("SELECT COUNT(*) AS n FROM transport_calls WHERE kind='send'").get().n,
    lookupCalls:this.db.prepare("SELECT COUNT(*) AS n FROM transport_calls WHERE kind='lookup'").get().n,
    events:this.db.prepare('SELECT COUNT(*) AS n FROM received').get().n,
    notices:this.db.prepare('SELECT kind,COUNT(*) AS n FROM notices GROUP BY kind').all().map(row=>({...row}))};}
}
