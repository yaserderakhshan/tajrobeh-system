# Local School source-writer QA

This prototype proves local transaction and outbox behavior for one allowlisted QA occurrence. It is not imported by the bot, WordPress, relay or any production process, and creates no endpoint, credential, registration or consent record. Node 24+ with `node:sqlite` is required.

`QaSourceJournal.commit` stores a new snapshot, immutable action receipt and pending outbox in one SQLite `BEGIN IMMEDIATE` transaction. A stable client `actionId` and expected source revision are required. A replay returns the original receipt; conflicting content, stale expected revision and unchanged source fields cannot allocate another version. Going intentionally back to an older time after a different state is a new action and version. The input file's ordinal, row number, timestamp and content hash are not source versions.

Dispatch claims an outbox row durably before calling a destination. Earlier unresolved versions block later dispatch. A lost response or receipt-store failure becomes `unknown`. A restart only looks up the same event/digest receipt and never treats missing or mismatched lookup as permission to resend. No automatic retry of an unknown send is provided. The fake destination persists receipts separately and creates two synthetic logical notices for the three-version scenario: changed and cancelled; the initial snapshot creates none.

Run tests:

```
node --test scripts/school-publisher/*.test.mjs
```

Replay the sanitized Google QA evidence, with real on-disk source and destination databases:

```
node scripts/school-publisher/run-qa.mjs /path/to/qa-google.json /path/to/result.json
```

The fixture's three Google readbacks are source data, not writes performed by this program. SQLite atomicity does not prove a future WordPress/MySQL implementation, a transaction across Google and WordPress, actual Bridge receipt authenticity, or the final signed publisher contract. The local payload and receipt are explicit test adapters. Source-writer integration, registrationId/consent persistence, QA allowlist, signature vectors and endpoint pinning remain separate handoffs with Main Dev. No legacy registration is upgraded to consent.

## Tested QA wire adapters

`QaPublisherDestination` implements the journal destination boundary using the tested publisher POST and action-receipt GET. It signs exact source bytes with an independent QA publisher key and a fresh nonce on every attempt. A receipt must match action, source occurrence, source revision and raw-body digest. `requiresNotice` records Bridge acceptance metadata, not notification delivery. Recovery receives the immutable payload from the durable journal, so a new adapter instance can resolve actionId after restart without an in-memory map.

`QaConsentClient` formats the pinned `ced5d9313` read/write consent contract. It requires a verified-private-context test input and an explicit Telegram/withdraw choice; those caller markers are not an authentication implementation. The server remains responsible for current link, QA allowlist and review-token identity binding. InApp is not converted. Expired reviews and conflicts require fresh review; an unknown write does not auto-retry or become confirmed merely because a later GET sees the desired state. The current GET is not an action-scoped receipt. A future Hub writer must preserve this distinction when storing registrationId and consent.

Both adapters reject production hosts, require an injected transport and forbid redirects in their request packets. They create no credentials or runtime configuration. The frozen publisher vectors match the independently supplied Bridge PostgreSQL vectors. The consent response tests use schema mocks; they do not prove a new successful request against the real PostgreSQL server or actual Data Protection review tokens.

`capture-wire-qa.mjs <publisher-openapi.json> <consent-openapi.json> <result.json>` validates required field pins and records requests without opening sockets. Its synthetic review tokens cannot be used to authorize a real Bridge PUT. All production and real Hub wiring remains disabled/not implemented.
