// Signal check before the instrument setup (2026-12): end to end against the real admin API and the real Code Review backend, with a fake
// recorder on the live hub. Uses the demo participant of a research with the lab design (Intro, session 1, session 2) and restores its state.
// Env: ADMIN_API (default http://localhost:4312), CR_API (default http://localhost:5000), PSQL_DB (default beyondai_dev), ADMIN_WS (default ws://127.0.0.1:4312).
// Usage: node signal-check-test.mjs <researchId> <participantId>
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { admin, psql, sleep, token, engineSecret } from './dry-run-helpers.mjs';

const ADMIN_REPO = 'C:/Users/Andrej/Documents/admin-dashboard-andrejkatin';
const WebSocket = createRequire(`${ADMIN_REPO}/package.json`)('ws');
const env = Object.fromEntries(fs.readFileSync(`${ADMIN_REPO}/.env.local`, 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const ADMIN_API = process.env.ADMIN_API ?? 'http://localhost:4312';
const ADMIN_WS = process.env.ADMIN_WS ?? 'ws://127.0.0.1:4312';
const CR = process.env.CR_API ?? 'http://localhost:5000';
const [rid, pid] = process.argv.slice(2);
let ok = 0, bad = 0;
const check = (name, cond, extra = '') => { (cond ? ok++ : bad++); console.log(cond ? 'PASS' : 'FAIL', name, cond ? '' : extra); };
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));

// ---- fake recorder -------------------------------------------------------------------------------------------------------------------------------
const CH = ['AF3', 'T7', 'Pz', 'T8', 'AF4'];
function recorder({ contact = [4, 4, 4, 4, 4], eq = [4, 4, 4, 4, 4], recording = false, participantId = '' } = {}) {
  const ws = new WebSocket(`${ADMIN_WS}/api/admin/eeg-live/ingest`, { headers: { 'x-eeg-live-secret': env.EEG_LIVE_SECRET } });
  const api = { ws, contact, eq, recording, participantId, live: true };
  const tick = () => {
    if (ws.readyState !== 1) return;
    ws.send(JSON.stringify({ type: 'status', recording: api.recording, participantId: api.participantId, phase: '', headset: 'INSIGHT-TEST', simulated: false }));
    if (!api.live) return;
    ws.send(JSON.stringify({ type: 'dev', dev: [0, 0, [...api.contact, 80], 90] }));
    ws.send(JSON.stringify({ type: 'eq', cols: ['BATTERY_PERCENT', 'OVERALL', 'SAMPLE_RATE_QUALITY', ...CH], eq: [90, 70, 4, ...api.eq] }));
  };
  ws.on('open', () => { tick(); api.timer = setInterval(tick, 400); });
  ws.on('message', (d) => { try { const m = JSON.parse(d.toString()); if (m.type === 'control') api.live = m.live !== false; } catch { /* ignore */ } });
  ws.on('close', () => clearInterval(api.timer));
  api.close = () => { clearInterval(api.timer); ws.close(); };
  return api;
}

// ---- setup ---------------------------------------------------------------------------------------------------------------------------------------
const tok = psql(`SELECT t."Token" FROM "SurveyAccessToken" t JOIN "Participant" p ON p."Guid" = t."ParticipantGuid" WHERE t."SurveyType"='CODE_REVIEW' AND p."ParticipantId"='${pid}' AND p."ResearchId"=${rid}`);
const rows = psql(`SELECT "SessionId", "SequenceOrder" FROM "ParticipantSession" WHERE "ParticipantId"='${pid}' AND "ResearchId"=${rid} ORDER BY "SequenceOrder"`).split('\n').map((l) => l.split('|').map(Number));
const sid = Object.fromEntries(rows.map(([id, ord]) => [ord, id]));
const sql = (s) => psql(s);
const where = (ord) => `"ParticipantId"='${pid}' AND "ResearchId"=${rid} AND "SequenceOrder"=${ord}`;
const login = () => post(`${CR}/api/study/link-login`, { token: tok });
const reset = () => sql(`UPDATE "ParticipantSession" SET "OpenedAt"=NULL,"OpenedBy"=NULL,"SignalCheckDoneAt"=NULL,"BaselineStartedAt"=NULL,"BaselineDoneAt"=NULL,"ReviewReleasedAt"=NULL,"IsFinished"=FALSE,"FinishedAt"=NULL WHERE "ParticipantId"='${pid}' AND "ResearchId"=${rid}`);
reset();
const engineGet = (path) => fetch(`${ADMIN_API}/api/protocol-engine${path}`, { headers: { 'X-Engine-Secret': engineSecret } }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));

let rec = recorder();
await sleep(2500);

// ---- admin endpoint the participant's backend uses -------------------------------------------------------------------------------------------------
let r = await fetch(`${ADMIN_API}/api/protocol-engine/eeg-signal`);
check('1 eeg-signal without the secret is refused', r.status === 401, r.status);
r = await engineGet('/eeg-signal');
const sig = r.json;
check('2 eeg-signal with the secret answers with both streams', r.status === 200 && sig?.connected === true && sig?.contact?.levels && sig?.eegQuality?.levels, JSON.stringify(sig));
check('3 eeg-signal carries no participant id and no raw frames', !JSON.stringify(sig).match(/participantId|rawDev|rawEq/), JSON.stringify(sig));
check('4 all electrodes good at first', CH.every((c) => sig?.contact?.levels?.[c] === 'good'), JSON.stringify(sig?.contact));

// ---- Intro: opened -> signal check first ---------------------------------------------------------------------------------------------------------
let lg = await login();
check('5 intro not opened: waiting for the researcher, no signal check yet', lg.json?.waitingForResearcher === true && !lg.json?.signalCheckPending, JSON.stringify(lg.json));
sql(`UPDATE "ParticipantSession" SET "OpenedAt"=NOW() WHERE ${where(0)}`);
lg = await login();
check('6 intro opened: signalCheckPending, nothing else pending', lg.json?.signalCheckPending === true && !lg.json?.baselinePending && lg.json?.sessionId === sid[0], JSON.stringify(lg.json));
let st = await post(`${CR}/api/study/signal/status`, { participantId: pid, linkToken: tok });
check('7 signal/status gives both diagrams', st.status === 200 && st.json?.done === false && st.json?.connected === true && st.json?.contact?.levels?.AF3 === 'good' && st.json?.eegQuality?.levels?.Pz === 'good', st.status + ' ' + JSON.stringify(st.json));
let bs = await post(`${CR}/api/study/baseline/status`, { participantId: pid, linkToken: tok });
check('8 baseline refused during the signal check', bs.status === 409 && bs.json?.error === 'SIGNAL_CHECK_REQUIRED', bs.status + ' ' + JSON.stringify(bs.json));
let sr = await post(`${CR}/api/study/start-review`, { participantId: pid, reviewMode: 'Ai', linkToken: tok, lang: 'sr' });
check('9 start-review refused during the signal check', sr.status === 409 && sr.json?.error === 'SIGNAL_CHECK_REQUIRED', sr.status + ' ' + JSON.stringify(sr.json));

// live change of the signal is seen
rec.contact = [4, 1, 4, 4, 0];
await sleep(4500);
st = await post(`${CR}/api/study/signal/status`, { participantId: pid, linkToken: tok });
check('10 a worse electrode shows up as fair or poor', ['fair', 'poor'].includes(st.json?.contact?.levels?.T7) && st.json?.contact?.levels?.AF4 === 'poor', JSON.stringify(st.json?.contact?.levels));
rec.contact = [4, 4, 4, 4, 4];

// admin sees the state
let tl = await admin('GET', `/protocol-progress/${rid}/participants`);
const row = (tl.json?.participants ?? tl.json ?? []).find?.((p) => p.participantId === pid);
check('11 matrix: intro state is SIGNAL_CHECK', row?.labIntro?.state === 'SIGNAL_CHECK', JSON.stringify(row?.labIntro));
const detail = await admin('GET', `/protocol-progress/${rid}/participants/${pid}`);
const subs = detail.json?.lab?.subSteps ?? [];
check('12 timeline has a SIGNAL part before the intro and an open session-2 one', subs.some((s) => s.key === 'SIGNAL' && s.order === 0) && subs.some((s) => s.key === 'SIGNAL' && s.order === 2) && !subs.some((s) => s.key === 'SIGNAL' && s.order === 1), JSON.stringify(subs.filter((s) => s.key === 'SIGNAL')));

// the researcher presses Continue on the participant's screen
let done = await post(`${CR}/api/study/signal/complete`, { participantId: pid, linkToken: tok });
check('13 signal/complete stores the check', done.status === 200 && done.json?.done === true, done.status + ' ' + JSON.stringify(done.json));
check('14 stored once', sql(`SELECT "SignalCheckDoneAt" IS NOT NULL FROM "ParticipantSession" WHERE ${where(0)}`) === 't');
lg = await login();
check('15 intro: no signal check and no baseline afterwards', !lg.json?.signalCheckPending && !lg.json?.baselinePending, JSON.stringify(lg.json));
st = await post(`${CR}/api/study/signal/status`, { participantId: pid, linkToken: tok });
check('16 status after the check says done', st.json?.done === true, JSON.stringify(st.json));

// ---- Session 1 after the Intro: no signal check, baseline directly ----------------------------------------------------------------------------------
sql(`UPDATE "ParticipantSession" SET "IsFinished"=TRUE,"FinishedAt"=NOW() WHERE ${where(0)}`);
sql(`UPDATE "ParticipantSession" SET "OpenedAt"=NOW() WHERE ${where(1)}`);
lg = await login();
check('17 session 1 after the intro: baseline first, no signal check', lg.json?.baselinePending === true && !lg.json?.signalCheckPending && lg.json?.sessionId === sid[1], JSON.stringify(lg.json));

// ---- Session 2: signal check again ------------------------------------------------------------------------------------------------------------------
sql(`UPDATE "ParticipantSession" SET "IsFinished"=TRUE,"FinishedAt"=NOW(),"BaselineDoneAt"=NOW() WHERE ${where(1)}`);
sql(`UPDATE "ParticipantSession" SET "OpenedAt"=NOW() WHERE ${where(2)}`);
lg = await login();
check('18 session 2: signal check first', lg.json?.signalCheckPending === true && !lg.json?.baselinePending && lg.json?.sessionId === sid[2], JSON.stringify(lg.json));
// the researcher cannot release it meanwhile
const rel = await admin('POST', `/protocol-progress/${rid}/participants/${pid}/review-sessions/${sid[2]}/release`);
check('19 admin release refused while the signal is being checked', rel.status === 409 && rel.json?.error === 'SIGNAL_CHECK_NOT_DONE', rel.status + ' ' + JSON.stringify(rel.json));

// device gone: Continue is refused
rec.close();
await sleep(1500);
st = await post(`${CR}/api/study/signal/status`, { participantId: pid, linkToken: tok });
check('20 recorder gone: status says not connected', st.json?.connected === false, JSON.stringify(st.json));
done = await post(`${CR}/api/study/signal/complete`, { participantId: pid, linkToken: tok });
check('21 recorder gone: Continue refused (409 EEG_NOT_CONNECTED)', done.status === 409 && done.json?.error === 'EEG_NOT_CONNECTED', done.status + ' ' + JSON.stringify(done.json));
rec = recorder();
await sleep(2500);
done = await post(`${CR}/api/study/signal/complete`, { participantId: pid, linkToken: tok });
check('22 recorder back: Continue works', done.status === 200, done.status + ' ' + JSON.stringify(done.json));
lg = await login();
check('23 session 2: baseline comes after the check', lg.json?.baselinePending === true && !lg.json?.signalCheckPending, JSON.stringify(lg.json));

// taking the session back clears the check
const back = await admin('DELETE', `/protocol-progress/${rid}/participants/${pid}/review-sessions/${sid[2]}/open`);
check('24 take-back works before the baseline started', back.status === 200, back.status + ' ' + JSON.stringify(back.json));
check('25 take-back cleared the signal check', sql(`SELECT "SignalCheckDoneAt" IS NULL AND "OpenedAt" IS NULL FROM "ParticipantSession" WHERE ${where(2)}`) === 't');

// ---- live activity -----------------------------------------------------------------------------------------------------------------------------------
rec.recording = true;
rec.participantId = pid;
await sleep(1200);
const viewer = new WebSocket(`${ADMIN_WS}/api/admin/eeg-live/ws`);
const states = [];
viewer.on('open', () => viewer.send(JSON.stringify({ type: 'auth', token })));
viewer.on('message', (d) => { try { const m = JSON.parse(d.toString()); if (m.type === 'state') states.push(m); } catch { /* ignore */ } });
await sleep(1500);
check('26 no activity yet: lastActivity is null', states.length > 0 && states.at(-1).lastActivity === null, JSON.stringify(states.at(-1)?.lastActivity));
let la = await fetch(`${ADMIN_API}/api/protocol-engine/live-activity`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Engine-Secret': engineSecret }, body: JSON.stringify({ participantId: pid, kind: 'FILE', detail: 'src/Wallet.cs' }) });
check('27 live-activity accepted', la.status === 204, la.status);
la = await fetch(`${ADMIN_API}/api/protocol-engine/live-activity`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ participantId: pid, kind: 'FILE' }) });
check('28 live-activity without the secret refused', la.status === 401, la.status);
la = await fetch(`${ADMIN_API}/api/protocol-engine/live-activity`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Engine-Secret': engineSecret }, body: JSON.stringify({ participantId: pid, kind: 'NOT_A_KIND' }) });
check('29 unknown activity kind refused', la.status === 400, la.status);
await sleep(1500);
const last = states.at(-1)?.lastActivity;
check('30 the viewer gets the last activity with its detail', last?.kind === 'FILE' && last?.detail === 'src/Wallet.cs' && typeof last?.ageMs === 'number', JSON.stringify(last));
rec.participantId = 'someone-else';
await sleep(1500);
check('31 another participant is recording: the old activity is not shown', states.at(-1)?.lastActivity === null, JSON.stringify(states.at(-1)?.lastActivity));
rec.participantId = pid;
rec.recording = false;
await sleep(1500);
check('32 no recording: no activity shown', states.at(-1)?.lastActivity === null, JSON.stringify(states.at(-1)?.lastActivity));

viewer.close();
rec.close();
reset();
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
