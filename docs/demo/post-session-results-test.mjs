// Post-session results (PR and mode shown and filterable). Throwaway participants in research 355 with post-session answers over several PRs and modes;
// removed at the end. ljuban01's real data is only read. Run: node post-session-results-test.mjs
import { admin, psql, token, purgeParticipant } from './dry-run-helpers.mjs';
const RID = 355;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const IDS = ['tmp-ps1', 'tmp-ps2', 'tmp-ps3'];
for (const p of IDS) purgeParticipant(RID, p);
const prs = psql(`SELECT "Id" FROM "ResearchPrConfig" WHERE "ResearchId" = ${RID} AND NOT "IsIntro" ORDER BY "Id" LIMIT 2`).split('\n').map(Number);
await admin('POST', '/participants/import', { researchId: RID, participants: IDS.map((p) => ({ participantId: p, language: 'sr' })), tasks: [] });
const ins = (pid, sid, pr, ans) => {
  const g = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${RID} AND "ParticipantId" = '${pid}'`);
  psql(`INSERT INTO "ParticipantSession" ("ParticipantId","ParticipantGuid","ResearchId","SessionId","SequenceOrder","PrConfigId","IsFinished") VALUES ('${pid}','${g}',${RID},${sid},${sid === 3 ? 1 : 2},${pr},TRUE);
        INSERT INTO "PostSessionResponse" ("ParticipantId","ParticipantGuid","SessionId","Language","Answers") VALUES ('${pid}','${g}',${sid},'sr','${JSON.stringify(ans)}');`);
};
// ps1: Report on PR A, AI mode on PR B; ps2: AI mode on PR A, Report on PR B; ps3: Report on PR A
const a = (q1, extra = {}) => ({ v: 2, q1, q2: 4, q6: 3, q4_prior: 2, q4_main: 'docs', ...extra });
ins('tmp-ps1', 3, prs[0], a(5, { q4_docs: 5 }));
ins('tmp-ps1', 4, prs[1], a(4, { q4_docs: 3, q4_ai: 4, q4_main: 'ai' }));
ins('tmp-ps2', 4, prs[0], a(3, { q4_docs: 2, q4_ai: 5, q4_main: 'ai' }));
ins('tmp-ps2', 3, prs[1], a(2, { q4_docs: 4 }));
ins('tmp-ps3', 3, prs[0], a(1, { q4_docs: 1 }));

const get = async (q = '') => (await admin('GET', `/post-session-results/${RID}${q}`)).json;
try {
  const all = await get();
  const mine = all.responses.filter((r) => IDS.includes(r.participantId));
  ok(mine.length === 5, 'five throwaway rows: ' + mine.length);
  ok(all.total >= 5 && all.filteredTotal === all.total, 'unfiltered total');
  ok(all.responses.every((r) => r.prLabel && r.modeLabelEn), 'every row has PR label and mode');
  ok(mine.find((r) => r.participantId === 'tmp-ps1' && r.sessionId === 4).mode === 'HYBRID', 'session 4 = HYBRID (AI mode)');
  ok(mine.find((r) => r.participantId === 'tmp-ps1' && r.sessionId === 3).mode === 'REPORT', 'session 3 = REPORT');
  ok(all.modes.some((m) => m.code === 'HYBRID' && m.labelEn === 'AI mode'), 'modes list has AI mode');
  ok(all.prs.length >= 2 && all.prs.every((p) => p.count > 0), 'PR list with counts');

  const byPr = await get(`?prConfigId=${prs[0]}`);
  ok(byPr.responses.every((r) => r.prConfigId === prs[0]) && byPr.responses.filter((r) => IDS.includes(r.participantId)).length === 3, 'PR filter alone');
  const byMode = await get('?mode=HYBRID');
  ok(byMode.responses.every((r) => r.mode === 'HYBRID') && byMode.responses.filter((r) => IDS.includes(r.participantId)).length === 2, 'mode filter alone');
  const both = await get(`?prConfigId=${prs[0]}&mode=REPORT`);
  const bm = both.responses.filter((r) => IDS.includes(r.participantId));
  ok(bm.length === 2 && both.responses.every((r) => r.prConfigId === prs[0] && r.mode === 'REPORT'), 'PR and mode together: ' + bm.length);
  ok(both.filteredTotal === both.responses.length && both.total === all.total, 'counts: filtered vs total');
  ok(both.prs.length === all.prs.length && both.modes.length === all.modes.length, 'filter choices come from all rows');
  const v2 = both.summary.find((s) => s.version === 2);
  const q1 = v2.questions.find((q) => q.key === 'q1');
  const rowsQ1 = both.responses.map((r) => r.answers.q1);
  ok(q1.n === rowsQ1.length && Math.abs(q1.mean - rowsQ1.reduce((x, y) => x + y, 0) / rowsQ1.length) < 0.01, 'summary mean matches the filtered rows');
  const none = await get('?prConfigId=999999');
  ok(none.filteredTotal === 0 && none.responses.length === 0, 'unknown PR gives no rows');
  ok((await admin('GET', `/post-session-results/${RID}?mode=BOGUS`)).status === 400, 'bad mode 400');
  ok((await admin('GET', `/post-session-results/${RID}?prConfigId=abc`)).status === 400, 'bad PR 400');

  // CSV with the same filters
  const res = await fetch(`http://localhost:4312/api/admin/post-session-results/${RID}/export?prConfigId=${prs[0]}&mode=HYBRID`, { headers: { Authorization: 'Bearer ' + token } });
  const csv = await res.text();
  const lines = csv.trim().split('\n');
  ok(res.status === 200 && /PR,PrNumber,Mode/.test(lines[0]) && lines.slice(1).every((l) => /AI mode/.test(l)), 'csv filtered: ' + lines.length);
  // ljuban01's real row is in the list with PR-5 and Report
  const lj = all.responses.find((r) => r.participantId === 'ljuban01');
  ok(lj && lj.mode === 'REPORT' && /5/.test(lj.prLabel), 'ljuban01: ' + JSON.stringify(lj && [lj.prLabel, lj.mode]));
  // list endpoint advertises the entry
  const list = (await admin('GET', `/questionnaire-results/${RID}`)).json;
  ok(list.postSession && list.postSession.responseCount >= 5, 'list has postSession');
  // other research is not mixed in
  const other = (await admin('GET', `/post-session-results/90`)).json;
  ok(!other.responses.some((r) => IDS.includes(r.participantId)), 'research 90 does not see these');
} finally {
  for (const p of IDS) purgeParticipant(RID, p);
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
