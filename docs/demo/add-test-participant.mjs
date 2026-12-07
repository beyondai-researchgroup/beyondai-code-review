// Adds one test participant to the LOCAL copy of the demo research (355) and puts him at the experimental sessions, without sending any e-mail.
//
//   node add-test-participant.mjs [--research 355] --email <address> [--id ljuban01] [--first Test] [--last Participant] [--arrives 12:30] [--date 2026-12-03]
//
// 1. protocol: Session 1 = Report, Session 2 = AI mode (code HYBRID), the minimum time between the two sessions is off (also for the booking of session 2)
// 2. booking slots of 30 minutes between 12:00 and 14:00 on the given day, for the booking of session 1 and for the booking of session 2
// 3. the participant (through the import API) in the group of the research
// 4. the timeline is written by hand: the steps before the experimental sessions are marked done by the researcher (no data, no consent record is
//    invented), the experimental step is SENT with its sessions, and the participant has booked the slot of the first session.
//    The engine is NOT used for this (it would mail the next step), and the progress-page message is marked as already sent.
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { admin, psql } from './dry-run-helpers.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const RID = Number(arg('research', 355));
const PID = arg('id', 'ljuban01');
const FIRST = arg('first', 'Test');
const LAST = arg('last', 'Participant');
const EMAIL = arg('email', '');
if (!EMAIL) throw new Error('Pass the participant address with --email');
const ARRIVES = arg('arrives', '12:30');
const DATE = arg('date', new Date().toISOString().slice(0, 10));
const ok = (r, what) => { if (r.status >= 300) throw new Error(`${what} -> ${r.status} ${JSON.stringify(r.json).slice(0, 400)}`); return r.json; };
const tok = () => crypto.randomBytes(24).toString('base64url');
const num = (sqlText) => Number(psql(sqlText));

// ---------------------------------------------------------------- 1. protocol
const proto = ok(await admin('GET', `/protocol/${RID}`), 'get protocol');
const prs = ok(await admin('GET', `/researches/${RID}/pr-configs`), 'pr configs');
const pr1 = prs.find((p) => !p.isIntro && /Sesija 1/.test(p.label)) ?? prs.find((p) => !p.isIntro);
const pr2 = prs.find((p) => !p.isIntro && p.id !== pr1.id);
const design = ok(await admin('GET', `/research-design/${RID}`), 'design');
const group = design.groups[0];
const steps = proto.steps.map((s) => ({ ...s }));
const lab = steps.find((s) => s.stepType === 'EXPERIMENT');
lab.config = { ...lab.config, minGapMinutes: 0, sequenceByGroup: [{ groupId: group.id, sessions: [{ mode: 'REPORT', prConfigId: pr1.id }, { mode: 'HYBRID', prConfigId: pr2.id }] }] };
const bookings = steps.filter((s) => s.stepType === 'SLOT_BOOKING');
bookings[1].config = { ...bookings[1].config, minGapMinutes: 0 };
bookings[0].config = { ...bookings[0].config, minGapMinutes: 0 };
ok(await admin('PUT', `/protocol/${RID}`, { steps }), 'put protocol');
const after = ok(await admin('GET', `/protocol/${RID}`), 'get protocol after');
console.log('1. protocol: Session 1 = REPORT', pr1.label, '| Session 2 = HYBRID (AI mode)', pr2.label, '| min gap 0');
const stepIds = after.steps.map((s) => s.id);
const stepOf = (type, nth = 0) => after.steps.filter((s) => s.stepType === type)[nth].id;
const [b1, b2] = [stepOf('SLOT_BOOKING', 0), stepOf('SLOT_BOOKING', 1)];

// ---------------------------------------------------------------- 2. booking slots (30 min, 12:00-14:00)
const have = (step) => num(`SELECT COUNT(*) FROM "BookingSlot" WHERE "StepId" = ${step} AND "SlotDate" = '${DATE}' AND "StartTime" BETWEEN '12:00' AND '13:30'`);
for (const [step, title] of [[b1, 'Sesija 1'], [b2, 'Sesija 2']]) {
  if (have(step) >= 4) { console.log(`2. slots of "${title}" already exist`); continue; }
  const r = ok(await admin('POST', `/booking/${RID}/steps/${step}/slots`, {
    mode: 'range', title, dates: [DATE], from: '12:00', to: '14:00', durationMinutes: 30, gapMinutes: 0, capacity: 1, kind: 'IN_PERSON', location: 'Laboratorija ITC 03',
  }), `slots ${title}`);
  console.log(`2. ${r.created} slots of 30 min created for "${title}"`);
}
// the 18:00 slot of the copy was on the booking of session 2; keep it there if the protocol save removed it
if (num(`SELECT COUNT(*) FROM "BookingSlot" WHERE "StepId" = ${b2} AND "SlotDate" = '${DATE}' AND "StartTime" = '18:00'`) === 0) {
  await admin('POST', `/booking/${RID}/steps/${b2}/slots`, { mode: 'single', title: 'Sesija 2', date: DATE, startTime: '18:00', durationMinutes: 60, capacity: 1, kind: 'IN_PERSON', location: 'Laboratorija ITC 03' });
  console.log('   the 18:00 slot of session 2 was restored');
}

// ---------------------------------------------------------------- 3. the participant
const imp = ok(await admin('POST', '/participants/import', { researchId: RID, participants: [{ participantId: PID, firstName: FIRST, lastName: LAST, email: EMAIL, language: 'sr' }], tasks: [] }), 'import');
ok(await admin('PUT', `/research-design/${RID}/participants/${PID}/group`, { groupId: group.id }), 'assign group');
console.log('3. participant', PID, `(${FIRST} ${LAST})`, 'imported', JSON.stringify(imp.participants ?? imp).slice(0, 80), '| group:', group.name);
const guid = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${RID} AND "ParticipantId" = '${PID}'`);
if (!guid) throw new Error('participant not found');

// ---------------------------------------------------------------- 4. the timeline, written by hand (no engine, no mail)
const slot = psql(`SELECT "Id" FROM "BookingSlot" WHERE "StepId" = ${b1} AND "SlotDate" = '${DATE}' AND "StartTime" = '${ARRIVES}' LIMIT 1`);
if (!slot) throw new Error(`no slot at ${ARRIVES} on ${DATE} for the booking of session 1`);
const before = stepIds.filter((id) => id !== stepOf('EXPERIMENT') && stepIds.indexOf(id) < stepIds.indexOf(stepOf('EXPERIMENT')));
const sql = `
BEGIN;
INSERT INTO "ParticipantProtocolStep" ("ParticipantGuid","StepId","Status","SentAt","CompletedAt","CompletedBy")
  SELECT '${guid}', s, 'COMPLETED', NOW(), NOW(), '1' FROM (VALUES ${before.map((s) => `(${s})`).join(',')}) v(s)
  ON CONFLICT ("ParticipantGuid","StepId") DO NOTHING;
INSERT INTO "ParticipantProtocolStep" ("ParticipantGuid","StepId","Status","SentAt") VALUES ('${guid}', ${stepOf('EXPERIMENT')}, 'SENT', NOW())
  ON CONFLICT ("ParticipantGuid","StepId") DO NOTHING;
INSERT INTO "ParticipantSession" ("ParticipantId","ParticipantGuid","ResearchId","SessionId","SequenceOrder","PrConfigId")
  VALUES ('${PID}','${guid}',${RID},1,0,NULL), ('${PID}','${guid}',${RID},3,1,${pr1.id}), ('${PID}','${guid}',${RID},4,2,${pr2.id})
  ON CONFLICT ("ParticipantGuid","SessionId") DO NOTHING;
INSERT INTO "BookingReservation" ("SlotId","StepId","ParticipantGuid","CancelToken") VALUES (${slot}, ${b1}, '${guid}', '${tok()}');
UPDATE "BookingSlot" SET "BookedCount" = "BookedCount" + 1 WHERE "Id" = ${slot};
INSERT INTO "ParticipantPortalLink" ("Token","ParticipantGuid","MailedAt") VALUES ('${tok()}', '${guid}', NOW()) ON CONFLICT DO NOTHING;
COMMIT;`;
execFileSync('docker', ['exec', '-i', 'beyondai-protocol-pg', 'psql', '-U', 'postgres', '-d', 'beyondai_dev', '-v', 'ON_ERROR_STOP=1', '-q'], { input: sql, encoding: 'utf8' });
console.log(`4. timeline: ${before.length} steps marked done by the researcher, experimental sessions reached, first session booked at ${ARRIVES} on ${DATE}`);
console.log('   outbox rows for this research (should be 0):', num(`SELECT COUNT(*) FROM "EmailOutbox" WHERE "ResearchId" = ${RID}`));
