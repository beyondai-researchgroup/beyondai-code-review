// Browser check of the conditional demographic questions: the participant form (demographics app 4305) and the question editor (admin 4302).
//   node ui-demographic-conditions.mjs <screenshot-dir> [researchId]      (needs the admin API 4312, demographics API 4315, both ng serves)
// Uses the demo research (343) and a throwaway participant dc09 whose answers are removed at the end. The questionnaire of the research is not changed.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { admin, psql, sleep, purgeParticipant, token } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');

const out = process.argv[2];
const RID = Number(process.argv[3] ?? 343);
fs.mkdirSync(out, { recursive: true });
let okN = 0, badN = 0;
const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : x); };

const cfg = (await admin('GET', `/demographic-questions/${RID}`)).json.questions;
const qCount = cfg.length;
const conditional = cfg.filter((q) => q.showIf);
check('the demo questionnaire has conditional questions', conditional.length === 4 && qCount === 14, `${conditional.length} of ${qCount}`);

purgeParticipant(RID, 'dc09');
await admin('POST', '/participants/import', { researchId: RID, participants: [{ participantId: 'dc09', language: 'sr' }], tasks: [] });
psql(`INSERT INTO "SurveyAccessToken" ("ParticipantId","SurveyType","Token","ExpiresAt","ParticipantGuid") SELECT 'dc09','DEMOGRAPHIC','dc09-link', NOW() + interval '1 day', "Guid" FROM "Participant" WHERE "ResearchId" = ${RID} AND "ParticipantId" = 'dc09'`);

const browser = await chromium.launch();
const errors = [];
const newPage = async (w = 1300, h = 1000) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|avatar/i.test(m.text())) errors.push(m.text()); });
  return { ctx, page };
};

// ---- participant form ------------------------------------------------------------------------------------------------------------------
{
  const { ctx, page } = await newPage();
  await page.goto('http://localhost:4305/link/dc09-link');
  await page.waitForSelector('.question-card', { timeout: 30000 });
  const cards = () => page.locator('.question-card');
  check('before the gate is answered the four conditional questions are hidden', (await cards().count()) === qCount - 4, String(await cards().count()));
  const gateCard = cards().nth(5);
  check('the gate question is the "industry experience" one', /iskustvo rada u industriji/.test(await gateCard.innerText()));

  await gateCard.locator('.option-btn', { hasText: 'Da' }).first().click();
  check('"Yes" shows the four questions', (await cards().count()) === qCount, String(await cards().count()));
  check('they appear right after the gate, in order', /U kojoj industriji/.test(await cards().nth(6).innerText()) && /primarna uloga/.test(await cards().nth(7).innerText())
    && /rad sa ljudima/.test(await cards().nth(8).innerText()) && /profesionalnog/.test(await cards().nth(9).innerText()));
  await page.screenshot({ path: `${out}/demographic-gate-yes.png`, fullPage: true });

  await gateCard.locator('.option-btn', { hasText: 'Ne' }).first().click();
  check('"No" hides them again', (await cards().count()) === qCount - 4);

  // fill in everything that is visible, answering the gate with "No"
  const fillVisible = async () => {
    const n = await cards().count();
    for (let i = 0; i < n; i++) {
      const card = cards().nth(i);
      if (i === 5) continue; // the gate already has its answer
      if (await card.locator('.option-btn[aria-pressed="true"]').count()) continue;
      if (await card.locator('textarea').count()) { await card.locator('textarea').fill('Tekst'); continue; }
      await card.locator('.option-btn').first().click();
      const other = card.locator('input.text-input');
      if (await other.count()) await other.fill('Navedeno');
    }
  };
  await fillVisible();
  const submit = page.locator('.btn-primary');
  check('with "No" the form can be submitted without the conditional questions', await submit.isEnabled());

  // switching to "Yes" makes the four required again
  await gateCard.locator('.option-btn', { hasText: 'Da' }).first().click();
  check('switching to "Yes" makes the form incomplete until they are answered', await submit.isDisabled());
  await gateCard.locator('.option-btn', { hasText: 'Ne' }).first().click();
  check('switching back to "No" completes it again', await submit.isEnabled());
  await submit.click();
  await page.waitForURL(/done/, { timeout: 30000 });
  const saved = JSON.parse(psql(`SELECT "Answers" FROM "DemographicResponse" r JOIN "Participant" p ON p."Guid" = r."ParticipantGuid" WHERE p."ResearchId" = ${RID} AND p."ParticipantId" = 'dc09'`));
  check('saved: only the visible questions were stored', Object.keys(saved).length === qCount - 4 && conditional.every((q) => !(String(q.id) in saved)), Object.keys(saved).length + ' keys');
  await ctx.close();
}

// ---- admin editor ----------------------------------------------------------------------------------------------------------------------
{
  const researcher = { id: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };
  const { ctx, page } = await newPage(1500, 3600);
  await page.addInitScript(([t, r, id]) => { localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); sessionStorage.setItem('admin-selected-research', String(id)); }, [token, researcher, String(RID)]);
  await page.goto('http://localhost:4302/demographic-questions');
  await page.waitForSelector('.question-card', { timeout: 30000 });
  check('editor: the first question has no condition row', (await page.locator('[data-testid="condition-row-0"]').count()) === 0);
  check('editor: every other question has a condition row', (await page.locator('[data-testid^="condition-row-"]').count()) === qCount - 1);
  const row6 = page.locator('[data-testid="condition-row-6"]');
  const text6 = await row6.innerText();
  check('editor: question 7 shows "only if the answer is Da" for the gate question', /prikaži ovo pitanje/i.test(text6) && /iskustvo rada u industriji/.test(text6) && /(^|\s)Da$/m.test(text6), text6.replace(/\n/g, ' | '));
  check('editor: an unconditional question reads "Uvek"', /Uvek/.test(await page.locator('[data-testid="condition-row-11"]').innerText()));
  await page.locator('[data-testid="condition-row-6"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/admin-condition-row.png` });

  // preview: conditional questions appear only after the gate is picked
  await page.click('[data-testid="demographic-preview"]');
  await page.waitForSelector('[data-testid="demographic-preview-modal"]');
  const pvCards = () => page.locator('.pv-card');
  check('preview: the conditional questions are hidden at first', (await pvCards().count()) === qCount - 4, String(await pvCards().count()));
  await pvCards().nth(5).locator('.pv-btn', { hasText: 'Da' }).first().click();
  check('preview: picking "Da" shows them', (await pvCards().count()) === qCount, String(await pvCards().count()));
  await page.screenshot({ path: `${out}/admin-preview-conditional.png` });
  await page.locator('.pv-bar .btn-ghost').last().click();
  await page.waitForSelector('[data-testid="demographic-preview-modal"]', { state: 'detached', timeout: 5000 });

  // a condition that no longer fits is refused with a clear message: remove the "Da" answer that the four questions depend on
  const gateCard = page.locator('.question-card').nth(5);
  await gateCard.locator('.remove-option-btn').first().click();
  check('editor: the question that depends on the removed answer is flagged', await page.locator('[data-testid="condition-row-6"]').locator('xpath=following-sibling::span[contains(@class,"condition-warning")]').count() === 1);
  await page.locator('.form-submit').click();
  await sleep(800);
  const bad = await page.locator('.field-error').allInnerTexts();
  check('editor: a condition that points at a later question is refused on save', bad.some((t) => /Uslov nije ispravan/.test(t)), bad.join(' | '));
  const after = (await admin('GET', `/demographic-questions/${RID}`)).json.questions;
  check('and the saved questionnaire was not changed', JSON.stringify(after.map((q) => [q.id, q.showIf])) === JSON.stringify(cfg.map((q) => [q.id, q.showIf])));
  await ctx.close();
}

check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
purgeParticipant(RID, 'dc09');
console.log(`\n${okN} passed, ${badN} failed`);
process.exit(badN ? 1 : 0);
