// Local QA prototype only. Not a WordPress/MySQL implementation or a wire client.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const uuid = value => typeof value === 'string' && value !== '00000000-0000-0000-0000-000000000000' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const fields = ['actionId','sourceOccurrenceId','expectedRevision','status','startsAtUtc','endsAtUtc','timeZoneId'];
function normalized(value) {
  if (!value || Object.keys(value).sort().join() !== fields.toSorted().join() || !uuid(value.actionId) ||
      typeof value.sourceOccurrenceId !== 'string' || !/^[A-Za-z0-9._:/-]{1,250}$/.test(value.sourceOccurrenceId) ||
      !Number.isInteger(value.expectedRevision) || value.expectedRevision < 0 || value.expectedRevision > 2147483645 ||
      !['Scheduled','Cancelled'].includes(value.status) || typeof value.timeZoneId !== 'string') throw Error('invalid_source_intent');
  for (const key of ['startsAtUtc','endsAtUtc']) if (typeof value[key] !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value[key]) || !Number.isFinite(Date.parse(value[key])) || new Date(value[key].slice(0,10)+'T00:00:00Z').toISOString().slice(0,10)!==value[key].slice(0,10)) throw Error('invalid_source_time');
  if (Date.parse(value.endsAtUtc) <= Date.parse(value.startsAtUtc)) throw Error('invalid_source_range');
  try { new Intl.DateTimeFormat('en',{timeZone:value.timeZoneId}); } catch { throw Error('invalid_source_zone'); }
  return Object.fromEntries(fields.map(key => [key, ['startsAtUtc','endsAtUtc'].includes(key) ? new Date(value[key]).toISOString() : value[key]]));
}
export class QaSourceJournal {
  constructor(path, { allowedSourceId, now = () => new Date().toISOString(), fault = () => {} } = {}) {
    if (typeof allowedSourceId !== 'string' || !allowedSourceId) throw Error('qa_scope_required');
    this.db = new DatabaseSync(path); this.now = now; this.fault = fault; this.allowedSourceId = allowedSourceId;
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS qa_scope(id INTEGER PRIMARY KEY CHECK(id=1), source_id TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS source_snapshot(source_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS source_actions(action_id TEXT PRIMARY KEY, digest TEXT NOT NULL, receipt TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS source_outbox(event_id TEXT PRIMARY KEY, action_id TEXT UNIQUE NOT NULL,
        source_id TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL, digest TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('pending','sending','unknown','delivered')), attempts INTEGER NOT NULL DEFAULT 0,
        receipt TEXT, UNIQUE(source_id,revision));`);
    this.db.prepare('INSERT OR IGNORE INTO qa_scope(id,source_id) VALUES(1,?)').run(allowedSourceId);
    if (this.db.prepare('SELECT source_id FROM qa_scope WHERE id=1').get().source_id !== allowedSourceId) {
      this.db.close(); throw Error('qa_scope_changed');
    }
  }
  close() { this.db.close(); }
  transaction(work) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = work(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  snapshot() {
    const row = this.db.prepare('SELECT payload FROM source_snapshot WHERE source_id=?').get(this.allowedSourceId);
    return row ? JSON.parse(row.payload) : null;
  }
  commit(intent) {
    const value = normalized(intent);
    if (value.sourceOccurrenceId !== this.allowedSourceId) throw Error('qa_source_not_allowed');
    const result = this.transaction(() => {
      const existing = this.db.prepare('SELECT digest,receipt FROM source_actions WHERE action_id=?').get(value.actionId);
      if (existing) { if (existing.digest !== digest(value)) throw Error('action_conflict'); return JSON.parse(existing.receipt); }
      const current = this.snapshot();
      if ((current?.revision || 0) !== value.expectedRevision) throw Error('source_version_conflict');
      if (current && ['status','startsAtUtc','endsAtUtc','timeZoneId'].every(key=>current[key]===value[key])) throw Error('source_unchanged');
      const payload = { schemaVersion:1, actionId:value.actionId, sourceOccurrenceId:value.sourceOccurrenceId,
        revision:value.expectedRevision+1, status:value.status, startsAtUtc:value.startsAtUtc,
        endsAtUtc:value.endsAtUtc, timeZoneId:value.timeZoneId, committedAt:this.now() };
      const eventId = digest([this.allowedSourceId,value.actionId]).slice(0,32);
      const receipt = { actionId:value.actionId,eventId,sourceOccurrenceId:this.allowedSourceId,
        revision:payload.revision,committedAt:payload.committedAt };
      this.db.prepare(`INSERT INTO source_snapshot(source_id,revision,payload) VALUES(?,?,?)
        ON CONFLICT(source_id) DO UPDATE SET revision=excluded.revision,payload=excluded.payload`).run(this.allowedSourceId,payload.revision,JSON.stringify(payload));
      this.fault('after_snapshot');
      this.db.prepare(`INSERT INTO source_outbox(event_id,action_id,source_id,revision,payload,digest,state)
        VALUES(?,?,?,?,?,?,'pending')`).run(eventId,value.actionId,this.allowedSourceId,payload.revision,JSON.stringify(payload),digest(payload));
      this.db.prepare('INSERT INTO source_actions(action_id,digest,receipt) VALUES(?,?,?)').run(value.actionId,digest(value),JSON.stringify(receipt));
      this.fault('before_commit');
      return receipt;
    });
    this.fault('after_commit_before_response');
    return result;
  }
  readAction(id) {
    const row=this.db.prepare('SELECT receipt FROM source_actions WHERE action_id=?').get(id);
    return row ? JSON.parse(row.receipt) : null;
  }
  event(id) {
    const row = this.db.prepare('SELECT * FROM source_outbox WHERE event_id=? AND source_id=?').get(id,this.allowedSourceId);
    if (!row) throw Error('unknown_qa_event');
    const payload = JSON.parse(row.payload);
    if (digest(payload) !== row.digest) throw Error('corrupt_source_event');
    return { ...row,payload,receipt:row.receipt ? JSON.parse(row.receipt) : null };
  }
  list() { return this.db.prepare('SELECT event_id FROM source_outbox ORDER BY revision').all().map(row => this.event(row.event_id)); }
  acceptReceipt(event, receipt) {
    if (!receipt || receipt.status !== 'accepted' || receipt.eventId !== event.event_id ||
      receipt.payloadDigest !== event.digest || typeof receipt.receiptId !== 'string' || !receipt.receiptId) throw Error('invalid_destination_receipt');
    this.db.prepare("UPDATE source_outbox SET state='delivered',receipt=? WHERE event_id=?").run(JSON.stringify(receipt),event.event_id);
    return { state:'delivered',receipt };
  }
  async recover(eventId, destination) {
    const event = this.event(eventId);
    if (event.state === 'delivered') return { state:'delivered',receipt:event.receipt };
    if (!['sending','unknown'].includes(event.state)) return { state:event.state };
    try {
      const receipt = await destination.readReceipt({ eventId:event.event_id,payloadDigest:event.digest,payload:event.payload });
      if (receipt) return this.acceptReceipt(event,receipt);
    } catch { /* Missing, failed or mismatched lookup is not proof of non-delivery. */ }
    this.db.prepare("UPDATE source_outbox SET state='unknown' WHERE event_id=? AND state!='delivered'").run(event.event_id);
    return { state:'unknown' };
  }
  async dispatch(eventId, destination) {
    const event = this.event(eventId);
    if (event.state === 'delivered') return { state:'delivered',receipt:event.receipt };
    if (event.state === 'sending' || event.state === 'unknown') return this.recover(eventId,destination);
    const prior = this.db.prepare("SELECT event_id FROM source_outbox WHERE source_id=? AND revision<? AND state!='delivered' LIMIT 1").get(event.source_id,event.revision);
    if (prior) return { state:'blocked_prior_version' };
    const claimed = this.db.prepare("UPDATE source_outbox SET state='sending',attempts=attempts+1 WHERE event_id=? AND state='pending'").run(eventId).changes;
    if (!claimed) return this.recover(eventId,destination);
    try {
      const receipt = await destination.send({ eventId:event.event_id,payloadDigest:event.digest,payload:event.payload });
      this.fault('after_destination_receipt');
      return this.acceptReceipt(event,receipt);
    } catch {
      this.db.prepare("UPDATE source_outbox SET state='unknown' WHERE event_id=? AND state!='delivered'").run(eventId);
      return { state:'unknown' };
    }
  }
}
