// What each participant is assigned (PR and mode), known right after the import. Throwaway participants in research 355 (removed); ljuban01 is only read.
import { admin, psql, purgeParticipant } from './dry-run-helpers.mjs';
import { reviewAssignmentOf } from '../../../admin-dashboard-andrejkatin/server/protocol/review-assignment.mjs';
const RID = 355;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const IDS = ['tmp-ra1', 'tmp-ra2'];
for (const p of IDS) purgeParticipant(RID, p);
const mode0 = psql(`SELECT "AssignmentMode" FROM "ResearchDesign" WHERE "ResearchId" = ${RID}`);

// ---- pure: two groups with opposite sequences (a Latin square), the simple design, and a missing group
const labels = new Map([[1, 'PR-5'], [2, 'PR-9']]);
const step = { Config: { taskKind: 'CODE_REVIEW', labMode: true, labIntro: true, sequenceByGroup: [
  { groupId: 10, sessions: [{ mode: 'REPORT', prConfigId: 1 }, { mode: 'HYBRID', prConfigId: 2 }] },
  { groupId: 11, sessions: [{ mode: 'HYBRID', prConfigId: 1 }, { mode: 'REPORT', prConfigId: 2 }] }] } };
const a10 = reviewAssignmentOf({ step, participant: { GroupId: 10 }, existing: [], prLabel: labels, labState: new Map() });
const a11 = reviewAssignmentOf({ step, participant: { GroupId: 11 }, existing: [], prLabel: labels, labState: new Map() });
ok(a10.sessions.map((s) => `${s.prLabel}/${s.mode}`).join() === 'PR-5/REPORT,PR-9/HYBRID' && a10.sessions.every((s) => !s.created), 'group 10 plan');
ok(a11.sessions.map((s) => `${s.prLabel}/${s.mode}`).join() === 'PR-5/HYBRID,PR-9/REPORT', 'group 11 plan (opposite order, same PRs)');
ok(reviewAssignmentOf({ step, participant: { GroupId: null }, existing: [], prLabel: labels, labState: new Map() }).reason === 'NO_GROUP', 'no group -> NO_GROUP');
const real = reviewAssignmentOf({ step, participant: { GroupId: 10 }, prLabel: labels, labState: new Map([[3, 'IN_PROGRESS']]),
  existing: [{ SessionId: 1, SequenceOrder: 0, PrConfigId: null, IsFinished: true }, { SessionId: 4, SequenceOrder: 1, PrConfigId: 2, IsFinished: false }, { SessionId: 3, SequenceOrder: 2, PrConfigId: 1, IsFinished: false }] });
ok(real.sessions[0].mode === 'HYBRID' && real.sessions[0].prLabel === 'PR-9' && real.sessions[0].created, 'real session rows win over the plan, intro left out');
const simple = reviewAssignmentOf({ step: { Config: { taskKind: 'CODE_REVIEW', defaultMode: 'REPORT', modeByGroup: [{ groupId: 11, mode: 'HYBRID' }] } }, participant: { GroupId: 11, CodeReviewPrConfigId: 2 }, existing: [], prLabel: labels, labState: new Map() });
ok(simple.sessions.length === 1 && simple.sessions[0].mode === 'HYBRID' && simple.sessions[0].prLabel === 'PR-9', 'simple design: mode by group, PR of the participant');

// ---- real API
try {
  // one group only: the import gives it at once, in either assignment mode
  psql(`UPDATE "ResearchDesign" SET "AssignmentMode" = 'MANUAL' WHERE "ResearchId" = ${RID}`);
  await admin('POST', '/participants/import', { researchId: RID, participants: IDS.map((p) => ({ participantId: p, language: 'sr' })), tasks: [] });
  let m = (await admin('GET', `/protocol-progress/${RID}/participants`)).json;
  ok(m.reviewDesign === true && m.reviewPrs.length >= 2 && m.reviewModes.length === 3, 'matrix carries reviewDesign, PRs and modes');
  for (const id of IDS) {
    const r = m.participants.find((p) => p.participantId === id);
    ok(r.groupId != null && r.review.sessions?.length === 2 && r.review.sessions.every((s) => !s.created && s.prLabel && s.mode), id + ' assigned right after the import (single group, manual mode): ' + JSON.stringify(r.review.sessions?.map((s) => [s.prLabel, s.mode])));
  }
  const r2 = m.participants.find((p) => p.participantId === 'tmp-ra2');
  ok(r2.review.sessions[0].mode === 'REPORT' && r2.review.sessions[1].mode === 'HYBRID' && /5/.test(r2.review.sessions[0].prLabel) && /9/.test(r2.review.sessions[1].prLabel), 'Session 1 Report on PR-5, Session 2 AI mode on PR-9');
  // without a group nothing can be assigned
  psql(`UPDATE "Participant" SET "GroupId" = NULL, "GroupAssignedBy" = NULL WHERE "ResearchId" = ${RID} AND "ParticipantId" = 'tmp-ra1'`);
  m = (await admin('GET', `/protocol-progress/${RID}/participants`)).json;
  const r1 = m.participants.find((p) => p.participantId === 'tmp-ra1');
  ok(r1.review.sessions === null && r1.review.reason === 'NO_GROUP', 'no group: NO_GROUP');
  const lj = m.participants.find((p) => p.participantId === 'ljuban01');
  ok(lj.review.sessions.every((s) => s.created) && lj.review.sessions[0].finished && lj.review.sessions[0].state === 'FINISHED', 'ljuban01: real rows, session 1 finished: ' + JSON.stringify(lj.review.sessions.map((s) => [s.mode, s.state])));
  const classic = await admin('GET', `/protocol-progress/90/participants`);
  ok(classic.status === 400 || !classic.json.reviewDesign, 'a classic research is not affected');
} finally {
  psql(`UPDATE "ResearchDesign" SET "AssignmentMode" = '${mode0}' WHERE "ResearchId" = ${RID}`);
  for (const p of IDS) purgeParticipant(RID, p);
}
console.log(`${pass} passed, ${fail} failed (assignment mode restored to ${mode0})`);
process.exit(fail ? 1 : 0);
