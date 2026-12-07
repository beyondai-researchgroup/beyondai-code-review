// API test of the "every combination, no repetition" lab design (Config.sequencePool) against the real admin API, local dev DB.
// Needs the fake mail relay on 4399.  ADMIN_API=http://localhost:4412 node pool-test.mjs
import { admin, psql, purgeParticipant } from './dry-run-helpers.mjs';

let okN = 0, badN = 0;
const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : x); };
let rid;
try {
  const made = await admin('POST', '/researches', { name: 'ZZ pool test', flowMode: 'PROTOCOL', description: 'throwaway', university: 'UNS', city: 'Novi Sad', country: 'Serbia' });
  rid = made.json.id;
  const prs = [];
  for (let n = 5; n <= 14; n++) prs.push(Number(psql(`INSERT INTO "ResearchPrConfig" ("ResearchId","GitHubOwner","GitHubRepo","GitHubPrNumber","GitHubToken","IsActive","Label","IsIntro") VALUES (${rid},'o','r',${n},'x',FALSE,'PR-${n}',FALSE) RETURNING "Id"`).split('\n')[0]));
  psql(`INSERT INTO "ResearchPrConfig" ("ResearchId","GitHubOwner","GitHubRepo","GitHubPrNumber","GitHubToken","IsActive","Label","IsIntro") VALUES (${rid},'o','r',2,'x',FALSE,'Intro',TRUE)`);
  const step = (config) => ({ stepType: 'EXPERIMENT', titleSr: 'Lab', titleEn: 'Lab', config: { taskKind: 'CODE_REVIEW', labMode: true, minGapMinutes: 0, baseline: false, labIntro: true, ...config }, delivery: 'AUTO' });
  let r = await admin('PUT', `/protocol/${rid}`, { steps: [step({ sequencePool: { prConfigIds: [prs[0]], modes: ['REPORT', 'HYBRID'] } })] });
  check('a pool with one PR is refused', r.status === 400, JSON.stringify(r.json));
  r = await admin('PUT', `/protocol/${rid}`, { steps: [step({ sequencePool: { prConfigIds: prs, modes: ['REPORT', 'REPORT'] } })] });
  check('a pool with the same mode twice is refused', r.status === 400, JSON.stringify(r.json));
  r = await admin('PUT', `/protocol/${rid}`, { steps: [step({ sequencePool: { prConfigIds: [...prs, 999999], modes: ['REPORT', 'HYBRID'] } })] });
  check('an unknown PR in the pool is refused', r.status === 400, JSON.stringify(r.json));
  r = await admin('PUT', `/protocol/${rid}`, { steps: [step({ sequencePool: { prConfigIds: prs, modes: ['REPORT', 'HYBRID'] } })] });
  check('the pool step saves', r.status === 200, JSON.stringify(r.json));
  let proto = (await admin('GET', `/protocol/${rid}`)).json.steps;
  check('the pool is stored, with no group sequences', proto[0].config.sequencePool.prConfigIds.length === 10 && !proto[0].config.sequenceByGroup, JSON.stringify(proto[0].config));

  const ids = Array.from({ length: 24 }, (_, i) => 'pool' + String(i + 1).padStart(2, '0'));
  await admin('POST', '/participants/import', { researchId: rid, participants: ids.map((p) => ({ participantId: p, email: p + '@example.test', language: 'sr' })), tasks: [] });
  let matrix = (await admin('GET', `/protocol-progress/${rid}/participants`)).json;
  check('before the start the assignment is "drawn when started"', matrix.participants.every((p) => p.review?.reason === 'NOT_DRAWN'), JSON.stringify(matrix.participants[0].review));
  r = await admin('POST', `/protocol-progress/${rid}/participants/${ids[0]}/start`);
  check('one participant starts', r.status === 200 && r.json.ok === true, JSON.stringify(r.json));
  r = await admin('POST', `/protocol-progress/${rid}/start-all`);
  check('the rest start together', r.status === 200 && r.json.failed.length === 0, JSON.stringify(r.json));

  const read = () => psql(`SELECT p."ParticipantId", string_agg(s."SessionId" || ':' || COALESCE(s."PrConfigId"::text,'-'), ',' ORDER BY s."SequenceOrder")
    FROM "Participant" p JOIN "ParticipantSession" s ON s."ParticipantGuid" = p."Guid" WHERE p."ResearchId" = ${rid} GROUP BY 1 ORDER BY 1`).split('\n').map((l) => l.split('|'));
  const rows = read();
  const combos = rows.map(([, s]) => s.split(',').slice(1));
  check('everybody has the intro and two sessions', rows.length === 24 && rows.every(([, s]) => s.startsWith('1:-,') && s.split(',').length === 3), JSON.stringify(rows.slice(0, 3)));
  check('each has one Report and one AI-mode session with two different PRs', combos.every(([a, b]) => [a.split(':')[0], b.split(':')[0]].sort().join() === '3,4' && a.split(':')[1] !== b.split(':')[1]), JSON.stringify(combos.slice(0, 5)));
  check('no combination repeats', new Set(combos.map((c) => c.join('/'))).size === 24);
  const count = new Map(prs.map((p) => [String(p), 0]));
  for (const c of combos) for (const x of c) count.set(x.split(':')[1], count.get(x.split(':')[1]) + 1);
  const values = [...count.values()];
  check('the PRs are evenly used (24 people: 48 reviews, 4 or 5 each)', Math.min(...values) >= 4 && Math.max(...values) <= 5, values.join());
  matrix = (await admin('GET', `/protocol-progress/${rid}/participants`)).json;
  check('the researcher sees PR and mode of both sessions in the list', matrix.participants.every((p) => p.review?.sessions?.length === 2 && p.review.sessions.every((s) => /^PR-\d+$/.test(s.prLabel))), JSON.stringify(matrix.participants[0].review));
  const before = JSON.stringify(rows);
  await admin('POST', `/protocol-progress/${rid}/participants/${ids[0]}/start`);
  await admin('POST', `/protocol-progress/${rid}/start-all`);
  check('starting again does not draw again', JSON.stringify(read()) === before);
  const tl = (await admin('GET', `/protocol-progress/${rid}/participants/${ids[1]}`)).json;
  r = await admin('POST', `/protocol-progress/${rid}/participants/${ids[1]}/review-sessions/1/open`);
  check('the introduction opens in the lab', r.status === 200 && r.json.ok !== false, JSON.stringify(r.json));
  psql(`UPDATE "ParticipantSession" SET "IsFinished" = TRUE, "FinishedAt" = NOW() WHERE "SequenceOrder" = 0 AND "ParticipantId" = '${ids[1]}' AND "ResearchId" = ${rid}`);
  const first = tl.lab?.sessions?.find((s) => s.order === 1);
  r = await admin('POST', `/protocol-progress/${rid}/participants/${ids[1]}/review-sessions/${first?.sessionId}/open`);
  check('then the first session opens', r.status === 200 && r.json.ok !== false, JSON.stringify(r.json));

  proto = (await admin('GET', `/protocol/${rid}`)).json.steps;
  r = await admin('PUT', `/protocol/${rid}`, { steps: proto });
  check('the started protocol saves unchanged', r.status === 200, JSON.stringify(r.json));
  r = await admin('PUT', `/protocol/${rid}`, { steps: [{ ...proto[0], config: { ...proto[0].config, sequencePool: { prConfigIds: prs.slice(0, 5), modes: ['REPORT', 'HYBRID'] } } }] });
  check('the pool cannot change once somebody has started', r.status === 409 && r.json.error === 'PROTOCOL_LOCKED', JSON.stringify(r.json));
} finally {
  if (rid) {
    for (const pid of psql(`SELECT "ParticipantId" FROM "Participant" WHERE "ResearchId" = ${rid}`).split('\n').filter(Boolean)) purgeParticipant(rid, pid);
    for (const t of ['EmailOutbox', 'ResearchProtocolStep', 'ResearchPrConfig']) psql(`DELETE FROM "${t}" WHERE "ResearchId" = ${rid}`);
    try { psql(`DELETE FROM "Research" WHERE "Id" = ${rid}`); } catch (e) { console.log('could not remove research', rid, String(e.message).slice(0, 200)); }
  }
}
console.log(`\n${okN} passed, ${badN} failed`);
process.exit(badN ? 1 : 0);
