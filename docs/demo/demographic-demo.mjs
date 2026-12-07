// The demographic questionnaire of the demo research, revised after the colleagues' comments of 2026-12-01/02 (two Word documents with comments).
// Used by seed-demo.mjs and, for an already seeded research, as a script:
//   node demographic-demo.mjs --research 343
// Needs the admin API (4312). The questions replace the existing ones (the research has no answers yet, otherwise the server refuses with 409).
//
// What changed against the pilot's questionnaire:
//  - education: a "higher school" and a "vocational studies" option were added (the old list did not cover them);
//  - field of study is now separate from industry and role (they are different things);
//  - one gate question ("do you have professional industry experience?"); industry, role, kind of work and years of professional experience
//    are asked only when the answer is yes (conditional questions, migration 065);
//  - the years scales start with "less than 1 year" and "1-2 years"; professional experience comes before programming experience;
//  - the attitude toward AI tools (and the explanation) moved to the post-experiment questionnaire; an AI certificate question took its place.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const o = (sr, en, other = false) => ({ labelSr: sr, labelEn: en, isOtherSpecify: other });
const single = (sr, en, options, showIf = null) => ({ type: 'SINGLE_CHOICE', promptSr: sr, promptEn: en, options, showIf });

const GATE = 5; // index of the gate question; its option 0 is "yes"
const IF_INDUSTRY = { questionIndex: GATE, optionIndex: 0 };

export const DEMOGRAPHIC_QUESTIONS = [
  /* 0 */ single('Pol', 'Gender', [o('Muški', 'Male'), o('Ženski', 'Female'), o('Ne želim da se izjasnim', 'Prefer not to say')]),
  /* 1 */ single('Trenutni radni angažman', 'Current employment status', [o('Zaposlen', 'Employed'), o('Student', 'Student'), o('Nezaposlen', 'Unemployed')]),
  /* 2 */ single('Starosna kategorija', 'Age bracket', [o('18-24', '18-24'), o('25-34', '25-34'), o('35-44', '35-44'), o('Više od 44', 'Over 44')]),
  /* 3 */ single('Najviši završeni stepen obrazovanja', 'Highest completed level of education', [
    o('Srednja škola', 'High school'),
    o('Viša škola', 'Higher school (pre-Bologna college)'),
    o('Osnovne akademske studije', "Bachelor's studies (academic)"),
    o('Osnovne strukovne studije', "Bachelor's studies (vocational)"),
    o('Master studije', "Master's studies"),
    o('Doktorske studije', 'Doctoral studies'),
  ]),
  /* 4 */ single('Primarna oblast studija', 'Primary field of study', [
    o('Računarstvo', 'Computer Science'), o('Informacioni sistemi', 'Information Systems'), o('Elektrotehnika', 'Electrical Engineering'),
    o('Matematika', 'Mathematics'), o('Drugo: polje za upis teksta', 'Other: free-text field', true),
  ]),
  /* 5 */ single('Da li imate profesionalno iskustvo rada u industriji?', 'Do you have professional work experience in industry?', [o('Da', 'Yes'), o('Ne', 'No')]),
  /* 6 */ single('U kojoj industriji radite ili ste radili?', 'In which industry do you work or have you worked?', [
    o('Softverska i IT industrija', 'Software and IT industry'), o('Finansije i bankarstvo', 'Finance and banking'), o('Telekomunikacije', 'Telecommunications'),
    o('Zdravstvo', 'Healthcare'), o('Obrazovanje i nauka', 'Education and science'), o('Proizvodnja i energetika', 'Manufacturing and energy'),
    o('Državna uprava', 'Public administration'), o('Drugo: polje za upis teksta', 'Other: free-text field', true),
  ], IF_INDUSTRY),
  /* 7 */ single('Vaša trenutna ili poslednja primarna uloga', 'Your current or most recent primary role', [
    o('Backend Developer', 'Backend Developer'), o('Frontend Developer', 'Frontend Developer'), o('DevOps', 'DevOps'), o('QA Engineer', 'QA Engineer'),
    o('Software Architect', 'Software Architect'), o('Data Scientist', 'Data Scientist'), o('Business Analyst', 'Business Analyst'),
    o('Project Manager', 'Project Manager'), o('Drugo: polje za upis teksta', 'Other: free-text field', true),
  ], IF_INDUSTRY),
  /* 8 */ single('Da li se Vaš posao dominantno odnosi na rad sa ljudima ili na rad sa kodom, bazama podataka i infrastrukturom?',
    'Does your work mainly involve working with people, or working with code, databases and infrastructure?', [
      o('Dominantno rad sa ljudima (menadžment, koordinacija)', 'Mainly working with people (management, coordination)'),
      o('Dominantno tehnički, razvojni i operativni rad (kod, baze podataka, DevOps...)', 'Mainly technical, development and operations work (code, databases, DevOps...)'),
      o('Podjednako jedno i drugo', 'Both about equally'),
    ], IF_INDUSTRY),
  /* 9 */ single('Godine profesionalnog (industrijskog) iskustva', 'Years of professional (industry) experience', [
    o('Manje od 1 godine', 'Less than 1 year'), o('1-2 godine', '1-2 years'), o('3-5 godina', '3-5 years'), o('6-9 godina', '6-9 years'), o('Više od 9 godina', 'More than 9 years'),
  ], IF_INDUSTRY),
  /* 10 */ single('Godine iskustva u programiranju (uključujući studije)', 'Years of programming experience (including studies)', [
    o('Manje od 1 godine', 'Less than 1 year'), o('1-2 godine', '1-2 years'), o('3-5 godina', '3-5 years'), o('6-8 godina', '6-8 years'),
    o('9-11 godina', '9-11 years'), o('Više od 11 godina', 'More than 11 years'),
  ]),
  /* 11 */ single('Dominantan programski jezik', 'Dominant programming language', [
    o('C#', 'C#'), o('Java', 'Java'), o('Python', 'Python'), o('JavaScript', 'JavaScript'), o('TypeScript', 'TypeScript'), o('C++', 'C++'),
    o('Drugo: polje za upis teksta', 'Other: free-text field', true),
  ]),
  /* 12 */ single('Učestalost korišćenja AI alata u radu', 'Frequency of using AI tools at work', [
    o('Nikada', 'Never'), o('Retko (par puta mesečno)', 'Rarely (a few times a month)'), o('Povremeno (par puta nedeljno)', 'Occasionally (a few times a week)'), o('Svakodnevno', 'Daily'),
  ]),
  /* 13 */ single('Da li imate položen neki sertifikat iz oblasti veštačke inteligencije?', 'Do you hold any certificate in the field of artificial intelligence?', [
    o('Da (navedite koji)', 'Yes (please name it)', true), o('Ne, ali planiram da polažem', 'No, but I plan to take one'), o('Ne, i ne planiram da polažem', 'No, and I do not plan to take one'),
  ]),
];

// ---- standalone use -------------------------------------------------------------------------------------------------------------------
if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const ADMIN_REPO = process.env.ADMIN_REPO ?? 'C:/Users/Andrej/Documents/admin-dashboard-andrejkatin';
  const API = process.env.ADMIN_API ?? 'http://localhost:4312/api/admin';
  const rid = Number(process.argv[process.argv.indexOf('--research') + 1]);
  const env = Object.fromEntries(fs.readFileSync(path.join(ADMIN_REPO, '.env.local'), 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  const jwt = createRequire(path.join(ADMIN_REPO, 'package.json'))('jsonwebtoken');
  const token = jwt.sign({ sub: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researchRoles: {} }, env.JWT_SECRET, { expiresIn: '1h' });
  const res = await fetch(`${API}/demographic-questions/${rid}`, { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ questions: DEMOGRAPHIC_QUESTIONS }) });
  const text = await res.text();
  if (!res.ok) { console.error('PUT failed', res.status, text); process.exit(1); }
  const after = await (await fetch(`${API}/demographic-questions/${rid}`, { headers: { Authorization: 'Bearer ' + token } })).json();
  console.log(`${after.questions.length} questions saved;`, after.questions.filter((q) => q.showIf).length, 'of them conditional');
}
