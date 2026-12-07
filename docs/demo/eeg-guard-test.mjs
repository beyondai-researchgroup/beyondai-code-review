// Checks that nothing can start a baseline while the EEG device is not connected (admin gate and Code Review gate).
// Uses a fake recorder that connects to the admin API's live hub; the session it opens is taken back at the end.
// Usage: node eeg-guard-test.mjs <researchId> <participantId>
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { admin, psql, sleep } from './dry-run-helpers.mjs';

const ADMIN_REPO = 'C:/Users/Andrej/Documents/admin-dashboard-andrejkatin';
const WebSocket = createRequire(`${ADMIN_REPO}/package.json`)('ws');
const env = Object.fromEntries(fs.readFileSync(`${ADMIN_REPO}/.env.local`, 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const [rid, pid] = process.argv.slice(2);
let ok = 0, bad = 0;
const check = (name, cond, extra = '') => { (cond ? ok++ : bad++); console.log(cond ? 'PASS' : 'FAIL', name, extra); };
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));

function recorder() {
  const ws = new WebSocket('ws://127.0.0.1:4312/api/admin/eeg-live/ingest', { headers: { 'x-eeg-live-secret': env.EEG_LIVE_SECRET } });
  const send = () => ws.readyState === 1 && ws.send(JSON.stringify({ type: 'status', recording: false, participantId: '', phase: '', headset: 'INSIGHT-TEST', simulated: false }));
  ws.on('open', () => { send(); ws.timer = setInterval(send, 1000); });
  ws.on('close', () => clearInterval(ws.timer));
  return ws;
}

const tok = psql(`SELECT "Token" FROM "SurveyAccessToken" WHERE "SurveyType"='CODE_REVIEW' AND "ParticipantId"='${pid}'`);
const sessionId = Number(psql(`SELECT "SessionId" FROM "ParticipantSession" WHERE "ParticipantId"='${pid}' AND "ResearchId"=${rid} ORDER BY "SequenceOrder" LIMIT 1`));
const base = `/protocol-progress/${rid}/participants/${pid}/review-sessions/${sessionId}`;

// 1. no recorder: the researcher cannot open the session
let r = await admin('POST', base + '/open');
check('1 no recorder: open session refused', r.status === 409 && r.json?.error === 'EEG_NOT_CONNECTED', r.status + ' ' + JSON.stringify(r.json));

// 2. recorder connects (headset reported): open works
let ws = recorder();
await sleep(2500);
const st = await (await fetch('http://localhost:4312/api/admin/eeg-live/status', { headers: { Authorization: 'Bearer ' + (await import('./dry-run-helpers.mjs')).token } })).json();
check('2 status says connected', st.connected === true, JSON.stringify(st));
r = await admin('POST', base + '/open');
check('3 recorder connected: open session works', r.status === 200, r.status + ' ' + JSON.stringify(r.json));

// 3. Code Review side with the device connected: status says so and the first phase may start (not started here, only the status)
let s = await post('http://localhost:5000/api/study/baseline/status', { participantId: pid, linkToken: tok });
check('4 baseline status: eeg required and connected', s.status === 200 && s.json?.eeg?.required === true && s.json?.eeg?.connected === true, s.status + ' ' + JSON.stringify(s.json?.eeg));

// 4. recorder drops: the baseline cannot start
ws.close();
await sleep(1500);
s = await post('http://localhost:5000/api/study/baseline/status', { participantId: pid, linkToken: tok });
check('5 recorder gone: status says not connected', s.json?.eeg?.required === true && s.json?.eeg?.connected === false, JSON.stringify(s.json?.eeg));
const phase = await post('http://localhost:5000/api/study/baseline/phase', { participantId: pid, linkToken: tok, phase: 'EYES_OPEN', action: 'start' });
check('6 recorder gone: first phase cannot start (409 EEG_NOT_CONNECTED)', phase.status === 409 && phase.json?.error === 'EEG_NOT_CONNECTED', phase.status + ' ' + JSON.stringify(phase.json));
const started = psql(`SELECT "BaselineStartedAt" IS NOT NULL FROM "ParticipantSession" WHERE "ParticipantId"='${pid}' AND "SessionId"=${sessionId} AND "ResearchId"=${rid}`);
check('7 nothing was written for the refused start', started === 'f', started);

// 5. recorder back: the phase starts
ws = recorder();
await sleep(2500);
const ok2 = await post('http://localhost:5000/api/study/baseline/phase', { participantId: pid, linkToken: tok, phase: 'EYES_OPEN', action: 'start' });
check('8 recorder back: first phase starts', ok2.status === 200, ok2.status + ' ' + JSON.stringify(ok2.json)?.slice(0, 120));
ws.close();

// clean up: undo the start and take the session back (only possible while the baseline had not started)
psql(`DELETE FROM "SessionBaselinePhase" WHERE "ParticipantId"='${pid}' AND "SessionId"=${sessionId}`);
psql(`UPDATE "ParticipantSession" SET "BaselineStartedAt" = NULL, "OpenedAt" = NULL, "OpenedBy" = NULL WHERE "ParticipantId"='${pid}' AND "SessionId"=${sessionId} AND "ResearchId"=${rid}`);
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
