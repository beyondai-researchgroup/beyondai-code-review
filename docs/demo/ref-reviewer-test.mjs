// API test of the reference-review queue against the real servers (admin :4312, Code Review backend :5000, local DB).
//   node ref-reviewer-test.mjs <researchId> [participantId]
// Walks the whole queue of an UNTOUCHED reference-reviewer research (made by seed-reference-reviewer.mjs): login, start, decision, resume,
// the measured times and the completion of the protocol step. It changes the participant's data, so run it on a research made for testing
// (make a fresh one with --name for the real hand-over).
import { admin, psql, sleep } from './dry-run-helpers.mjs';

const RID = Number(process.argv[2]);
const PID = process.argv[3] ?? 'owner01';
if (!RID) throw new Error('Usage: node ref-reviewer-test.mjs <researchId> [participantId]');
const API = 'http://localhost:5000/api';
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(cond ? 'PASS' : 'FAIL', name, extra); };

const post = async (url, body, method = 'POST') => {
  const r = await fetch(API + url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, json };
};

const guid = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${RID} AND "ParticipantId" = '${PID}'`);
const token = psql(`SELECT "Token" FROM "SurveyAccessToken" WHERE "ParticipantGuid" = '${guid}' AND "SurveyType" = 'CODE_REVIEW'`);
const login = () => post('/study/link-login', { token });

// 1. first login: the queue starts at PR 1
let r = await login();
const mode1 = r.json.queue?.mode;
check('login returns a queue starting at 1 of 10', r.status === 200 && r.json.queue?.index === 1 && r.json.queue?.total === 10 && r.json.queue?.done === 0, JSON.stringify(r.json.queue));
check('no review session is started by the login itself, and no wait/baseline gates', !r.json.waitingForResearcher && !r.json.baselinePending && !r.json.reviewPending && !r.json.allFinished);
check('first PR is in Report mode (the plan: R A A R R A A R R A)', mode1 === 'REPORT');
const expectedModes = ['REPORT', 'HYBRID', 'HYBRID', 'REPORT', 'REPORT', 'HYBRID', 'HYBRID', 'REPORT', 'REPORT', 'HYBRID'];

// 2. the mode is fixed by the database: a client asking for another mode gets the stored one
r = await post('/study/start-review', { participantId: PID, reviewMode: 'Ai', lang: 'sr', linkToken: token });
check('start-review works for the first PR', r.status === 200 && r.json.sessionId, `status ${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
let sid = r.json.sessionId;
check('the title of the PR comes back', typeof r.json.summary?.title === 'string' && r.json.summary.title.length > 0);

// 3. the PR is on screen: the measurement starts
await sleep(1200);
r = await post(`/session/${sid}/review-opened`);
check('review-opened answers 204', r.status === 204, String(r.status));
const t0 = Date.now();
const row = () => psql(`SELECT "ReviewAttempts", ("ReviewStartedAt" IS NOT NULL)::text, ("ReviewFirstStartedAt" IS NOT NULL)::text, "IsFinished"::text FROM "ParticipantSession" WHERE "ParticipantGuid" = '${guid}' AND "SessionId" = 11`).split('|');
let [attempts, started, first, finished] = row();
check('one attempt counted, start moments stored, not finished', attempts === '1' && started === 'true' && first === 'true' && finished === 'false', row().join('|'));

// 4. the browser is closed in the middle of PR 1: logging in again returns the SAME PR, marked interrupted
r = await login();
check('after an interruption the same PR is offered again, marked interrupted', r.json.queue?.index === 1 && r.json.queue?.interrupted === true && r.json.queue?.done === 0, JSON.stringify(r.json.queue));
r = await post('/study/start-review', { participantId: PID, reviewMode: 'Report', lang: 'sr', linkToken: token });
sid = r.json.sessionId;
await sleep(2500);
await post(`/session/${sid}/review-opened`);
[attempts] = row();
check('the second attempt is counted', attempts === '2', attempts);

// 5. decide PR 1: the review is finished, no NASA-TLX token, progress comes back
await sleep(2500);
r = await post(`/session/${sid}/decision`, { decision: 'Rejected', comment: 'Test comment for PR 1' });
check('decision is saved', r.status === 200, `status ${r.status}`);
check('no NASA-TLX handoff token for a queue review', r.json.handoffToken == null);
check('the answer carries the queue progress 1 of 10', r.json.queue?.done === 1 && r.json.queue?.total === 10, JSON.stringify(r.json.queue));
await post(`/session/${sid}`, undefined, 'DELETE');
const savedMode = psql(`SELECT "ReviewMode" FROM "ReviewDecision" WHERE "ParticipantGuid" = '${guid}' AND "SessionId" = 11`);
check('the decision is stored with the mode of the queue row, not the one the client asked for first', savedMode === 'Report', savedMode);
[attempts, started, first, finished] = row();
check('PR 1 is finished', finished === 'true');

// 6. the measured time: from the latest open to the decision (about 2.5 s here)
const q = await admin('GET', `/review-queue/${RID}`);
const rows1 = q.json.rows ?? [];
const pr1 = rows1.find((x) => x.position === 1);
check('review-queue API answers with one row per PR (10)', q.status === 200 && rows1.length === 10, `status ${q.status}, rows ${rows1.length}`);
check('PR 1 row: finished, interrupted (2 attempts), decision Rejected', pr1?.finished === true && pr1?.interrupted === true && pr1?.attempts === 2 && pr1?.decision === 'Rejected', JSON.stringify(pr1));
check('PR 1 measured time is about 2.5 s (0.04-0.2 min), longer since the first open', pr1?.minutes != null && pr1.minutes >= 0 && pr1.minutes < 0.5 && pr1.minutesSinceFirstOpen >= pr1.minutes, `${pr1?.minutes} / ${pr1?.minutesSinceFirstOpen}`);
check('summary counts 1 finished, 1 interrupted', q.json.summary?.finished === 1 && q.json.summary?.interrupted === 1, JSON.stringify(q.json.summary?.overall));

// 7. the rest, in order, each with the mode the plan gave it
let allModesOk = true;
for (let i = 1; i < 10; i++) {
  r = await login();
  const qq = r.json.queue;
  if (!(qq?.index === i + 1 && qq?.done === i && qq?.mode === expectedModes[i])) { allModesOk = false; console.log('  unexpected queue state at', i + 1, JSON.stringify(qq)); }
  const st = await post('/study/start-review', { participantId: PID, reviewMode: 'Ai', lang: 'sr', linkToken: token });
  if (st.status !== 200) { allModesOk = false; console.log('  start failed', i + 1, st.status, JSON.stringify(st.json).slice(0, 200)); break; }
  await post(`/session/${st.json.sessionId}/review-opened`);
  await sleep(300);
  const d = await post(`/session/${st.json.sessionId}/decision`, { decision: i % 2 ? 'Accepted' : 'Rejected', comment: `Test comment for PR ${i + 1}` });
  if (d.status !== 200 || d.json.queue?.done !== i + 1) { allModesOk = false; console.log('  decision failed', i + 1, d.status, JSON.stringify(d.json).slice(0, 200)); break; }
  await post(`/session/${st.json.sessionId}`, undefined, 'DELETE');
}
check('PRs 2 to 10 come in the planned order with the planned modes and each can be finished', allModesOk);

// 8. everything done: the participant sees the "all finished" screen, and the protocol step is completed by the engine
r = await login();
check('login after the last PR says allFinished', r.json.allFinished === true && !r.json.queue, JSON.stringify(r.json).slice(0, 120));
await sleep(800);
const stepStatus = psql(`SELECT pp."Status" FROM "ParticipantProtocolStep" pp JOIN "ResearchProtocolStep" s ON s."Id" = pp."StepId" WHERE pp."ParticipantGuid" = '${guid}' AND s."StepType" = 'EXPERIMENT'`);
check('protocol step is COMPLETED once the last decision is in (engine notified or reconciled)', stepStatus === 'COMPLETED', stepStatus);

// 9. final numbers
const fin = await admin('GET', `/review-queue/${RID}`);
const s = fin.json.summary;
check('summary: 10 finished, overall n = 10, by mode Report 5 + HYBRID 5', s?.finished === 10 && s?.overall?.n === 10 && s?.byMode?.REPORT?.n === 5 && s?.byMode?.HYBRID?.n === 5, JSON.stringify(s));
const csv = await fetch(`http://localhost:4312/api/admin/review-queue/${RID}/export`, { headers: { Authorization: 'Bearer ' + (await import('./dry-run-helpers.mjs')).token } });
const csvText = await csv.text();
check('CSV export has a header and 10 rows', csv.status === 200 && csvText.split('\n').length === 11, `${csv.status} lines ${csvText.split('\n').length}`);
check('the older analysis export does not contain queue rows', (await admin('GET', `/analysis-export/${RID}?format=json`)).json.rows?.length === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
