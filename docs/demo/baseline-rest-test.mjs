// The pause of the instrument setup lasts 30 s (the other phases a minute, 4:30 in total): the status says so, a pause cannot be ended before 25 s,
// and it can be ended after 26 s. The two phases before it are written straight into the database to save the 2 minutes they would take.
// Env: CR_API, ADMIN_WS, PSQL_DB (same as signal-check-test.mjs). Usage: node baseline-rest-test.mjs <researchId> <participantId>
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { psql, sleep } from './dry-run-helpers.mjs';

const ADMIN_REPO = 'C:/Users/Andrej/Documents/admin-dashboard-andrejkatin';
const WebSocket = createRequire(`${ADMIN_REPO}/package.json`)('ws');
const env = Object.fromEntries(fs.readFileSync(`${ADMIN_REPO}/.env.local`, 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const CR = process.env.CR_API ?? 'http://localhost:5000';
const WS = process.env.ADMIN_WS ?? 'ws://127.0.0.1:4312';
const [rid, pid] = process.argv.slice(2);
let ok = 0, bad = 0;
const check = (name, cond, extra = '') => { (cond ? ok++ : bad++); console.log(cond ? 'PASS' : 'FAIL', name, cond ? '' : extra); };
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));

const tok = psql(`SELECT t."Token" FROM "SurveyAccessToken" t JOIN "Participant" p ON p."Guid" = t."ParticipantGuid" WHERE t."SurveyType"='CODE_REVIEW' AND p."ParticipantId"='${pid}' AND p."ResearchId"=${rid}`);
const base = `"ParticipantId"='${pid}' AND "ResearchId"=${rid}`;
psql(`UPDATE "ParticipantSession" SET "OpenedAt"=NULL,"SignalCheckDoneAt"=NULL,"BaselineStartedAt"=NULL,"BaselineDoneAt"=NULL,"ReviewReleasedAt"=NULL,"IsFinished"=FALSE,"FinishedAt"=NULL WHERE ${base}`);
psql(`UPDATE "ParticipantSession" SET "IsFinished"=TRUE,"FinishedAt"=NOW() WHERE ${base} AND "SequenceOrder"=0`);
psql(`UPDATE "ParticipantSession" SET "OpenedAt"=NOW() WHERE ${base} AND "SequenceOrder"=1`);
const sessionId = Number(psql(`SELECT "SessionId" FROM "ParticipantSession" WHERE ${base} AND "SequenceOrder"=1`));
psql(`DELETE FROM "SessionBaselinePhase" WHERE "ParticipantId"='${pid}' AND "SessionId"=${sessionId}`);
// session 1 after the Intro has no signal check; the two first phases are already done
const guid = psql(`SELECT "Guid" FROM "Participant" WHERE ${base}`);
psql(`INSERT INTO "SessionBaselinePhase" ("ParticipantId","ParticipantGuid","SessionId","Phase","StartedAt","EndedAt") VALUES
  ('${pid}','${guid}',${sessionId},'EYES_CLOSED',NOW()-INTERVAL '3 minutes',NOW()-INTERVAL '2 minutes'),
  ('${pid}','${guid}',${sessionId},'EYES_OPEN',NOW()-INTERVAL '2 minutes',NOW()-INTERVAL '1 minute')`);

const ws = new WebSocket(`${WS}/api/admin/eeg-live/ingest`, { headers: { 'x-eeg-live-secret': env.EEG_LIVE_SECRET } });
ws.on('open', () => setInterval(() => ws.readyState === 1 && ws.send(JSON.stringify({ type: 'status', recording: false, participantId: '', phase: '', headset: 'INSIGHT-TEST', simulated: false })), 500));
await sleep(2000);

const st = await post(`${CR}/api/study/baseline/status`, { participantId: pid, linkToken: tok });
check('status: pause 30 s, others 60 s', st.json?.durations?.REST === 30 && st.json?.durations?.EYES_OPEN === 60 && st.json?.durations?.READING === 60 && st.json?.durationSeconds === 60, JSON.stringify(st.json?.durations));
const total = Object.values(st.json?.durations ?? {}).reduce((a, b) => a + b, 0);
check('status: 270 seconds in total (4:30)', total === 270, String(total));

let r = await post(`${CR}/api/study/baseline/phase`, { participantId: pid, linkToken: tok, phase: 'REST', action: 'start' });
check('the pause starts', r.status === 200, r.status + ' ' + JSON.stringify(r.json).slice(0, 150));
await sleep(20_000);
r = await post(`${CR}/api/study/baseline/phase`, { participantId: pid, linkToken: tok, phase: 'REST', action: 'end' });
check('the pause cannot end after 20 s', r.status >= 400 && r.status < 500, r.status + ' ' + JSON.stringify(r.json).slice(0, 150));
await sleep(6_000);
r = await post(`${CR}/api/study/baseline/phase`, { participantId: pid, linkToken: tok, phase: 'REST', action: 'end' });
check('the pause ends after 26 s', r.status === 200, r.status + ' ' + JSON.stringify(r.json).slice(0, 150));

ws.close();
psql(`DELETE FROM "SessionBaselinePhase" WHERE "ParticipantId"='${pid}' AND "SessionId"=${sessionId}`);
psql(`UPDATE "ParticipantSession" SET "OpenedAt"=NULL,"SignalCheckDoneAt"=NULL,"BaselineStartedAt"=NULL,"BaselineDoneAt"=NULL,"ReviewReleasedAt"=NULL,"IsFinished"=FALSE,"FinishedAt"=NULL WHERE ${base}`);
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
