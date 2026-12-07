// Dry run, part 1: start the protocol for the participant and show the first mail (consent).
import { admin, mails, sleep, linksOf } from './dry-run-helpers.mjs';
const rid = Number(process.argv[2]); const pid = process.argv[3];
const r = await admin('POST', `/protocol-progress/${rid}/participants/${pid}/start`);
console.log('start ->', r.status, JSON.stringify(r.json).slice(0, 300));
await sleep(3000);
const ms = await mails();
for (const m of ms) console.log('MAIL:', m.to, '|', m.subject, '|', JSON.stringify(linksOf(m.html)));
