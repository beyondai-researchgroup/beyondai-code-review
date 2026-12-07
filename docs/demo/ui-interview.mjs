// Browser check of the interview questionnaire (admin 4302, admin API 4312, forms API 4316).
//   node ui-interview.mjs <screenshot-dir>
// Makes two throwaway PROTOCOL researches (one with a laboratory step) and removes them at the end.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { admin, psql, token, purgeParticipant } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');

const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
let okN = 0, badN = 0;
const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : x); };
const researcher = { id: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };
const mk = async (name) => (await admin('POST', '/researches', { name, flowMode: 'PROTOCOL', description: 'throwaway', university: 'UNS', city: 'Novi Sad', country: 'Serbia' })).json.id;
const rids = [];
const browser = await chromium.launch();
const errors = [];
const newPage = async (rid, { lang = 'sr', theme = 'dark', w = 1400, h = 1100 } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|avatar/i.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(([t, r, id, l, th]) => { localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); localStorage.setItem('admin-lang', l); localStorage.setItem('admin-theme', th); sessionStorage.setItem('admin-selected-research', String(id)); }, [token, researcher, String(rid), lang, theme]);
  return { ctx, page };
};

try {
  const rid = await mk('ZZ interview ui test');
  rids.push(rid);

  // ---- the editor: create an interview ------------------------------------------------------------------------------------------------
  {
    const { ctx, page } = await newPage(rid);
    await page.goto('http://localhost:4302/questionnaires');
    await page.getByRole('button', { name: '+ Novi upitnik' }).click();
    await page.waitForSelector('[data-testid="kind-switch"]');
    check('editor: a Questionnaire / Interview switch is there, Questionnaire selected', (await page.locator('#q-kind-survey').isChecked()) && !(await page.locator('#q-kind-interview').isChecked()));
    check('editor (questionnaire): the item type dropdown and the required switch are shown', (await page.locator('.item-type').count()) === 1 && (await page.locator('.item-required').count()) === 1);
    await page.locator('label[for="q-kind-interview"]').click();
    check('editor (interview): the type dropdown and the required switch are gone', (await page.locator('.item-type').count()) === 0 && (await page.locator('.item-required').count()) === 0);
    check('editor (interview): the hint explains who types the answers', /sami|tokom razgovora/.test(await page.locator('.kind-group').innerText()));
    check('editor (interview): the add button says "question"', (await page.getByRole('button', { name: '+ Dodaj pitanje' }).count()) === 1);
    const titles = page.locator('input.text-input[maxlength="200"]');
    await titles.nth(0).fill('Intervju pre sesije');
    await titles.nth(1).fill('Interview before the session');
    const prompts = () => page.locator('textarea.text-input[maxlength="500"]');
    await prompts().nth(0).fill('Kako se osećate?');
    await prompts().nth(1).fill('How do you feel?');
    await page.getByRole('button', { name: '+ Dodaj naslov sekcije' }).click();
    await page.locator('input.text-input[maxlength="500"]').nth(0).fill('Očekivanja');
    await page.locator('input.text-input[maxlength="500"]').nth(1).fill('Expectations');
    await page.getByRole('button', { name: '+ Dodaj pitanje' }).click();
    await prompts().nth(2).fill('Šta očekujete od sesije?');
    await prompts().nth(3).fill('What do you expect from the session?');
    await page.screenshot({ path: `${out}/editor-interview.png`, fullPage: true });
    await page.getByRole('button', { name: 'Pregled', exact: true }).click();
    check('preview: says the researcher types the answers', /upisujete vi/.test(await page.locator('.pv-note').innerText()));
    check('preview: the questions are listed with text boxes, no required star', (await page.locator('.pv-modal textarea').count()) === 2 && (await page.locator('.pv-req').count()) === 0);
    await page.screenshot({ path: `${out}/preview-interview.png` });
    await page.getByRole('button', { name: 'Zatvori', exact: false }).first().click().catch(() => {});
    await page.locator('.pv-backdrop').click({ position: { x: 5, y: 5 } }).catch(() => {});
    await page.getByRole('button', { name: /Sačuvaj/ }).first().click();
    await page.waitForSelector('.field-success', { timeout: 15000 });
    check('editor: it saves', true);
    check('editor: the kind switch is still on Interview after saving', await page.locator('#q-kind-interview').isChecked());
    await page.getByRole('button', { name: '← Nazad' }).click().catch(async () => { await page.locator('.list-actions .btn-ghost').first().click(); });
    await page.waitForSelector('.q-row');
    check('list: the questionnaire has an Interview badge', (await page.locator('.q-row .kind-badge').count()) === 1);
    await ctx.close();
  }
  const ivId = (await admin('GET', `/questionnaires/${rid}`)).json.questionnaires[0].id;
  check('the saved questionnaire is an interview with 2 questions and a heading', (await admin('GET', `/questionnaires/${rid}/${ivId}`)).json.items.map((i) => i.itemType).join() === 'TEXT,HEADING,TEXT');

  // ---- the protocol editor --------------------------------------------------------------------------------------------------------------
  await admin('PUT', `/protocol/${rid}`, { steps: [
    { stepType: 'QUESTIONNAIRE', titleSr: 'Intervju 1', titleEn: 'Interview 1', questionnaireId: ivId, config: { onSite: true }, delivery: 'AUTO' },
    { stepType: 'MANUAL', titleSr: 'Korak uživo', titleEn: 'In person', config: { bodySr: '', bodyEn: '' }, delivery: 'MANUAL' },
    { stepType: 'QUESTIONNAIRE', titleSr: 'Intervju 2', titleEn: 'Interview 2', questionnaireId: ivId, config: {}, delivery: 'AUTO' },
  ] });
  {
    const { ctx, page } = await newPage(rid);
    await page.goto('http://localhost:4302/protocol');
    await page.waitForSelector('[data-testid="interview-hint"]', { timeout: 20000 });
    check('protocol: both interview steps carry the "you conduct this" hint', (await page.locator('[data-testid="interview-hint"]').count()) === 2);
    check('protocol: no delivery dropdown and no e-mail text for an interview step', (await page.locator('.delivery-row').count()) === 0 && (await page.locator('details.email-extra').count()) === 0);
    check('protocol: no on-site / open-immediately / by-group switches for an interview', (await page.locator('[data-testid="on-site-toggle"]').count()) === 0);
    check('protocol: no "when" selector without a lab step', (await page.getByText('Kada se održava').count()) === 0);
    await page.screenshot({ path: `${out}/protocol-interview.png`, fullPage: true });
    await ctx.close();
  }

  // ---- the participant page: typing the transcript --------------------------------------------------------------------------------------
  await admin('POST', '/participants/import', { researchId: rid, participants: [{ participantId: 'iv01', language: 'sr' }], tasks: [] });
  await admin('POST', `/protocol-progress/${rid}/participants/iv01/start`);
  const stepIds = (await admin('GET', `/protocol/${rid}`)).json.steps.map((s) => s.id);
  {
    const { ctx, page } = await newPage(rid);
    await page.goto('http://localhost:4302/protocol-participants/iv01');
    await page.waitForSelector('[data-testid="interview-open"]', { timeout: 20000 });
    const openBtns = page.locator('[data-testid="interview-open"]');
    check('participant page: a "Popuni intervju" button on each of the two interview steps', (await openBtns.count()) === 2 && /Popuni intervju/.test(await openBtns.first().innerText()));
    check('participant page: no "send now" / link for an interview', (await page.getByRole('button', { name: 'Pošalji odmah' }).count()) === 0 && (await page.locator('.tl-link').count()) === 0);
    await openBtns.first().click();
    await page.waitForSelector('[data-testid="interview-panel"]');
    await page.waitForSelector('[data-testid="iv-answer"]');
    const answers = page.locator('[data-testid="iv-answer"]');
    check('panel: one text box per question, heading shown, "participant does not see" note', (await answers.count()) === 2 && (await page.locator('.iv-heading').innerText()).toLowerCase() === 'očekivanja' && /ne vidi/.test(await page.locator('.iv-hint').innerText()));
    check('panel: shows the Draft state and the finish button', /Nacrt/.test(await page.locator('[data-testid="interview-state"]').innerText()) && (await page.locator('[data-testid="interview-finish"]').count()) === 1);
    await answers.nth(0).fill('Prva rečenica.\nDruga rečenica u novom redu.');
    const h0 = await answers.nth(0).evaluate((el) => el.getBoundingClientRect().height);
    await answers.nth(0).fill(Array.from({ length: 14 }, (_, i) => `Red ${i + 1} razgovora`).join('\n'));
    await page.waitForTimeout(200);
    const h1 = await answers.nth(0).evaluate((el) => el.getBoundingClientRect().height);
    check('panel: the text box grows with long text', h1 > h0 + 100, `${h0} -> ${h1}`);
    await answers.nth(0).fill('Prva rečenica.\nDruga rečenica u novom redu.');
    await page.waitForSelector('[data-testid="interview-saved"]', { timeout: 15000 });
    check('panel: the draft is saved on its own after a few seconds', true);
    const server = (await admin('GET', `/protocol-progress/${rid}/participants/iv01/steps/${stepIds[0]}/interview`)).json;
    check('the server holds the draft with its line break', server.isDraft === true && Object.values(server.answers).includes('Prva rečenica.\nDruga rečenica u novom redu.'));
    await page.screenshot({ path: `${out}/panel-draft.png`, fullPage: true });

    // a typed text that never reached the server comes back from this browser
    await answers.nth(1).fill('Odgovor koji nije stigao na server');
    await page.reload();
    await page.waitForSelector('[data-testid="interview-open"]');
    await page.locator('[data-testid="interview-open"]').first().click();
    await page.waitForSelector('[data-testid="interview-panel"]');
    check('panel: after a reload the saved text is back', (await page.locator('[data-testid="iv-answer"]').nth(0).inputValue()).startsWith('Prva rečenica.'));
    check('panel: the unsent text of this browser is restored and said so', (await page.locator('[data-testid="iv-answer"]').nth(1).inputValue()) === 'Odgovor koji nije stigao na server' && (await page.locator('[data-testid="interview-restored"]').count()) === 1);
    await page.locator('[data-testid="iv-answer"]').nth(1).fill('Drugi odgovor, završen.');
    await page.locator('[data-testid="interview-finish"]').click();
    await page.waitForFunction(() => document.querySelector('[data-testid="interview-state"]')?.textContent?.includes('Završen'), null, { timeout: 15000 });
    check('panel: finishing turns the state to Finished and offers "save changes"', (await page.locator('[data-testid="interview-save"]').count()) === 1 && (await page.locator('[data-testid="interview-finish"]').count()) === 0);
    await page.waitForTimeout(6000); // the quiet reload of the timeline
    const row = page.locator('li.tl-step').first();
    check('timeline: the first step is Completed by the researcher', /Završeno|Završen/.test(await row.locator('.tl-status').innerText()), await row.locator('.tl-status').innerText());
    check('timeline: the next step (in person) is now waiting', /Poslato|Čeka|Poslat/.test(await page.locator('li.tl-step').nth(1).locator('.tl-status').innerText()), await page.locator('li.tl-step').nth(1).locator('.tl-status').innerText());
    check('timeline: the button now says view / edit', /Pogledaj/.test(await page.locator('[data-testid="interview-open"]').first().innerText()));
    await page.screenshot({ path: `${out}/panel-finished.png`, fullPage: true });
    await ctx.close();
  }
  {
    // light theme + English
    const { ctx, page } = await newPage(rid, { lang: 'en', theme: 'light' });
    await page.goto('http://localhost:4302/protocol-participants/iv01');
    await page.waitForSelector('[data-testid="interview-open"]', { timeout: 20000 });
    check('English: the button reads "View / edit interview" for the finished one', /View \/ edit interview/.test(await page.locator('[data-testid="interview-open"]').first().innerText()));
    await page.locator('[data-testid="interview-open"]').nth(1).click();
    await page.waitForSelector('[data-testid="interview-panel"]');
    check('English: panel texts', /Draft/.test(await page.locator('[data-testid="interview-state"]').innerText()) && /Finish interview/.test(await page.locator('[data-testid="interview-finish"]').innerText()));
    await page.screenshot({ path: `${out}/panel-english-light.png`, fullPage: true });
    await ctx.close();
  }

  // ---- results ----------------------------------------------------------------------------------------------------------------------------
  await admin('PUT', `/protocol-progress/${rid}/participants/iv01/steps/${stepIds[2]}/interview`, { answers: { [(await admin('GET', `/protocol-progress/${rid}/participants/iv01/steps/${stepIds[2]}/interview`)).json.items.find((i) => i.itemType === 'TEXT').itemKey]: 'Pred drugom sesijom: umoran sam.' }, complete: true });
  {
    const { ctx, page } = await newPage(rid);
    await page.goto('http://localhost:4302/results/questionnaires');
    await page.waitForSelector('.data-table', { timeout: 20000 });
    check('results: the interview is listed with its kind and number of finished interviews', (await page.locator('app-select').filter({ hasText: 'Intervju' }).count()) > 0);
    check('results: the step filter lets you pick "before session 1" or "before session 2"', (await page.getByText('Korak', { exact: false }).count()) > 0);
    check('results (raw): both interviews of the participant are rows', (await page.locator('.data-table tbody tr').count()) === 2);
    check('results (raw): the answer cell keeps its line breaks', await page.locator('.cell-text').first().evaluate((el) => getComputedStyle(el).whiteSpace === 'pre-wrap'));
    await page.locator('label[for="q-mode-aggregate"]').click();
    await page.waitForSelector('[data-testid="interview-answers"]');
    check('results (aggregate): each answer is shown next to the participant and the step', /iv01/.test(await page.locator('[data-testid="interview-answers"]').first().innerText()));
    await page.screenshot({ path: `${out}/results-interview.png`, fullPage: true });
    await ctx.close();
  }

  // ---- laboratory: the interview before session 2 is a part of the lab course ---------------------------------------------------------
  const rid2 = await mk('ZZ interview ui lab');
  rids.push(rid2);
  const iv2 = (await admin('POST', `/questionnaires/${rid2}`, { titleSr: 'Intervju', titleEn: 'Interview', kind: 'INTERVIEW', items: [{ itemType: 'TEXT', promptSr: 'Pitanje', promptEn: 'Question' }] })).json.id;
  psql(`INSERT INTO "ResearchProtocolStep" ("ResearchId","SortOrder","StepType","TitleSr","TitleEn","QuestionnaireId","Config","Delivery") VALUES
    (${rid2},0,'EXPERIMENT','Laboratorija','Laboratory',NULL,'{"taskKind":"CODE_REVIEW","labMode":true,"sequenceByGroup":[],"minGapMinutes":0,"baseline":false}','AUTO'),
    (${rid2},1,'QUESTIONNAIRE','Intervju pre sesije 2','Interview before session 2',${iv2},'{"interview": true, "afterReviewSession": 1}','MANUAL')`);
  await admin('POST', '/participants/import', { researchId: rid2, participants: [{ participantId: 'lab01', language: 'sr' }], tasks: [] });
  await admin('POST', `/protocol-progress/${rid2}/participants/lab01/start`);
  // the lab step has no sequence in this throwaway research, so the engine would not engage it: engage it by hand
  psql(`INSERT INTO "ParticipantProtocolStep" ("ParticipantGuid","StepId","Status") SELECT p."Guid", s."Id", 'SENT' FROM "Participant" p, "ResearchProtocolStep" s WHERE p."ResearchId" = ${rid2} AND p."ParticipantId" = 'lab01' AND s."ResearchId" = ${rid2} AND s."StepType" = 'EXPERIMENT' ON CONFLICT DO NOTHING`);
  {
    const { ctx, page } = await newPage(rid2);
    await page.goto('http://localhost:4302/protocol');
    await page.waitForSelector('[data-testid="interview-hint"]', { timeout: 20000 });
    check('protocol (lab research): the interview step offers "when it takes place"', (await page.getByText('Kada se održava').count()) === 1);
    check('protocol (lab research): the interview is set to "after session 1"', /Posle Sesije 1/.test(await page.locator('app-select', { hasText: /Posle Sesije 1|Po redosledu/ }).first().innerText()));
    await ctx.close();
  }
  {
    const { ctx, page } = await newPage(rid2);
    await page.goto('http://localhost:4302/protocol-participants/lab01');
    await page.waitForSelector('[data-testid="tl-sessions"]', { timeout: 20000 });
    if ((await page.locator('[data-testid="lab-substeps"]').count()) === 0) await page.locator('[data-testid="tl-sessions-toggle"]').click();
    await page.waitForSelector('[data-testid="lab-substeps"]');
    const sub = page.locator('[data-key="INTERVIEW"]');
    check('lab course: an Interview part is listed between the sessions', (await sub.count()) === 1);
    await sub.locator('[data-testid="interview-open"]').click();
    await sub.locator('[data-testid="interview-panel"]').waitFor();
    await sub.locator('[data-testid="iv-answer"]').first().waitFor();
    check('lab course: the panel opens inside that part', (await sub.locator('[data-testid="iv-answer"]').count()) === 1);
    check('lab course: a skip button is offered for it', (await sub.locator('[data-testid="interview-skip"]').count()) === 1);
    await sub.locator('[data-testid="iv-answer"]').fill('Test pre sesije 2');
    await sub.locator('[data-testid="interview-finish"]').click();
    await page.waitForFunction(() => document.querySelector('[data-key="INTERVIEW"] [data-testid="interview-state"]')?.textContent?.includes('Završen'), null, { timeout: 15000 });
    await page.waitForTimeout(6000);
    check('lab course: the part is Done after finishing', (await page.locator('[data-key="INTERVIEW"]').getAttribute('data-state')) === 'DONE');
    await page.screenshot({ path: `${out}/lab-interview.png`, fullPage: true });
    await ctx.close();
  }
} finally {
  await browser.close();
  for (const rid of rids) {
    for (const pid of psql(`SELECT "ParticipantId" FROM "Participant" WHERE "ResearchId" = ${rid}`).split('\n').filter(Boolean)) purgeParticipant(rid, pid);
    psql(`DELETE FROM "ProtocolStepLink" WHERE "StepId" IN (SELECT "Id" FROM "ResearchProtocolStep" WHERE "ResearchId" = ${rid})`);
    psql(`DELETE FROM "ParticipantProtocolStep" WHERE "StepId" IN (SELECT "Id" FROM "ResearchProtocolStep" WHERE "ResearchId" = ${rid})`);
    psql(`DELETE FROM "QuestionnaireResponse" WHERE "StepId" IN (SELECT "Id" FROM "ResearchProtocolStep" WHERE "ResearchId" = ${rid})`);
    psql(`DELETE FROM "ResearchProtocolStep" WHERE "ResearchId" = ${rid}`);
    psql(`DELETE FROM "Questionnaire" WHERE "ResearchId" = ${rid}`);
    psql(`DELETE FROM "EmailOutbox" WHERE "ResearchId" = ${rid}`);
    try { psql(`DELETE FROM "Research" WHERE "Id" = ${rid}`); } catch (e) { console.log('could not remove research', rid, String(e.message).slice(0, 200)); }
  }
}
check('no browser errors', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\n${okN} passed, ${badN} failed`);
process.exit(badN ? 1 : 0);
