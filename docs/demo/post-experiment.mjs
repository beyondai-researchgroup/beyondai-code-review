// The post-experiment questionnaire of the demo research: filled in right after the post-session questionnaire of Session 2, it ends the
// participant's part of the study. Used by seed-demo.mjs and, for an already seeded research, as a script:
//   node post-experiment.mjs --research 343
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const lik = (sr, en) => ({ itemType: 'LIKERT', promptSr: sr, promptEn: en, scalePoints: 5, required: true,
  scaleLabels: { minSr: 'Uopšte se ne slažem', minEn: 'Strongly disagree', maxSr: 'Potpuno se slažem', maxEn: 'Strongly agree' } });

export const POST_EXPERIMENT_QUESTIONNAIRE = {
  titleSr: 'Post-experiment upitnik',
  titleEn: 'Post-experiment questionnaire',
  // Revised 2026-12-02 after the colleagues' comments: tasks are the Pull Request tasks, "environment" instead of "application" (it also covers the
  // survey), the documentation/AI questions ask about the requested change and how it shows in the code, the preference question asks which mode
  // supports decisions best, and the attitude toward AI tools (moved here from the demographic questionnaire) closes the questionnaire.
  items: [
    { itemType: 'HEADING', promptSr: 'Vaš utisak o celom istraživanju', promptEn: 'Your impression of the whole study' },
    lik('Pull Request zadaci u obe sesije su jasni.', 'The Pull Request tasks in both sessions were clear.'),
    lik('Okruženje za pregled i ocenu koda je lako za korišćenje.', 'The environment for reviewing and rating code was easy to use.'),
    lik('Dokumentacija mi je pomogla da razumem traženu promenu i kako se ta promena vidi u izmenjenom kodu.',
      'The documentation helped me understand the requested change and how that change appears in the modified code.'),
    lik('AI asistent mi je pomogao da razumem traženu promenu i kako se ta promena vidi u izmenjenom kodu.',
      'The AI assistant helped me understand the requested change and how that change appears in the modified code.'),
    lik('Imam poverenja u odluke koje sam doneo/la tokom pregleda koda.', 'I am confident in the decisions I made during the code review.'),
    { itemType: 'SINGLE_CHOICE', promptSr: 'Koji režim rada Vam pruža najbolju podršku za donošenje odluka?', promptEn: 'Which mode gives you the best support for making decisions?', required: true,
      options: [
        { labelSr: 'Dokumentacija', labelEn: 'Documentation' },
        { labelSr: 'AI asistent', labelEn: 'AI assistant' },
        { labelSr: 'Kombinacija dokumentacije i AI asistenta', labelEn: 'A combination of documentation and the AI assistant' },
        { labelSr: 'Nemam preferenciju', labelEn: 'No preference' },
      ] },
    { itemType: 'HEADING', promptSr: 'Vaš stav o AI alatima', promptEn: 'Your attitude toward AI tools' },
    { itemType: 'SINGLE_CHOICE', promptSr: 'Stav prema upotrebi AI alata u programiranju', promptEn: 'Attitude toward using AI tools in programming', required: true,
      options: [
        { labelSr: 'AI alati su odlična podrška programerima.', labelEn: 'AI tools are an excellent support for programmers.' },
        { labelSr: 'AI alati mogu biti od pomoći programerima, ali uz obaveznu kontrolu.', labelEn: 'AI tools can help programmers, but require mandatory oversight.' },
        { labelSr: 'Koliko pomažu, toliko i otežavaju programiranje.', labelEn: 'They help as much as they hinder programming.' },
        { labelSr: 'AI alati retko kada pomažu programerima.', labelEn: 'AI tools rarely help programmers.' },
        { labelSr: 'AI alati ne pružaju nikakvu podršku i olakšanje programerima.', labelEn: 'AI tools provide no support or relief for programmers.' },
      ] },
    { itemType: 'TEXT', promptSr: 'Ukratko obrazložite Vaš stav o upotrebi AI alata u programiranju. (nije obavezno)', promptEn: 'Briefly explain your attitude toward the use of AI tools in programming. (optional)', required: false },
    { itemType: 'TEXT', promptSr: 'Šta bi, po Vašem mišljenju, trebalo poboljšati na platformi? (nije obavezno)', promptEn: 'What do you think should be improved on the platform? (optional)', required: false },
    { itemType: 'TEXT', promptSr: 'Dodatni komentari (nije obavezno)', promptEn: 'Additional comments (optional)', required: false },
    // A single checkbox (a multiple-choice item with one option). The answer is stored with the participant's response, so the researchers know
    // whom to tell about the results once the whole study is finished (nothing is sent now).
    { itemType: 'MULTI_CHOICE', promptSr: 'Obaveštenje o rezultatima istraživanja (nije obavezno)', promptEn: 'Notification about the study results (optional)', required: false,
      options: [{ labelSr: 'Želim da budem obavešten/a o rezultatima istraživanja nakon što se ono završi.', labelEn: 'I would like to be notified about the results of the study once it is finished.' }] },
  ],
};

export const postExperimentStep = (questionnaireId) => ({
  stepType: 'QUESTIONNAIRE', titleSr: 'Post-experiment upitnik', titleEn: 'Post-experiment questionnaire', delivery: 'AUTO', questionnaireId,
  config: { afterReviewSession: 2 },
  emailMessageSr: 'Hvala Vam na učešću u obe sesije! Preostao je još jedan kratak upitnik kojim završavate svoje učešće u istraživanju.',
  emailMessageEn: 'Thank you for taking part in both sessions! One last short questionnaire remains, and it completes your participation in the study.',
});

// ---- standalone use -------------------------------------------------------------------------------------------------------------------
if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const ADMIN_REPO = process.env.ADMIN_REPO ?? 'C:/Users/Andrej/Documents/admin-dashboard-andrejkatin';
  const API = process.env.ADMIN_API ?? 'http://localhost:4312/api/admin';
  const rid = Number(process.argv[process.argv.indexOf('--research') + 1]);
  const env = Object.fromEntries(fs.readFileSync(path.join(ADMIN_REPO, '.env.local'), 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  const jwt = createRequire(path.join(ADMIN_REPO, 'package.json'))('jsonwebtoken');
  const token = jwt.sign({ sub: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researchRoles: {} }, env.JWT_SECRET, { expiresIn: '1h' });
  const call = async (method, url, body) => {
    const res = await fetch(API + url, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
    if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${JSON.stringify(json).slice(0, 400)}`);
    return json;
  };
  const proto = await call('GET', `/protocol/${rid}`);
  const list = await call('GET', `/questionnaires/${rid}`);
  const existing = (list.questionnaires ?? list).find?.((q) => q.titleEn === 'Post-experiment questionnaire');
  if (existing && proto.steps.some((s) => s.titleEn === 'Post-experiment questionnaire')) {
    // Already in the protocol: bring its content up to date. Once somebody answered, the server refuses to replace the items (409), so the
    // existing ones are kept with their keys and only the "improve" wording and the notification checkbox are applied.
    try {
      await call('PUT', `/questionnaires/${rid}/${existing.id}`, POST_EXPERIMENT_QUESTIONNAIRE);
    } catch (err) {
      if (!err.message.includes('ITEM_HAS_ANSWERS')) throw err;
      const current = await call('GET', `/questionnaires/${rid}/${existing.id}`);
      const wanted = POST_EXPERIMENT_QUESTIONNAIRE.items;
      const improve = wanted.find((i) => i.promptEn.startsWith('What do you think should be improved'));
      const notify = wanted.find((i) => i.itemType === 'MULTI_CHOICE');
      const items = (current.items ?? current.questionnaire.items).map((i) => i.promptEn.startsWith('What do you think should be improved')
        ? { ...i, promptSr: improve.promptSr, promptEn: improve.promptEn } : i);
      if (!items.some((i) => i.promptEn === notify.promptEn)) items.push(notify);
      await call('PUT', `/questionnaires/${rid}/${existing.id}`, { titleSr: POST_EXPERIMENT_QUESTIONNAIRE.titleSr, titleEn: POST_EXPERIMENT_QUESTIONNAIRE.titleEn, items });
    }
    const q = await call('GET', `/questionnaires/${rid}/${existing.id}`);
    console.log('updated questionnaire', existing.id, '-', (q.items ?? q.questionnaire?.items ?? []).length, 'items');
    process.exit(0);
  }
  const qid = existing ? existing.id : (await call('POST', `/questionnaires/${rid}`, POST_EXPERIMENT_QUESTIONNAIRE)).id;
  await call('PUT', `/protocol/${rid}`, { steps: [...proto.steps, postExperimentStep(qid)] });
  const after = await call('GET', `/protocol/${rid}`);
  console.log('steps:', after.steps.map((s) => `${s.stepType}${s.config?.afterReviewSession ? '(after S' + s.config.afterReviewSession + ')' : ''}`).join(' > '));
}
