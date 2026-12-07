// Seeds the "reference reviewer" research through the admin REST API (local only).
//
//   node seed-reference-reviewer.mjs [--name "Referentni pregled PR-ova"] [--participant owner01] [--prs 5-14] [--pattern RAARRAARRA]
//
// One person (the owner of the reviewed repository) reviews the PRs one after another, each started by themselves, and the platform measures
// the time from the moment a PR is shown to the decision. A PROTOCOL research with a single Code Review step holding a review queue:
// no consent, no questionnaires, no NASA-TLX, no EEG, no timer. The participant is imported and the protocol started, so the personal
// link can be handed over at once; the link is printed at the end.
//
// The GitHub token of the repository is read from an existing PR task of the same repository in the local database (never printed).
// Needs the admin API on :4312. The research is created fresh every run (give --name to keep several).
import { admin, psql } from './dry-run-helpers.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const NAME = arg('name', 'Referentni pregled PR-ova');
const PID = arg('participant', 'owner01');
const [FROM, TO] = arg('prs', '5-14').split('-').map(Number);
// Mode per position: R = Report, A = AI mode (code HYBRID). The default (R A A R R A A R R A) puts one Report and one AI mode into every pair of
// PRs of the same topic (5/6, 7/8, ...) and gives each mode five PRs, so the mode does not follow the A/B variant of a topic.
const PATTERN = arg('pattern', 'RAARRAARRA').toUpperCase();
const OWNER = 'beyondai-researchgroup';
const REPO = 'TokenPaymentSystemSolution';
const APP = process.env.CODE_REVIEW_APP_URL ?? 'http://localhost:4202';

const ok = (r, what) => { if (r.status >= 300) throw new Error(`${what} -> ${r.status} ${JSON.stringify(r.json).slice(0, 300)}`); return r.json; };

const prNumbers = Array.from({ length: TO - FROM + 1 }, (_, i) => FROM + i);
if (PATTERN.length !== prNumbers.length || /[^RA]/.test(PATTERN)) throw new Error(`--pattern needs one R or A for each of the ${prNumbers.length} PRs`);

// GitHub token of the repository, from an existing PR task (the value stays inside this process).
const GH_TOKEN = process.env.GH_TOKEN || psql(`SELECT "GitHubToken" FROM "ResearchPrConfig" WHERE "GitHubOwner" = '${OWNER}' AND "GitHubRepo" = '${REPO}' AND COALESCE("GitHubToken", '') <> '' ORDER BY "Id" DESC LIMIT 1`);
if (!GH_TOKEN) throw new Error('No GitHub token found: set GH_TOKEN.');

// 1. the research (PROTOCOL), without consent and without any instrument
const created = ok(await admin('POST', '/researches', { name: NAME, flowMode: 'PROTOCOL', description: 'One reviewer reviews all PRs; the time to each decision is measured.', university: 'University of Novi Sad', city: 'Novi Sad', country: 'Serbia' }), 'create research');
const rid = created.id ?? created.researchId ?? created.research?.id;
const sc = ok(await admin('GET', `/study-config/${rid}`), 'get study config');
ok(await admin('PUT', `/study-config/${rid}`, {
  ...sc, studyDisplayName: NAME, usesConsentForm: false, usesPsychTests: false, usesTlx: false, usesEeg: false, usesDemographics: false,
  tlxIncludeWeightings: false, timerCodeReviewEnabled: false, useProgressPortal: false,
}), 'put study config');

// 2. one PR task per PR (the token is kept per task, like in every other research)
const prIds = [];
for (const n of prNumbers) {
  const r = ok(await admin('POST', `/researches/${rid}/pr-configs`, { label: `PR-${n}`, owner: OWNER, repo: REPO, prNumber: n, token: GH_TOKEN, isIntro: false }), `pr-config ${n}`);
  prIds.push(r.id ?? r.prConfig?.id ?? r.config?.id);
}

// 3. the protocol: a single Code Review step whose config is the queue
const reviewQueue = prNumbers.map((n, i) => ({ prConfigId: prIds[i], mode: PATTERN[i] === 'R' ? 'REPORT' : 'HYBRID' }));
ok(await admin('PUT', `/protocol/${rid}`, { steps: [{
  stepType: 'EXPERIMENT', titleSr: 'Pregled Pull Request-ova', titleEn: 'Pull Request review', delivery: 'AUTO',
  config: { taskKind: 'CODE_REVIEW', reviewQueue },
}] }), 'put protocol');

// 4. the participant, imported and started (no e-mail: the researcher hands the link over)
ok(await admin('POST', '/participants/import', { researchId: rid, participants: [{ participantId: PID, language: 'sr' }], tasks: [] }), 'import participant');
const start = await admin('POST', `/protocol-progress/${rid}/participants/${PID}/start`, {});
if (start.status >= 300) console.warn('start ->', start.status, JSON.stringify(start.json).slice(0, 200));

// 5. the personal link (the participant keeps one Code Review link for the whole queue); the engine made it when the step became active
const tl = await admin('GET', `/protocol-progress/${rid}/participants/${PID}`);
let url = (tl.json.steps ?? tl.json.timeline?.steps ?? []).find((s) => s.linkUrl)?.linkUrl;
if (!url) {
  const link = ok(await admin('POST', `/participants/${PID}/links/CODE_REVIEW`, { researchId: rid }), 'mint link');
  url = link.url ?? link.link ?? link.linkUrl;
}
console.log(JSON.stringify({ researchId: rid, participantId: PID, queue: reviewQueue.map((q, i) => `${i + 1}. PR-${prNumbers[i]} ${q.mode}`), link: url, appHint: APP }, null, 2));
