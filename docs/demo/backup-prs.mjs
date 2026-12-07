// Saves the current title, body and branch SHA of the candidate PRs (#5 to #14) to docs/demo/pr-backup/ (read-only against GitHub).
//   node backup-prs.mjs
// The GitHub token is read from the local DB (never printed).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { psql } from './dry-run-helpers.mjs';

const OWNER = 'beyondai-researchgroup';
const REPO = 'TokenPaymentSystemSolution';
const token = psql(`SELECT "GitHubToken" FROM "ResearchPrConfig" WHERE "GitHubOwner" = '${OWNER}' AND "GitHubRepo" = '${REPO}' AND COALESCE("GitHubToken", '') <> '' ORDER BY "Id" DESC LIMIT 1`);
if (!token) throw new Error('No token found');
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'pr-backup');
fs.mkdirSync(dir, { recursive: true });
const gh = async (p) => {
  const r = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/${p}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'beyondai-backup' } });
  if (!r.ok) throw new Error(`${p} -> ${r.status}`);
  return r.json();
};
const summary = [];
for (let n = 5; n <= 14; n++) {
  const pr = await gh(`pulls/${n}`);
  fs.writeFileSync(path.join(dir, `pr-${n}.json`), JSON.stringify({ number: n, title: pr.title, body: pr.body, head: pr.head.ref, headSha: pr.head.sha, base: pr.base.ref, savedAt: new Date().toISOString() }, null, 2), 'utf8');
  summary.push(`PR-${n} ${pr.head.ref} ${pr.head.sha.slice(0, 10)} body ${String(pr.body ?? '').length} chars`);
}
console.log(summary.join('\n'));
