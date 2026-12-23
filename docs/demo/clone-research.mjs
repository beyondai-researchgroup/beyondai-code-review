// Copies a PROTOCOL research (default: the demo research 343 of the LOCAL database) into a NEW research, without any participants.
//
//   node clone-research.mjs [--from 343] [--name "BeyondAI - Demo research (kopija)"] [--target local|prod] [--dry]
//
// Everything is created through the admin REST API of the target, so every server-side rule applies (nothing is copied around the API):
//   settings (study config), design with groups and tasks, consent text, demographic questions (with the conditions), questionnaires,
//   PR tasks (the GitHub token is taken from the source research' PR tasks in the local database and never printed), the protocol
//   (the ids inside the step configs are mapped to the new groups, PR tasks and questionnaires) and the booking slots that are still in the future.
// --target prod needs ADMIN_TOKEN (a session token of a superadmin of https://beyondai-admin.vercel.app) in the environment.
// Participants, answers, bookings, EEG files and anything a participant produced are never copied.
import { admin as localAdmin, psql } from './dry-run-helpers.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const flag = (k) => process.argv.includes('--' + k);
const SRC = Number(arg('from', 343));
const NAME = arg('name', 'BeyondAI - Demo research (kopija)');
const TARGET = arg('target', 'local');
const DRY = flag('dry');

const makeApi = (base, token) => async (method, url, body) => {
  const res = await fetch(base + url, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json };
};
let target;
if (TARGET === 'prod') {
  if (!process.env.ADMIN_TOKEN) throw new Error('--target prod needs ADMIN_TOKEN in the environment');
  target = makeApi('https://beyondai-admin.vercel.app/api/admin', process.env.ADMIN_TOKEN);
} else if (TARGET === 'local') {
  target = localAdmin;
} else throw new Error('--target must be local or prod');

const log = (...a) => console.log(...a);
const ok = (r, what) => { if (r.status >= 300) throw new Error(`${what} -> ${r.status} ${JSON.stringify(r.json).slice(0, 400)}`); return r.json; };
const src = async (method, url) => ok(await localAdmin(method, url), `source ${method} ${url}`);
const write = async (method, url, body, what) => { if (DRY) { log('  [dry]', method, url); return {}; } return ok(await target(method, url, body), what ?? `${method} ${url}`); };
const strip = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

// ------------------------------------------------------------------------------------------------------------------ read the source
const srcResearch = await src('GET', `/researches/${SRC}`);
const srcSc = await src('GET', `/study-config/${SRC}`);
if (srcSc.flowMode !== 'PROTOCOL') throw new Error(`Research ${SRC} is not a PROTOCOL research`);
const srcDesign = await src('GET', `/research-design/${SRC}`);
const srcConsent = await src('GET', `/consent-sections/${SRC}`);
const srcDemo = await src('GET', `/demographic-questions/${SRC}`);
const srcQs = (await src('GET', `/questionnaires/${SRC}`)).questionnaires ?? [];
const srcPrs = await src('GET', `/researches/${SRC}/pr-configs`);
const srcProtocol = await src('GET', `/protocol/${SRC}`);
const GH_TOKEN = psql(`SELECT "GitHubToken" FROM "ResearchPrConfig" WHERE "ResearchId" = ${SRC} AND COALESCE("GitHubToken",'') <> '' ORDER BY "Id" DESC LIMIT 1`);
if (srcPrs.length && !GH_TOKEN) throw new Error('No GitHub token on the source PR tasks');
log(`Source ${SRC}: "${srcResearch.name}", ${srcProtocol.steps.length} protocol steps, ${srcDesign.groups.length} group(s), ${srcPrs.length} PR task(s), ${srcQs.length} questionnaire(s) -> target ${TARGET}${DRY ? ' (dry run)' : ''}`);

// ------------------------------------------------------------------------------------------------------------------ 1. the research
const created = await write('POST', '/researches', {
  name: NAME, flowMode: 'PROTOCOL', description: srcResearch.description ?? '', university: srcResearch.university ?? '', city: srcResearch.city ?? '', country: srcResearch.country ?? '',
}, 'create research');
const rid = created.id ?? created.researchId ?? created.research?.id ?? 0;
log('1. research created:', rid);

// ------------------------------------------------------------------------------------------------------------------ 2. settings
const scBody = { ...srcSc, studyDisplayName: srcSc.studyDisplayName };
await write('PUT', `/study-config/${rid}`, scBody, 'study config');
log('2. settings copied (EEG, progress page, branding, sender name ...)');

// ------------------------------------------------------------------------------------------------------------------ 3. design, groups, tasks
const groupMap = new Map(); // old id -> new id
const taskMap = new Map();
const designBody = {
  design: srcDesign.design, hypothesesList: srcDesign.hypothesesList ?? [], threats: srcDesign.threats ?? [], variables: (srcDesign.variables ?? []).map((v) => strip(v, ['id'])),
  groups: srcDesign.groups.map((g) => strip(g, ['id', 'participantCount'])),
  tasks: (srcDesign.tasks ?? []).map((t) => strip(t, ['id', 'participantCount', 'hasPdf', 'pdfName', 'pdfSize'])),
};
await write('PUT', `/research-design/${rid}`, designBody, 'design');
if (!DRY) {
  const nd = await src2(`/research-design/${rid}`);
  srcDesign.groups.forEach((g) => { const m = nd.groups.find((x) => x.name === g.name); if (m) groupMap.set(g.id, m.id); });
  (srcDesign.tasks ?? []).forEach((t) => { const m = (nd.tasks ?? []).find((x) => x.name === t.name); if (m) taskMap.set(t.id, m.id); });
  if (srcDesign.setupComplete !== false) await write('POST', `/research-design/${rid}/complete-setup`, {}, 'complete setup');
}
log(`3. design: ${srcDesign.groups.length} group(s), ${(srcDesign.tasks ?? []).length} task(s), ${(srcDesign.variables ?? []).length} variable(s)`);
async function src2(url) { return ok(await target('GET', url), `target GET ${url}`); }

// ------------------------------------------------------------------------------------------------------------------ 4. consent text
await write('PUT', `/consent-sections/${rid}`, {
  sections: srcConsent.sections.map((s) => ({ titleSr: s.titleSr, titleEn: s.titleEn, bodySr: s.bodySr, bodyEn: s.bodyEn })),
  checkboxTextSr: srcConsent.checkboxTextSr, checkboxTextEn: srcConsent.checkboxTextEn,
}, 'consent');
log(`4. consent: ${srcConsent.sections.length} section(s)`);

// ------------------------------------------------------------------------------------------------------------------ 5. demographic questionnaire (conditions by position)
{
  const qs = srcDemo.questions;
  const body = qs.map((q) => {
    const out = { type: q.type, promptSr: q.promptSr, promptEn: q.promptEn };
    if (q.type === 'SINGLE_CHOICE') out.options = q.options.map((o) => ({ labelSr: o.labelSr, labelEn: o.labelEn, isOtherSpecify: !!o.isOtherSpecify }));
    if (q.showIf) {
      const qi = qs.findIndex((x) => x.id === q.showIf.questionId);
      const oi = qi >= 0 ? qs[qi].options.findIndex((o) => o.id === q.showIf.optionId) : -1;
      if (qi >= 0 && oi >= 0) out.showIf = { questionIndex: qi, optionIndex: oi };
    }
    return out;
  });
  await write('PUT', `/demographic-questions/${rid}`, { questions: body }, 'demographic questions');
  log(`5. demographic questions: ${body.length} (${body.filter((q) => q.showIf).length} conditional)`);
}

// ------------------------------------------------------------------------------------------------------------------ 6. questionnaires
const qMap = new Map();
for (const q of srcQs) {
  const full = await src('GET', `/questionnaires/${SRC}/${q.id}`);
  const items = (full.items ?? full.questionnaire?.items ?? []).map((it) => strip(it, ['itemKey', 'id']));
  const made = await write('POST', `/questionnaires/${rid}`, { titleSr: full.titleSr ?? full.questionnaire?.titleSr, titleEn: full.titleEn ?? full.questionnaire?.titleEn, kind: full.kind ?? 'SURVEY', items }, `questionnaire ${q.id}`);
  qMap.set(q.id, made.id);
}
log(`6. questionnaires: ${qMap.size}`);

// ------------------------------------------------------------------------------------------------------------------ 7. PR tasks
const prMap = new Map();
for (const p of srcPrs) {
  const made = await write('POST', `/researches/${rid}/pr-configs`, { label: p.label, owner: p.owner, repo: p.repo, prNumber: p.prNumber, token: GH_TOKEN, isIntro: !!p.isIntro }, `pr task ${p.label}`);
  prMap.set(p.id, made.id ?? made.prConfig?.id ?? made.config?.id);
}
log(`7. PR tasks: ${prMap.size}`);

// ------------------------------------------------------------------------------------------------------------------ 8. protocol
const mapConfig = (c) => {
  const cfg = JSON.parse(JSON.stringify(c ?? {}));
  if (Array.isArray(cfg.sequenceByGroup)) cfg.sequenceByGroup = cfg.sequenceByGroup.map((g) => ({ ...g, groupId: groupMap.get(g.groupId) ?? g.groupId, sessions: (g.sessions ?? []).map((s) => ({ ...s, prConfigId: prMap.get(s.prConfigId) ?? s.prConfigId })) }));
  if (Array.isArray(cfg.modeByGroup)) cfg.modeByGroup = cfg.modeByGroup.map((g) => ({ ...g, groupId: groupMap.get(g.groupId) ?? g.groupId }));
  if (Array.isArray(cfg.sequencePool?.prConfigIds)) cfg.sequencePool.prConfigIds = cfg.sequencePool.prConfigIds.map((id) => prMap.get(id) ?? id);
  if (Array.isArray(cfg.reviewQueue)) cfg.reviewQueue = cfg.reviewQueue.map((r) => ({ ...r, prConfigId: prMap.get(r.prConfigId) ?? r.prConfigId }));
  if (Array.isArray(cfg.questionnaireByGroup)) cfg.questionnaireByGroup = cfg.questionnaireByGroup.map((g) => ({ ...g, groupId: groupMap.get(g.groupId) ?? g.groupId, questionnaireId: qMap.get(g.questionnaireId) ?? g.questionnaireId }));
  return cfg;
};
const steps = srcProtocol.steps.map((s) => {
  if (s.pdf) log(`   ! step "${s.titleSr}" has a PDF; it is NOT copied (upload it again in the new research)`);
  return {
    stepType: s.stepType, titleSr: s.titleSr, titleEn: s.titleEn, questionnaireId: s.questionnaireId ? (qMap.get(s.questionnaireId) ?? null) : null,
    config: mapConfig(s.config), delivery: s.delivery, delayDays: s.delayDays ?? null, emailMessageSr: s.emailMessageSr ?? null, emailMessageEn: s.emailMessageEn ?? null,
  };
});
await write('PUT', `/protocol/${rid}`, { steps }, 'protocol');
log(`8. protocol: ${steps.length} step(s): ${steps.map((s) => s.stepType).join(' > ')}`);

// ------------------------------------------------------------------------------------------------------------------ 9. booking slots still in the future
{
  let copied = 0, skipped = 0;
  const srcSteps = (await src('GET', `/booking/${SRC}/steps`)).steps ?? [];
  const newSteps = DRY ? [] : ((await src2(`/booking/${rid}/steps`)).steps ?? []);
  for (let i = 0; i < srcSteps.length; i++) {
    const ss = srcSteps[i], ns = newSteps[i];
    const slotsRes = await src('GET', `/booking/${SRC}/steps/${ss.id}/slots`);
    const slots = Array.isArray(slotsRes) ? slotsRes : (slotsRes.slots ?? []);
    for (const s of slots) {
      if (s.active === false && !s.bookedCount) { skipped++; continue; }
      const title = s.title || s.bookingTitle || ss.titleSr || 'Termin';
      const body = {
        mode: 'single', title, date: s.date, startTime: s.startTime, durationMinutes: s.durationMinutes, capacity: s.capacity, kind: s.kind,
        meetingUrl: s.meetingUrl ?? undefined, location: s.location ?? undefined,
        groupId: s.groupId ? (groupMap.get(s.groupId) ?? null) : null, researchTaskId: s.researchTaskId ? (taskMap.get(s.researchTaskId) ?? null) : null,
      };
      if (DRY || !ns) { copied++; continue; }
      const r = await target('POST', `/booking/${rid}/steps/${ns.id}/slots`, body);
      if (r.status < 300) copied++; else { skipped++; if (r.json?.error !== 'PAST_SLOT') log('   slot skipped:', r.status, JSON.stringify(r.json).slice(0, 120)); }
    }
  }
  log(`9. booking slots: ${copied} copied, ${skipped} skipped (past or closed)`);
}

log(JSON.stringify({ target: TARGET, newResearchId: rid, name: NAME, participants: 0 }));
