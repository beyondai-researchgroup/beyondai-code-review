// End to end test of the lab day on a local database, against a THROWAWAY local copy of the online database ("neon_sim"), never Neon itself.
// 1. copies Neon into neon_sim, 2. imports two participants there (random sequence), 3. starts the lab (npm run lab) from neon_sim with a
// simulated EEG recorder, 4. runs the introduction and session 1 through the real apps, 5. pushes and checks what arrived.
// Needs: Docker, the fake mail relay on 4399. Stops and restarts whatever listens on the app ports. Takes about 8 minutes.
//   node lab-sync-test.mjs [--keep]   (--keep leaves the lab running)
import fs from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const DOCS = 'C:/Users/Andrej/Documents';
const ADMIN = `${DOCS}/admin-dashboard-andrejkatin`;
const envOf = (f) => Object.fromEntries(fs.readFileSync(f, 'utf8').split(/\r?\n/).map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^"(.*)"$/, '$1')]));
const local = envOf(`${ADMIN}/.env.local`);
const neonUrl = envOf(`${ADMIN}/.env`).DATABASE_URL.replace('-pooler', '');
const jwt = createRequire(`${ADMIN}/package.json`)('jsonwebtoken');
const token = jwt.sign({ sub: 1, email: 'lab-test@example.test', firstName: 'Lab', lastName: 'Test', isSuperAdmin: true, researchIds: [], researchRoles: {} }, local.JWT_SECRET, { expiresIn: '2h' });
const RID = 97, SIM = 'neon_sim', LAB = 'sim_lab', PG = 'beyondai-protocol-pg';
const SIM_URL = `postgresql://postgres:postgres@127.0.0.1:5434/${SIM}`;

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const docker = (args) => spawnSync('docker', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
const q = (db, sql) => { const r = docker(['exec', PG, 'psql', '-U', 'postgres', '-d', db, '-At', '-F', '|', '-v', 'ON_ERROR_STOP=1', '-c', sql]); if (r.status !== 0) throw new Error(r.stderr); return r.stdout.trim(); };
async function call(base, method, url, body, headers = {}) {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json };
}
const auth = { Authorization: 'Bearer ' + token };
const online = (m, u, b) => call('http://localhost:4412/api/admin', m, u, b, auth);
const lab = (m, u, b) => call('http://localhost:4312/api/admin', m, u, b, auth);
const review = (m, u, b) => call('http://localhost:5000/api', m, u, b);
const tlx = (m, u, b) => call('http://localhost:4000/api/db', m, u, b);

console.log('1. copy of Neon');
q('postgres', `DROP DATABASE IF EXISTS ${SIM} WITH (FORCE)`); q('postgres', `CREATE DATABASE ${SIM}`);
q('postgres', `DROP DATABASE IF EXISTS ${LAB} WITH (FORCE)`);
const copy = docker(['exec', '-e', `U=${neonUrl}`, PG, 'sh', '-c', `pg_dump "$U" --no-owner --no-privileges | grep -v "SET (pg_attver=" | psql -U postgres -d ${SIM} -q -o /dev/null -v ON_ERROR_STOP=1`]);
ok(copy.status === 0, 'copy of Neon: ' + copy.stderr?.slice(0, 200));

// the "online" admin of this test
const sim = spawn(process.execPath, ['server/index.mjs'], {
  cwd: ADMIN, stdio: ['ignore', fs.openSync(`${ADMIN}/lab-logs-sim.log`, 'w'), 'inherit'],
  env: { ...process.env, ...local, DB_MODE: 'local', LOCAL_DATABASE_URL: SIM_URL, PORT: '4412', MAIL_RELAY_URL: 'http://localhost:4399', MAIL_RELAY_SECRET: 'fake', MAIL_OUTBOX_INLINE: 'true', GMAIL_USER: '', GMAIL_APP_PASSWORD: '' },
});
await sleep(4000);

try {
  console.log('2. two participants added online');
  const ids = ['zzlab1', 'zzlab2'];
  const imp = await online('POST', '/participants/import', { researchId: RID, participants: ids.map((id) => ({ participantId: id, firstName: 'Zz', lastName: 'Lab', email: `${id}@example.test`, language: 'sr' })), tasks: [] });
  ok(imp.status < 300, 'import ' + imp.status + ' ' + JSON.stringify(imp.json).slice(0, 200));
  const groups = q(SIM, `SELECT g."Name" FROM "Participant" p JOIN "ResearchGroup" g ON g."Id" = p."GroupId" WHERE p."ResearchId" = ${RID} AND p."ParticipantId" LIKE 'zzlab%' ORDER BY p."ParticipantId"`).split('\n');
  console.log('   random sequences:', groups.join(', '));
  ok(groups.length === 2 && groups[0] !== groups[1] && !groups.includes('Redosled A'), 'both got a different free sequence');
  for (const id of ids) {
    const s = await online('POST', `/protocol-progress/${RID}/participants/${id}/start`, {});
    ok(s.status < 300, 'start ' + id + ' ' + s.status);
    // consent and booking happen at home; here written directly
    q(SIM, `UPDATE "Participant" SET "ConsentGivenAt" = NOW() WHERE "ParticipantId" = '${id}';
      WITH s AS (SELECT s."Id", s."StepId" FROM "BookingSlot" s WHERE s."ResearchId" = ${RID} AND s."SlotDate" > CURRENT_DATE AND s."BookedCount" < s."Capacity" ORDER BY s."SlotDate", s."StartTime" LIMIT 1),
      u AS (UPDATE "BookingSlot" b SET "BookedCount" = b."BookedCount" + 1 FROM s WHERE b."Id" = s."Id" RETURNING b."Id", b."StepId")
      INSERT INTO "BookingReservation" ("SlotId", "StepId", "ParticipantGuid", "CancelToken") SELECT u."Id", u."StepId", p."Guid", md5(random()::text) FROM u, "Participant" p WHERE p."ParticipantId" = '${id}'`);
    const guid = q(SIM, `SELECT "Guid" FROM "Participant" WHERE "ParticipantId" = '${id}'`);
    await call('http://localhost:4412/api/protocol-engine', 'POST', '/advance', { participantGuid: guid }, { 'X-Engine-Secret': local.PROTOCOL_ENGINE_SECRET });
  }
  // demographic questionnaire and both psychological tests are filled at home; a lab session cannot be opened before that
  q(SIM, `UPDATE "ParticipantProtocolStep" pp SET "Status" = 'COMPLETED', "CompletedAt" = NOW() FROM "ResearchProtocolStep" s, "Participant" p
    WHERE s."Id" = pp."StepId" AND p."Guid" = pp."ParticipantGuid" AND p."ParticipantId" LIKE 'zzlab%' AND s."StepType" IN ('DEMOGRAPHIC', 'REI40', 'BIGFIVE')`);
  const planned = q(SIM, `SELECT p."ParticipantId" || ':' || count(*) FROM "ParticipantSession" s JOIN "Participant" p ON p."Guid" = s."ParticipantGuid" WHERE p."ParticipantId" LIKE 'zzlab%' GROUP BY p."ParticipantId" ORDER BY 1`);
  ok(planned === 'zzlab1:3\nzzlab2:3', 'both have intro + 2 sessions online: ' + planned);

  // somebody who was already in the research before this test: their sessions must come back unchanged
  const realId = q(SIM, `SELECT "ParticipantId" FROM "Participant" WHERE "ResearchId" = ${RID} AND "ParticipantId" NOT LIKE 'zzlab%' ORDER BY "ParticipantId" LIMIT 1`);
  const real = `SELECT string_agg(concat_ws(':', "SessionId", "IsFinished", "OpenedAt", "FinishedAt"), ',' ORDER BY "SessionId") FROM "ParticipantSession" WHERE "ParticipantId" = '${realId}'`;
  const realBefore = q(SIM, real);

  console.log('3. start the lab');
  const start = spawnSync(process.execPath, ['scripts/lab.mjs', 'start', '--db', LAB, '--remote', SIM_URL], { cwd: ADMIN, stdio: 'inherit', env: { ...process.env, EEG_SIMULATE: '1' } });
  ok(start.status === 0, 'lab started');
  await sleep(8000);
  let st = (await lab('GET', '/lab-sync')).json;
  ok(st.enabled && st.researchId === RID && st.pending.total === 0, 'clean after the pull: ' + JSON.stringify(st));
  let matrix = (await lab('GET', `/protocol-progress/${RID}/participants`)).json;
  ok(matrix.participants?.length === 3, 'lab sees 3 participants');
  await lab('GET', `/protocol-progress/${RID}/participants/zzlab1`);
  await lab('GET', `/protocol-progress/${RID}/participants/${realId}`);
  await lab('GET', `/experimental-sessions?researchId=${RID}`);
  st = (await lab('GET', '/lab-sync')).json;
  ok(st.pending.total === 0, 'only looking at pages leaves nothing to push: ' + JSON.stringify(st.pending));

  console.log('4. introduction and session 1 through the real apps (about 5 minutes of instrument setup)');
  const base = `/protocol-progress/${RID}/participants/zzlab1`;
  let r = await lab('POST', `${base}/review-sessions/1/open`, {});
  ok(r.status === 200, 'open introduction ' + JSON.stringify(r.json));
  const timeline = (await lab('GET', base)).json;
  const linkToken = new URL(timeline.lab.link).searchParams.get('link');
  ok(!!linkToken, 'participant link in the lab');

  const first = q(`${LAB}`, `SELECT s."SessionId" FROM "ParticipantSession" s JOIN "Participant" p ON p."Guid" = s."ParticipantGuid" WHERE p."ParticipantId" = 'zzlab1' AND s."SequenceOrder" = 1`);
  const sid = Number(first);
  const mode = { 2: 'AiAssistant', 3: 'Report', 4: 'Hybrid' }[sid];
  const tlxName = { 1: 'Uvodna sesija', 2: 'Sesija 1', 3: 'Sesija 2', 4: 'Hibridna sesija' };
  const weights = { weightMental: null, weightPhysical: null, weightTemporal: null, weightPerf: null, weightEffort: null, weightFrust: null };
  const saveTlx = async (sessionId) => {
    const res = await tlx('POST', '/result', { participantId: 'zzlab1', sessionId: tlxName[sessionId], language: 'sr', mentalDemand: 40, physicalDemand: 10, temporalDemand: 30, performance: 20, effort: 35, frustration: 15, ...weights, rawTLX: 25, weightedTLX: null, configScores: true, configWeightings: false, durationTotalSec: 40, durationScalesSec: 40, durationComparisonsSec: null });
    ok(res.status === 201, `NASA-TLX saved (${sessionId}) ${JSON.stringify(res.json)}`);
  };
  const reviewOnce = async (reviewMode) => {
    const s = await review('POST', '/study/start-review', { participantId: 'zzlab1', reviewMode, lang: 'sr', linkToken });
    ok(s.status === 200, 'start-review ' + s.status + ' ' + JSON.stringify(s.json).slice(0, 200));
    const id = s.json.sessionId;
    await review('POST', `/session/${id}/activity-log`, { eventType: 'FileSelected', detail: 'x.cs', startedAt: new Date().toISOString() });
    const d = await review('POST', `/session/${id}/decision`, { decision: 'Accepted', comment: 'probni komentar' });
    ok(d.status === 200, 'decision ' + d.status);
    await call('http://localhost:5000/api', 'DELETE', `/session/${id}`);
  };
  await reviewOnce('Report'); // introduction
  await saveTlx(1);
  r = await tlx('POST', '/session-finished', { participantId: 'zzlab1', sessionId: 1 });
  ok(r.status === 200, 'introduction finished ' + JSON.stringify(r.json));

  r = await lab('POST', `${base}/review-sessions/${sid}/open`, {});
  ok(r.status === 200, 'open session 1 ' + JSON.stringify(r.json));
  for (const phase of ['EYES_CLOSED', 'EYES_OPEN', 'REST', 'READING', 'TYPING']) {
    const a = await review('POST', '/study/baseline/phase', { participantId: 'zzlab1', phase, action: 'start', linkToken });
    ok(a.status === 200, `setup ${phase} start ${a.status} ${JSON.stringify(a.json).slice(0, 150)}`);
    await sleep(57_000);
    const b = await review('POST', '/study/baseline/phase', { participantId: 'zzlab1', phase, action: 'end', typedChars: phase === 'TYPING' ? 90 : null, linkToken });
    ok(b.status === 200, `setup ${phase} end ${b.status}`);
  }
  await review('POST', '/study/baseline/complete', { participantId: 'zzlab1', linkToken });
  r = await lab('POST', `${base}/review-sessions/${sid}/release`, {});
  ok(r.status === 200, 'release ' + JSON.stringify(r.json));
  await reviewOnce(mode);
  await saveTlx(sid);
  const answers = { v: 2, q1: 4, q2: 4, q4_prior: 3, q6: 4, q4_main: 'prior', ...(sid === 3 || sid === 4 ? { q4_docs: 4 } : {}), ...(sid === 2 || sid === 4 ? { q4_ai: 3 } : {}) };
  r = await tlx('POST', '/post-session-response', { participantId: 'zzlab1', sessionId: sid, language: 'sr', answers });
  ok(r.status === 201, 'post-session questionnaire ' + JSON.stringify(r.json));
  r = await tlx('POST', '/session-finished', { participantId: 'zzlab1', sessionId: sid });
  ok(r.status === 200, 'session 1 finished ' + JSON.stringify(r.json));
  for (let i = 0; i < 40; i++) { // the recorder uploads the CSV by itself after the pause
    if (q(LAB, `SELECT count(*) FROM "EegRecording" e JOIN "Participant" p ON p."Guid" = e."ParticipantGuid" WHERE p."ParticipantId" = 'zzlab1'`) !== '0') break;
    await sleep(3000);
  }
  const eeg = q(LAB, `SELECT "SessionId" || '|' || "RowCount" || '|' || "Source" FROM "EegRecording" WHERE "ParticipantId" = 'zzlab1'`);
  ok(eeg.startsWith(sid + '|'), 'EEG recording arrived in the lab: ' + eeg);

  console.log('5. meanwhile online, then push');
  // things done online while the lab was running must survive the push
  q(SIM, `UPDATE "Participant" SET "Email" = 'changed@example.test' WHERE "ParticipantId" = 'zzlab1';
    UPDATE "ParticipantSession" SET "Notes" = 'napisano online' WHERE "ParticipantId" = 'zzlab1' AND "SessionId" = ${sid};
    UPDATE "Participant" SET "ConsentGivenAt" = NOW() WHERE "ParticipantId" = 'zzlab2'`);
  st = (await lab('GET', '/lab-sync')).json;
  console.log('   pending:', JSON.stringify(st.pending.participants));
  ok(st.pending.participants.length === 1 && st.pending.participants[0].participantId === 'zzlab1', 'pending only for the participant who was in the lab');
  r = await lab('POST', `/lab-sync/pull/${RID}`, {});
  ok(r.status === 409 && r.json.error === 'UNPUSHED', 'pull refused before push: ' + r.status);
  r = await lab('POST', '/lab-sync/push', {});
  ok(r.status === 200 && r.json.pushed > 0 && r.json.skipped.length === 0, 'push ' + r.status + ' ' + JSON.stringify(r.json).slice(0, 300));

  const same = (label, sql) => { const a = q(LAB, sql), b = q(SIM, sql); ok(a === b && a !== '', `${label} online equals lab (${a.slice(0, 80)} / ${b.slice(0, 80)})`); };
  const who = `"ParticipantId" = 'zzlab1'`;
  same('sessions', `SELECT string_agg(concat_ws(':', "SessionId", "IsFinished", "OpenedAt", "BaselineDoneAt", "ReviewReleasedAt", "FinishedAt", "PrConfigId"), ',' ORDER BY "SessionId") FROM "ParticipantSession" WHERE ${who}`);
  same('setup phases', `SELECT string_agg(concat_ws(':', "Phase", "StartedAt", "EndedAt", "TypedChars"), ',' ORDER BY "StartedAt") FROM "SessionBaselinePhase" WHERE ${who}`);
  same('decisions', `SELECT string_agg(concat_ws(':', "SessionId", "ReviewMode", "Decision", "Comment", "DecidedAt"), ',' ORDER BY "SessionId") FROM "ReviewDecision" WHERE ${who}`);
  same('NASA-TLX', `SELECT string_agg(concat_ws(':', "SessionId", "RawTLX"), ',' ORDER BY "SessionId") FROM "TlxResult" WHERE ${who}`);
  same('post-session', `SELECT string_agg(concat_ws(':', "SessionId", "Answers"::text), ',') FROM "PostSessionResponse" WHERE ${who}`);
  same('activity log', `SELECT string_agg(concat_ws(':', "SessionId", md5("RawCsv")), ',' ORDER BY "SessionId") FROM "ActivityLog" WHERE ${who}`);
  same('EEG', `SELECT string_agg(concat_ws(':', "SessionId", "RowCount", md5("RawCsv"), "Sha256"), ',') FROM "EegRecording" WHERE ${who}`);
  ok(q(SIM, `SELECT "Email" FROM "Participant" WHERE ${who}`) === 'changed@example.test', 'online change of the participant kept');
  ok(q(SIM, `SELECT "Notes" FROM "ParticipantSession" WHERE ${who} AND "SessionId" = ${sid}`) === 'napisano online', 'online note on the same session row kept');
  ok(q(SIM, `SELECT "ConsentGivenAt" IS NOT NULL FROM "Participant" WHERE "ParticipantId" = 'zzlab2'`) === 't', 'the other participant untouched');
  ok(q(SIM, real) === realBefore, 'the earlier participant is untouched online');

  st = (await lab('GET', '/lab-sync')).json;
  ok(st.pending.total === 0, 'nothing left to push: ' + JSON.stringify(st.pending));
  r = await lab('POST', '/lab-sync/push', {});
  ok(r.status === 200 && r.json.pushed === 0, 'second push does nothing');
  r = await lab('POST', `/lab-sync/pull/${RID}`, {});
  ok(r.status === 200 && r.json.participants === 3, 'pull after push ' + JSON.stringify(r.json));
  st = (await lab('GET', '/lab-sync')).json;
  ok(st.pending.total === 0, 'clean after the second pull');
  ok(q(LAB, `SELECT "Email" FROM "Participant" WHERE ${who}`) === 'changed@example.test', 'the second pull brought the online change');
  ok(q(LAB, `SELECT count(*) FROM "EmailOutbox"`) === '0', 'no mail queue in the lab database');
} finally {
  sim.kill();
  if (!process.argv.includes('--keep')) {
    spawnSync(process.execPath, ['scripts/lab.mjs', 'stop'], { cwd: ADMIN });
    q('postgres', `DROP DATABASE IF EXISTS ${SIM} WITH (FORCE)`);
    q('postgres', `DROP DATABASE IF EXISTS ${LAB} WITH (FORCE)`);
  }
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
