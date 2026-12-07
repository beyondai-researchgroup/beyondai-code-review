// The "experimental sessions" item shows the booked time while it is ahead and turns to "in progress" once it has come (participant page + admin).
import { admin, psql, sleep, engineSecret, purgeParticipant } from './dry-run-helpers.mjs';
const RID = 343; let fails = 0;
const ok = (c, l, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + l + (x ? ' | ' + x : '')); if (!c) fails++; };
const post = async (u, b, h = {}) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(b) }); return { status: r.status, json: await r.json().catch(() => ({})) }; };
purgeParticipant(RID, 'qa08');
await admin('POST', '/participants/import', { researchId: RID, participants: [{ participantId: 'qa08', email: 'qa08@example.test', language: 'sr', group: 'Demo' }], tasks: [] });
const g = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${RID} AND "ParticipantId" = 'qa08'`);
await admin('POST', `/protocol-progress/${RID}/participants/qa08/start`, {});
await sleep(2000);
const consent = psql(`SELECT l."Token" FROM "ProtocolStepLink" l JOIN "ResearchProtocolStep" s ON s."Id" = l."StepId" WHERE l."ParticipantGuid" = '${g}' AND s."StepType" = 'CONSENT'`);
await post(`http://localhost:4316/api/link/${consent}/submit`, { accepted: true, lang: 'sr' });
await sleep(2500);
const ptoken = psql(`SELECT "Token" FROM "ParticipantPortalLink" WHERE "ParticipantGuid" = '${g}'`);
const slot = psql(`SELECT bs."Id"||'|'||bs."StepId" FROM "BookingSlot" bs JOIN "ResearchProtocolStep" s ON s."Id" = bs."StepId" WHERE s."ResearchId" = ${RID} AND (s."Config"->>'afterReviewSession') IS NULL AND bs."BookedCount" < bs."Capacity" AND ((bs."SlotDate" + bs."StartTime") AT TIME ZONE 'Europe/Belgrade') > NOW() ORDER BY bs."SlotDate", bs."StartTime" LIMIT 1`).split('|');
const orig = psql(`SELECT "SlotDate"||' '||"StartTime" FROM "BookingSlot" WHERE "Id" = ${slot[0]}`);
psql(`INSERT INTO "BookingReservation" ("SlotId","StepId","ParticipantGuid","CancelToken") VALUES (${slot[0]}, ${slot[1]}, '${g}', 'qa08-cancel')`);
psql(`UPDATE "BookingSlot" SET "BookedCount" = "BookedCount" + 1 WHERE "Id" = ${slot[0]}`);
await post('http://localhost:4312/api/protocol-engine/advance', { participantGuid: g }, { 'X-Engine-Secret': engineSecret });
const items = async () => (await (await fetch(`http://localhost:4316/api/portal/${ptoken}`)).json()).items;
let lab = (await items()).find((i) => i.kind === 'sessions');
ok(lab.state === 'SCHEDULED' && !!lab.scheduledFor && !lab.canOpen, 'booked in the future: the item is SCHEDULED with the time', JSON.stringify({ s: lab.state, t: lab.scheduledFor }));
let tl = (await admin('GET', `/protocol-progress/${RID}/participants/qa08`)).json;
ok(!!tl.lab.scheduledFor && new Date(tl.lab.scheduledFor).getTime() > Date.now(), 'admin timeline carries the scheduled time', tl.lab.scheduledFor);
// the time comes (the slot is moved into the past)
psql(`UPDATE "BookingSlot" SET "SlotDate" = CURRENT_DATE - 1 WHERE "Id" = ${slot[0]}`);
lab = (await items()).find((i) => i.kind === 'sessions');
ok(lab.state === 'IN_PROGRESS' && !lab.scheduledFor, 'time has come: the item is IN_PROGRESS', lab.state);
tl = (await admin('GET', `/protocol-progress/${RID}/participants/qa08`)).json;
ok(tl.lab.scheduledFor === null, 'admin: no scheduled time any more');
// a booking in the future again, but a session is open right now: stays in progress
psql(`UPDATE "BookingSlot" SET "SlotDate" = '${orig.split(' ')[0]}' WHERE "Id" = ${slot[0]}`);
psql(`UPDATE "ParticipantSession" SET "OpenedAt" = NOW() WHERE "ParticipantGuid" = '${g}' AND "SequenceOrder" = 1`);
lab = (await items()).find((i) => i.kind === 'sessions');
ok(lab.state === 'IN_PROGRESS', 'a session is open now: stays IN_PROGRESS even with a later booking', lab.state);
psql(`UPDATE "BookingSlot" SET "SlotDate" = '${orig.split(' ')[0]}' WHERE "Id" = ${slot[0]}`);
purgeParticipant(RID, 'qa08');
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
