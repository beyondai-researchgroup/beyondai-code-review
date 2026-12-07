import { psql, admin } from 'file:///C:/Users/Andrej/Documents/code-review-ai/docs/demo/dry-run-helpers.mjs';
let ok = 0, bad = 0;
const check = (n, c, x = '') => { if (c) ok++; else { bad++; console.log('FAIL', n, x); } };

// 1. participant progress page: research 343 / demo01
let tok = psql(`SELECT l."Token" FROM "ParticipantPortalLink" l JOIN "Participant" p ON p."Guid"=l."ParticipantGuid" WHERE p."ResearchId"=343 AND p."ParticipantId"='demo01'`);
if (!tok) { console.log('no portal link for demo01 (portal not issued yet) - checking another'); }
const portals = psql(`SELECT p."ResearchId", p."ParticipantId", l."Token" FROM "ParticipantPortalLink" l JOIN "Participant" p ON p."Guid"=l."ParticipantGuid" WHERE p."ResearchId" IN (343,355)`);
console.log('portals:', portals.replace(/\|[A-Za-z0-9_-]{20,}/g, '|<token>'));
for (const line of portals.split('\n').filter(Boolean)) {
  const [rid, pid, token] = line.split('|');
  const r = await fetch(`http://localhost:4316/api/portal/${token}`);
  const j = await r.json();
  console.log(rid, pid, r.status, j.items?.map((i) => `${i.title} [${i.state}/${i.kind}]`).join(' | '));
  check(`${pid}: no sessions item`, !j.items?.some((i) => i.kind === 'sessions' || /Eksperimentaln/i.test(i.title)), JSON.stringify(j.items?.map((i) => i.title)));
  check(`${pid}: no booking of session 2`, !j.items?.some((i) => /Sesije 2|Session 2/i.test(i.title)));
}

// 2. admin timeline: the lab link is given by a local admin
const tl = await admin('GET', '/protocol-progress/355/participants/ljuban01');
check('timeline ok', tl.status === 200, tl.status);
check('local admin gives the lab link', typeof tl.json?.lab?.link === 'string' && tl.json.lab.link.includes('?link='), tl.json?.lab?.link);
check('linkLocalOnly false locally', tl.json?.lab?.linkLocalOnly === false);
check('no booking part of session 2 in the lab course', !(tl.json?.lab?.subSteps ?? []).some((s) => s.key === 'BOOKING'), (tl.json?.lab?.subSteps ?? []).map((s) => s.key).join());

// 3. a hosted admin (VERCEL set, no LAB_CODE_REVIEW_URL) gives no lab link
process.env.VERCEL = '1'; delete process.env.LAB_CODE_REVIEW_URL;
const eng = await import('file:///C:/Users/Andrej/Documents/admin-dashboard-andrejkatin/server/protocol/engine.mjs?x=1');
check('hosted admin: link not available', eng.labLinkAvailable() === false);
const fake = { Guid: '00000000-0000-0000-0000-000000000000', ParticipantId: 'x' };
const nullSql = () => { throw new Error('must not touch the database'); };
check('hosted admin: no link and no token minted', (await eng.labCodeReviewUrl(nullSql, fake)) === null);
process.env.LAB_CODE_REVIEW_URL = 'http://192.168.1.50:4202';
check('hosted admin told where the lab laptop is: link available', eng.labLinkAvailable() === true);

console.log(`${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);
