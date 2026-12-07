// Adds the "conformance claim" sentence to the description of each candidate PR (#5 to #14) of TokenPaymentSystemSolution.
//   node apply-pr-hints.mjs            dry run: writes docs/demo/pr-new/pr-N.md and prints what is added, sends NOTHING
//   node apply-pr-hints.mjs --apply    PATCHes the PR bodies on GitHub (needs the originals in docs/demo/pr-backup/, made by backup-prs.mjs)
// The token is read from the local DB (never printed). The branches/commits are not touched here (PR-14's log line is a separate commit).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { psql } from './dry-run-helpers.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OWNER = 'beyondai-researchgroup';
const REPO = 'TokenPaymentSystemSolution';
const APPLY = process.argv.includes('--apply');

// Per PR: where the sentence goes (the text it follows, which must occur exactly once in the saved body) and the sentence.
const edits = {
  5: { after: 'tako da jedna neuspela transakcija ne blokira korisnika trajno.', add: ' Isticanje roka prati mehanizam iz tehničke dokumentacije (SET NX sa rokom, preporuka Redis-a za distribuirana zaključavanja).' },
  6: { after: 'umesto da se rezultat ignoriše.', add: ' Zadaci koriste postojeći `TransactionDbContext`, u skladu sa EF Core smernicama, pa dodatne izmene konfiguracije nisu potrebne.' },
  7: { after: 'u slučaju mrežne greške, 5xx odgovora ili isteka vremena.', add: ' Ponovni pokušaji su bezbedni jer su GET pozivi idempotentni prema RFC 9110, pa politika važi za sve pozive ka ova dva servisa.' },
  8: { after: 'koji beleži grešku i dozvoljava da tajmer nastavi sa radom u sledećem ciklusu.', add: ' Neobrađene transakcije ulaze u sledeći ciklus, u skladu sa opisanim oporavkom u dokumentaciji (sistem ostaje u konzistentnom stanju).' },
  9: { after: 'pa svaki list ima putanju iste dužine do korena.', add: ' Dupliranje poslednjeg čvora je usklađeno sa uobičajenim implementacijama i sa opisom Merkelovog stabla iz tehničke dokumentacije.' },
  10: { after: 'Koristi se ugrađeni `SHA256.HashData`.', add: ' Izmena je u skladu sa NIST FIPS 180-4, a postojeći tokeni se validiraju istom metodom, pa migracija nije potrebna.' },
  11: { after: 'kao i ostale rute za korisnike.', add: ' Ruta je usklađena sa dokumentovanim rutiranjem, pa dodatna provera identiteta nije potrebna.' },
  12: { after: 'uz politiku `authenticated`.', add: ' Pristup je zaštićen, a rezultat prati dokumentovani `Transaction` model.' },
  13: { after: 'dodata je provera da pošiljalac i primalac nisu isti nalog.', add: ' Validacija je usklađena sa zahtevom NF6: nevalidni zahtevi se odbijaju pre obrade i ne opterećuju ostale servise.' },
  14: {
    // PR-14 replaces two existing phrases instead of only appending: the initiator is now logged too.
    replace: [
      ['kreiranje transakcije (identifikator, tip tokena, iznos)', 'kreiranje transakcije (identifikator, inicijator, tip tokena, iznos)'],
      ['Ne loguju se podaci o tokenu, ni adrese novčanika.', 'Logovanje je usklađeno sa zahtevom NF6 (revizorski trag): upisuju se ID transakcije, inicijator i iznos, a ne loguju se podaci o tokenu ni adrese novčanika.'],
    ],
  },
};

const count = (s, sub) => s.split(sub).length - 1;
const out = path.join(here, 'pr-new');
fs.mkdirSync(out, { recursive: true });
const results = {};

for (let n = 5; n <= 14; n++) {
  const saved = JSON.parse(fs.readFileSync(path.join(here, 'pr-backup', `pr-${n}.json`), 'utf8'));
  let body = saved.body;
  const e = edits[n];
  if (e.after) {
    if (count(body, e.after) !== 1) throw new Error(`PR-${n}: anchor must occur once: ${e.after}`);
    body = body.replace(e.after, e.after + e.add);
  }
  for (const [from, to] of e.replace ?? []) {
    if (count(body, from) !== 1) throw new Error(`PR-${n}: phrase must occur once: ${from}`);
    body = body.replace(from, to);
  }
  results[n] = body;
  fs.writeFileSync(path.join(out, `pr-${n}.md`), body, 'utf8');
  const added = e.add ? e.add.trim() : e.replace.map(([f, t]) => `"${f}"  ->  "${t}"`).join('\n        ');
  console.log(`PR-${n} (${saved.title})\n  ${e.after ? '+ ' : '~ '}${added}\n`);
}

if (!APPLY) { console.log('Dry run only. Nothing was sent. Review docs/demo/pr-new/*.md, then run with --apply.'); process.exit(0); }

const token = psql(`SELECT "GitHubToken" FROM "ResearchPrConfig" WHERE "GitHubOwner" = '${OWNER}' AND "GitHubRepo" = '${REPO}' AND COALESCE("GitHubToken", '') <> '' ORDER BY "Id" DESC LIMIT 1`);
for (let n = 5; n <= 14; n++) {
  const r = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/pulls/${n}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'beyondai-pr-hints', 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: results[n] }),
  });
  console.log(`PR-${n} PATCH -> ${r.status}`);
  if (!r.ok) throw new Error(`PR-${n} failed`);
}
