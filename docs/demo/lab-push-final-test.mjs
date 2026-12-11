// Lab push must not replace a step that was completed online (a step skipped in the lab may be filled in online in the meantime).
// Runs on two throwaway local copies of the lab database, never on Neon.   node lab-push-final-test.mjs
import { spawnSync } from 'node:child_process';
import { pushChanges, labStatus } from 'file:///C:/Users/Andrej/Documents/admin-dashboard-andrejkatin/server/lab-sync/sync.mjs';

const PG = 'beyondai-protocol-pg';
const ONLINE = 'zz_push_online', LAB = 'zz_push_lab';
const url = (db) => `postgresql://postgres:postgres@127.0.0.1:5434/${db}`;

function sh(script) {
  const r = spawnSync('docker', ['exec', PG, 'sh', '-c', script], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(r.stderr);
}
function q(db, sql) {
  const r = spawnSync('docker', ['exec', PG, 'psql', '-U', 'postgres', '-d', db, '-At', '-F', '|', '-v', 'ON_ERROR_STOP=1', '-c', sql], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout.trim();
}

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const drop = () => [ONLINE, LAB].forEach((db) => q('postgres', `DROP DATABASE IF EXISTS ${db} WITH (FORCE)`));

try {
  drop();
  for (const db of [ONLINE, LAB]) {
    q('postgres', `CREATE DATABASE ${db}`);
    sh(`pg_dump -U postgres beyondai_lab | psql -U postgres -d ${db} -q -o /dev/null -v ON_ERROR_STOP=1`);
  }
  const cfg = { remote: url(ONLINE), local: url(LAB) };
  const start = (await labStatus(cfg)).pending.total;
  ok(start === 0, `the lab database has unpushed changes (${start}), push or pull first`);

  // Three finished steps of one participant, as if they had still been waiting when the lab pulled.
  const ids = q(LAB, `SELECT "Id" FROM "ParticipantProtocolStep" WHERE "Status" = 'COMPLETED' ORDER BY "Id" LIMIT 3`).split(/\s+/).map(Number);
  ok(ids.length === 3, 'three finished steps to work with');
  const [filledOnline, notFilled, finishedInLab] = ids;
  q(LAB, `DELETE FROM "_LabBaseline" b USING "ParticipantProtocolStep" t WHERE b.tbl = 'ParticipantProtocolStep' AND t."Id" IN (${ids}) AND b.key = jsonb_build_array(t."ParticipantGuid", t."StepId")::text`);
  q(LAB, `UPDATE "ParticipantProtocolStep" SET "Status" = 'SKIPPED', "CompletedAt" = NULL, "CompletedBy" = NULL WHERE "Id" IN (${filledOnline}, ${notFilled})`);
  q(ONLINE, `UPDATE "ParticipantProtocolStep" SET "Status" = 'SENT', "CompletedAt" = NULL, "CompletedBy" = NULL WHERE "Id" IN (${notFilled}, ${finishedInLab})`);
  const row = (db, id) => q(db, `SELECT to_jsonb(t)::text FROM "ParticipantProtocolStep" t WHERE "Id" = ${id}`);
  const status = (id) => q(ONLINE, `SELECT "Status" FROM "ParticipantProtocolStep" WHERE "Id" = ${id}`);
  const before = row(ONLINE, filledOnline);

  const result = await pushChanges(cfg);
  ok(result.ok && result.skipped.length === 0, 'push ' + JSON.stringify(result));
  ok(row(ONLINE, filledOnline) === before, 'a step completed online is left exactly as it was');
  ok(status(notFilled) === 'SKIPPED', 'a step skipped in the lab and still open online becomes skipped');
  ok(status(finishedInLab) === 'COMPLETED', 'a step finished in the lab becomes completed online');
  ok((await labStatus(cfg)).pending.total === 0, 'nothing left to push');
} finally {
  drop();
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
