// Seeds the live-demo research through the admin REST API (local only).
//
//   GH_TOKEN=<github token for the demo repo> node seed-demo.mjs [--name "BeyondAI - Demo research"] [--email x@y] [--participant demo01]
//
// Needs the admin API on :4312 (ADMIN_API) and the admin repo's .env.local for JWT_SECRET (a superadmin token is signed locally, the
// same way the earlier verification scripts did). The participant is imported but NOT started: the protocol is started live from the
// admin portal ("Pokreni protokol"), which sends the first e-mail.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { POST_EXPERIMENT_QUESTIONNAIRE, postExperimentStep } from './post-experiment.mjs';
import { DEMOGRAPHIC_QUESTIONS } from './demographic-demo.mjs';

const ADMIN_REPO = process.env.ADMIN_REPO ?? 'C:/Users/Andrej/Documents/admin-dashboard-andrejkatin';
const API = process.env.ADMIN_API ?? 'http://localhost:4312/api/admin';
const MEDIA = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), 'media');
const VIDEO_URL = process.env.DEMO_VIDEO_URL ?? 'http://localhost:4390/code-review-tutorial.mp4';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const NAME = arg('name', 'BeyondAI - Demo research');
const EMAIL = arg('email', 'beyondai.researchgroup@gmail.com');
const PID = arg('participant', 'demo01');
const PR_A = Number(arg('pr-a', 5)); // session 1 (Hybrid)
const PR_B = Number(arg('pr-b', 9)); // session 2 (AI)
const GH_TOKEN = process.env.GH_TOKEN;
if (!GH_TOKEN) throw new Error('Set GH_TOKEN (the GitHub token of the demo repository).');

// JWT_SECRET from the admin repo's .env.local
const env = Object.fromEntries(fs.readFileSync(path.join(ADMIN_REPO, '.env.local'), 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const jwt = createRequire(path.join(ADMIN_REPO, 'package.json'))('jsonwebtoken');
const token = jwt.sign({ sub: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researchRoles: {} }, env.JWT_SECRET, { expiresIn: '6h' });

async function call(method, url, body, { raw = false } = {}) {
  const res = await fetch(API + url, { method, headers: { Authorization: 'Bearer ' + token, ...(body && !raw ? { 'Content-Type': 'application/json' } : {}) }, body: raw ? body : body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${typeof json === 'string' ? json.slice(0, 300) : JSON.stringify(json)}`);
  return json;
}

const dayStr = (offset) => { const d = new Date(Date.now() + offset * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// 1. research (PROTOCOL, created complete)
const created = await call('POST', '/researches', { name: NAME, flowMode: 'PROTOCOL', description: 'Demonstration of the complete participant journey.', university: 'University of Novi Sad', city: 'Novi Sad', country: 'Serbia' });
const rid = created.id ?? created.researchId ?? created.research?.id;
console.log('research', rid);

// the sender name / study name shown in the e-mails
const sc = await call('GET', `/study-config/${rid}`);
await call('PUT', `/study-config/${rid}`, { ...sc, studyDisplayName: NAME, emailSenderName: 'BeyondAI Research Group' });

// 2. group + the two PRs
await call('PUT', `/research-design/${rid}`, { design: { assignmentMode: 'MANUAL' }, groups: [{ name: 'Demo', weight: 1, isControl: false }], variables: [], tasks: [] });
const design = await call('GET', `/research-design/${rid}`);
const groupId = (design.groups ?? design.document?.groups).find((g) => g.name === 'Demo').id;
const mkPr = (label, n) => call('POST', `/researches/${rid}/pr-configs`, { label, owner: 'beyondai-researchgroup', repo: 'TokenPaymentSystemSolution', prNumber: n, token: GH_TOKEN, isIntro: false });
const prA = await mkPr(`PR-${PR_A} (Sesija 1)`, PR_A);
const prB = await mkPr(`PR-${PR_B} (Sesija 2)`, PR_B);
// the simple PR of the Intro tutorial (the first thing the participant does inside the first session)
await call('POST', `/researches/${rid}/pr-configs`, { label: 'PR-2 (Intro)', owner: 'beyondai-researchgroup', repo: 'TokenPaymentSystemSolution', prNumber: 2, token: GH_TOKEN, isIntro: true });
const idOf = (x) => x.id ?? x.prConfig?.id ?? x.config?.id;
console.log('pr configs', idOf(prA), idOf(prB), 'group', groupId);

// 3. protocol
const sr = (s) => s; // texts are written in Serbian (ekavica) and English
const steps = [
  { stepType: 'CONSENT', titleSr: 'Informisani pristanak', titleEn: 'Informed consent', delivery: 'AUTO' },
  { stepType: 'SLOT_BOOKING', titleSr: 'Zakazivanje Sesije 1', titleEn: 'Booking of Session 1', delivery: 'AUTO',
    config: { distribution: 'PERSONAL', allowCancel: true, cancelDeadlineHours: 1 },
    emailMessageSr: 'Hvala Vam na pristanku! Sledeći korak je izbor termina za prvu sesiju. Izaberite termin koji Vam odgovara.',
    emailMessageEn: 'Thank you for your consent! The next step is choosing a time for the first session. Pick the time that suits you.' },
  // (2026-12) The online introduction (video + PDF + a standalone NASA-TLX) is gone: the Intro is a tutorial session inside the laboratory step.
  // The research uses the progress page, so the participant gets only the consent mail and one message with a button to their page of steps.
  ...(process.env.DEMO_ONLINE_INTRO === '1' ? [{ stepType: 'MATERIAL', titleSr: 'Uvodni materijal', titleEn: 'Introduction material', delivery: 'AUTO',
    config: { videoUrl: VIDEO_URL, requireVideoEnd: false, introSr: 'Pogledajte kratak video i pročitajte PDF uputstvo o aplikaciji za pregled koda.', introEn: 'Watch the short video and read the PDF guide to the code review application.', bundleWithNext: true },
    emailMessageSr: 'Pre prve sesije pogledajte uvodni materijal: kratak video i PDF uputstvo o aplikaciji za pregled koda. Sve se nalazi na jednoj stranici.',
    emailMessageEn: 'Before the first session, go through the introduction material: a short video and a PDF guide to the code review application. Everything is on one page.' },
  { stepType: 'NASA_TLX', titleSr: 'NASA-TLX skala (Intro sesija)', titleEn: 'NASA-TLX scale (Intro session)', delivery: 'AUTO', config: { bundleWithNext: true },
    emailMessageSr: 'Ukoliko Vam je sve jasno, neophodno je da popunite NASA-TLX skalu za uvodni segment.\nNapomena: NASA-TLX skalu na ovom mestu popunjavate samo za Intro sesiju.',
    emailMessageEn: 'If everything is clear, you need to fill in the NASA-TLX scale for the introduction segment.\nNote: here you fill in the NASA-TLX scale only for the Intro session.' }] : []),
  { stepType: 'DEMOGRAPHIC', titleSr: 'Demografski upitnik', titleEn: 'Demographic questionnaire', delivery: 'AUTO', config: { optional: true, bundleWithNext: true },
    emailMessageSr: 'Pored toga popunite i tri kratka upitnika. Oni nisu uslov za nastavak, ali moraju biti popunjeni pre početka sesije.',
    emailMessageEn: 'In addition, please fill in three short questionnaires. They do not hold up the next step, but they must be completed before the session starts.' },
  { stepType: 'REI40', titleSr: 'Upitnik 1', titleEn: 'Questionnaire 1', delivery: 'AUTO', config: { optional: true, bundleWithNext: true, sectionWithPrev: true } },
  { stepType: 'BIGFIVE', titleSr: 'Upitnik 2', titleEn: 'Questionnaire 2', delivery: 'AUTO', config: { optional: true, sectionWithPrev: true } },
  { stepType: 'EXPERIMENT', titleSr: 'Eksperimentalne sesije', titleEn: 'Experimental sessions', delivery: 'AUTO',
    config: { taskKind: 'CODE_REVIEW', labIntro: true, minGapMinutes: 0, baseline: true,
      sequenceByGroup: [{ groupId, sessions: [{ mode: 'HYBRID', prConfigId: idOf(prA) }, { mode: 'REPORT', prConfigId: idOf(prB) }] }] },
    emailMessageSr: 'Hvala! Sledi Sesija 1. Otvorite aplikaciju pomoću dugmeta ispod i sačekajte na početnom ekranu. Istraživač će pokrenuti merenje, a zatim Vas pustiti na zadatak.',
    emailMessageEn: 'Thank you! Session 1 comes next. Open the application with the button below and wait on the start screen. The researcher will start the measurement and then let you begin the task.' },
];
const postQ = await call('POST', `/questionnaires/${rid}`, POST_EXPERIMENT_QUESTIONNAIRE);
steps.push(postExperimentStep(postQ.id));
await call('PUT', `/protocol/${rid}`, { steps });
const proto = await call('GET', `/protocol/${rid}`);
const idByTitle = Object.fromEntries(proto.steps.map((s) => [s.titleEn, s.id]));
const bookingFirst = proto.steps.find((s) => s.stepType === 'SLOT_BOOKING' && !s.config.afterReviewSession).id;
const materialId = idByTitle['Introduction material'];

// 4. the PDF of the introduction material (only when the online introduction is switched on)
if (materialId) {
  const pdf = fs.readFileSync(path.join(MEDIA, 'code-review-tutorial.pdf'));
  const form = new FormData();
  form.append('file', new Blob([pdf], { type: 'application/pdf' }), 'code-review-tutorial.pdf');
  await call('PUT', `/protocol/${rid}/steps/${materialId}/pdf`, form, { raw: true });
}

// 5. booking slots: Session 1 today 18:00, 19:00, 20:00 (60 min each). Session 2 is not booked through the platform (agreed by word of mouth).
const common = { title: 'Sesija', durationMinutes: 60, gapMinutes: 0, capacity: 1, kind: 'IN_PERSON', location: 'Laboratorija ITC 03' };
await call('POST', `/booking/${rid}/steps/${bookingFirst}/slots`, { ...common, mode: 'range', title: 'Sesija 1', dates: [dayStr(0)], from: '18:00', to: '21:00' });

// 6. the participant (imported, not started)
const imp = await call('POST', '/participants/import', { researchId: rid, participants: [{ participantId: PID, email: EMAIL, language: 'sr', group: 'Demo' }], tasks: [] });
console.log('import', JSON.stringify(imp).slice(0, 300));

// 7. EEG device, and the consent text of the pilot research (copied, so the demo shows the real wording). The demographic questionnaire is the revised one
//    (demographic-demo.mjs: conditional questions), not a copy of the pilot's.
const sc2 = await call('GET', `/study-config/${rid}`);
// shortened NASA-TLX (scales only, no weightings) and the participant's own progress page
await call('PUT', `/study-config/${rid}`, { ...sc2, usesEeg: true, eegDeviceType: 'Emotiv Insight 5', tlxCalculateScores: true, tlxIncludeWeightings: false, useProgressPortal: true });
const copySql = `
DELETE FROM "ConsentSection" WHERE "ResearchId" = ${rid};
INSERT INTO "ConsentSection" ("ResearchId","SortOrder","TitleSr","TitleEn","BodySr","BodyEn") SELECT ${rid}, "SortOrder", "TitleSr", "TitleEn", "BodySr", "BodyEn" FROM "ConsentSection" WHERE "ResearchId" = 90 ORDER BY "SortOrder";
UPDATE "Research" SET "ConsentCheckboxTextSr" = (SELECT "ConsentCheckboxTextSr" FROM "Research" WHERE "Id" = 90), "ConsentCheckboxTextEn" = (SELECT "ConsentCheckboxTextEn" FROM "Research" WHERE "Id" = 90) WHERE "Id" = ${rid};`;
const { execFileSync } = await import('node:child_process');
execFileSync('docker', ['exec', '-i', 'beyondai-protocol-pg', 'psql', '-U', 'postgres', '-d', 'beyondai_dev', '-v', 'ON_ERROR_STOP=1'], { input: copySql, encoding: 'utf8' });
await call('PUT', `/demographic-questions/${rid}`, { questions: DEMOGRAPHIC_QUESTIONS });

console.log(JSON.stringify({ researchId: rid, participantId: PID, email: EMAIL, groupId, steps: Object.fromEntries(proto.steps.map((s) => [s.titleEn, s.id])) }, null, 2));
