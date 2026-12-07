// Applies the post-demo changes to the live demo research (local only): no online Intro (video + standalone NASA-TLX), a tutorial Intro
// session inside the laboratory step, a skraćena NASA-TLX scale (no weightings), and the participant's own progress page.
//   node apply-post-demo.mjs [--research 343]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const ADMIN_REPO = process.env.ADMIN_REPO ?? 'C:/Users/Andrej/Documents/admin-dashboard-andrejkatin';
const API = process.env.ADMIN_API ?? 'http://localhost:4312/api/admin';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const RID = Number(arg('research', 343));

const env = Object.fromEntries(fs.readFileSync(path.join(ADMIN_REPO, '.env.local'), 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const jwt = createRequire(path.join(ADMIN_REPO, 'package.json'))('jsonwebtoken');
const token = jwt.sign({ sub: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researchRoles: {} }, env.JWT_SECRET, { expiresIn: '2h' });
async function call(method, url, body) {
  const res = await fetch(API + url, { method, headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
  if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${typeof json === 'string' ? json.slice(0, 300) : JSON.stringify(json)}`);
  return json;
}

// 1. the introductory PR: the simple one used for the tutorial (PR #2 of the pilot's research, copied without printing the token)
const sql = `
INSERT INTO "ResearchPrConfig" ("ResearchId","GitHubOwner","GitHubRepo","GitHubPrNumber","GitHubToken","IsActive","Label","IsIntro")
SELECT ${RID}, "GitHubOwner","GitHubRepo","GitHubPrNumber","GitHubToken", FALSE, 'PR-2 (Intro)', TRUE
FROM "ResearchPrConfig" WHERE "ResearchId" = 90 AND "IsIntro" = TRUE
  AND NOT EXISTS (SELECT 1 FROM "ResearchPrConfig" WHERE "ResearchId" = ${RID} AND "IsIntro" = TRUE)
LIMIT 1;
SELECT COUNT(*) AS intro_prs FROM "ResearchPrConfig" WHERE "ResearchId" = ${RID} AND "IsIntro" = TRUE;`;
console.log(execFileSync('docker', ['exec', '-i', 'beyondai-protocol-pg', 'psql', '-U', 'postgres', '-d', 'beyondai_dev', '-v', 'ON_ERROR_STOP=1', '-t'], { input: sql, encoding: 'utf8' }).trim());

// 2. protocol: drop the online introduction (material + standalone TLX), tutorial inside the lab step, one item for the sessions
const proto = await call('GET', `/protocol/${RID}`);
const steps = proto.steps
  .filter((s) => s.stepType !== 'MATERIAL' && s.stepType !== 'NASA_TLX')
  .map((s) => {
    const { id, ...rest } = s;
    if (s.stepType === 'EXPERIMENT' && s.config?.labMode) {
      return { ...rest, titleSr: 'Eksperimentalne sesije', titleEn: 'Experimental sessions', config: { ...s.config, labIntro: true } };
    }
    if (s.stepType === 'DEMOGRAPHIC') {
      // The remaining questionnaires travel as three optional items; their e-mail text is no longer used (the participant opens them on the page).
      return { ...rest, config: { ...s.config, bundleWithNext: true } };
    }
    return rest;
  });
await call('PUT', `/protocol/${RID}`, { steps });
const after = await call('GET', `/protocol/${RID}`);
console.log('steps:', after.steps.map((s) => `${s.stepType}${s.config?.labIntro ? '(+intro)' : ''}`).join(' > '));

// 3. configuration: shortened NASA-TLX (no weightings) and the progress page
const sc = await call('GET', `/study-config/${RID}`);
await call('PUT', `/study-config/${RID}`, { ...sc, tlxCalculateScores: true, tlxIncludeWeightings: false, useProgressPortal: true });
const sc2 = await call('GET', `/study-config/${RID}`);
console.log('tlxIncludeWeightings:', sc2.tlxIncludeWeightings, 'useProgressPortal:', sc2.useProgressPortal);
