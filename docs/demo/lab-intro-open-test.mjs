// Introduction, session 1 and session 2 are opened separately (2026-12). Throwaway participant in research 355, cloned from ljuban01's timeline
// but with nothing finished. Never touches ljuban01. Run: node lab-intro-open-test.mjs
import crypto from 'node:crypto';
import { admin, psql, purgeParticipant } from './dry-run-helpers.mjs';

const RID = 355, PID = 'tmp-introopen';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const base = `/protocol-progress/${RID}/participants/${PID}`;
const sess = (sid, m = 'POST') => admin(m, `${base}/review-sessions/${sid}/open`, m === 'POST' ? {} : undefined);

purgeParticipant(RID, PID);
const imp = await admin('POST', '/participants/import', { researchId: RID, participants: [{ participantId: PID, firstName: 'Tmp', lastName: 'Intro', language: 'sr' }], tasks: [] });
ok(imp.status < 300, 'import ' + imp.status);
const guid = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${RID} AND "ParticipantId" = '${PID}'`);
const src = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${RID} AND "ParticipantId" = 'ljuban01'`);
psql(`BEGIN; INSERT INTO "ParticipantProtocolStep" ("ParticipantGuid","StepId","Status","SentAt","CompletedAt","CompletedBy")
  SELECT '${guid}',"StepId","Status","SentAt","CompletedAt","CompletedBy" FROM "ParticipantProtocolStep" WHERE "ParticipantGuid" = '${src}';
  INSERT INTO "ParticipantSession" ("ParticipantId","ParticipantGuid","ResearchId","SessionId","SequenceOrder","PrConfigId")
  SELECT '${PID}','${guid}',"ResearchId","SessionId","SequenceOrder","PrConfigId" FROM "ParticipantSession" WHERE "ParticipantGuid" = '${src}'; COMMIT;`);
const ljubanBefore = psql(`SELECT string_agg("SessionId"||':'||"IsFinished"||':'||COALESCE("OpenedAt"::text,''), ',' ORDER BY "SequenceOrder") FROM "ParticipantSession" WHERE "ParticipantGuid" = '${src}'`);

try {
  let t = (await admin('GET', `/protocol-progress/${RID}/participants/${PID}`)).json;
  ok(t.lab?.intro?.state === 'READY', 'intro state READY, got ' + JSON.stringify(t.lab?.intro));
  ok(typeof t.lab?.link === 'string' && /\?link=/.test(t.lab.link), 'permanent link present');
  const subs = t.lab.subSteps;
  ok(subs[0].key === 'INTRO_OPEN' && subs[0].action === 'OPEN' && subs[0].sessionId === 1, 'first sub-step is the intro open button');
  const open1 = subs.find((s) => s.key === 'OPEN' && s.order === 1);
  ok(open1 && !open1.action && open1.blockedBy === 'PREVIOUS', 'session 1 blocked by the intro');

  // session 1 cannot be opened before the intro is finished
  let r = await sess(3);
  ok(r.status === 409 && r.json.error === 'WAITING_PREVIOUS', 'session 1 refused: ' + JSON.stringify(r));
  // intro opens alone
  r = await sess(1);
  ok(r.status === 200 && r.json.ok, 'intro opens: ' + JSON.stringify(r));
  ok(psql(`SELECT "OpenedAt" IS NOT NULL FROM "ParticipantSession" WHERE "ParticipantGuid" = '${guid}' AND "SessionId" = 1`) === 't', 'intro OpenedAt set');
  ok(psql(`SELECT "OpenedAt" IS NULL FROM "ParticipantSession" WHERE "ParticipantGuid" = '${guid}' AND "SessionId" = 3`) === 't', 'session 1 still closed');
  // take back
  r = await sess(1, 'DELETE');
  ok(r.status === 200, 'intro taken back');
  ok(psql(`SELECT "OpenedAt" IS NULL FROM "ParticipantSession" WHERE "ParticipantGuid" = '${guid}' AND "SessionId" = 1`) === 't', 'intro closed again');
  await sess(1);
  // finished intro unlocks session 1
  psql(`UPDATE "ParticipantSession" SET "IsFinished" = TRUE, "FinishedAt" = NOW() WHERE "ParticipantGuid" = '${guid}' AND "SessionId" = 1`);
  r = await sess(1);
  ok(r.status === 409 && r.json.error === 'ALREADY_FINISHED', 'finished intro cannot be opened again');
  r = await sess(1, 'DELETE');
  ok(r.status === 409, 'finished intro cannot be taken back');
  t = (await admin('GET', `/protocol-progress/${RID}/participants/${PID}`)).json;
  ok(t.lab.intro.state === 'FINISHED', 'intro FINISHED');
  const open1b = t.lab.subSteps.find((s) => s.key === 'OPEN' && s.order === 1);
  ok(open1b.action === 'OPEN', 'session 1 button now available');
  // session 2 still waits for session 1
  r = await sess(4);
  ok(r.status === 409 && r.json.error === 'WAITING_PREVIOUS', 'session 2 waits for session 1');
  // session 1 opens, and opening it does not touch the intro
  r = await sess(3);
  ok(r.status === 200, 'session 1 opens: ' + JSON.stringify(r));
  r = await sess(3, 'DELETE');
  ok(r.status === 200, 'session 1 taken back');
  ok(psql(`SELECT "IsFinished" FROM "ParticipantSession" WHERE "ParticipantGuid" = '${guid}' AND "SessionId" = 1`) === 't', 'intro still finished');

  // matrix carries the intro state
  const m = (await admin("GET", `/protocol-progress/${RID}/participants`)).json;
  const row = m.participants.find((p) => p.participantId === PID);
  ok(row?.labIntro?.state === 'FINISHED' && row.lab.length === 2, 'matrix: labIntro + two sessions');
} finally {
  purgeParticipant(RID, PID);
}
const ljubanAfter = psql(`SELECT string_agg("SessionId"||':'||"IsFinished"||':'||COALESCE("OpenedAt"::text,''), ',' ORDER BY "SequenceOrder") FROM "ParticipantSession" WHERE "ParticipantGuid" = '${src}'`);
ok(ljubanBefore === ljubanAfter, 'ljuban01 untouched');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
