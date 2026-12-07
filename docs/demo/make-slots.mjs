// (Re)creates the booking slots of the demo research (local only): Session 1 on one day (18:00, 19:00, 20:00), Session 2 on the day after.
// Run it again whenever the old slots are in the past (the protocol does not send a booking page without a free, future slot).
//   node make-slots.mjs [--research 343] [--day 1]      (--day = days from today for Session 1; Session 2 is one day later)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const ADMIN_REPO = process.env.ADMIN_REPO ?? 'C:/Users/Andrej/Documents/admin-dashboard-andrejkatin';
const API = process.env.ADMIN_API ?? 'http://localhost:4312/api/admin';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const RID = Number(arg('research', 343));
const DAY = Number(arg('day', 1));
const env = Object.fromEntries(fs.readFileSync(path.join(ADMIN_REPO, '.env.local'), 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const jwt = createRequire(path.join(ADMIN_REPO, 'package.json'))('jsonwebtoken');
const token = jwt.sign({ sub: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researchRoles: {} }, env.JWT_SECRET, { expiresIn: '2h' });
async function call(method, url, body) {
  const res = await fetch(API + url, { method, headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
  if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${typeof json === 'string' ? json.slice(0, 300) : JSON.stringify(json)}`);
  return json;
}
const dayStr = (offset) => { const d = new Date(Date.now() + offset * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const proto = await call('GET', `/protocol/${RID}`);
const first = proto.steps.find((s) => s.stepType === 'SLOT_BOOKING' && !s.config.afterReviewSession);
const second = proto.steps.find((s) => s.stepType === 'SLOT_BOOKING' && s.config.afterReviewSession);
const common = { durationMinutes: 60, gapMinutes: 0, capacity: 1, kind: 'IN_PERSON', location: 'Laboratorija ITC 03' };
await call('POST', `/booking/${RID}/steps/${first.id}/slots`, { ...common, mode: 'range', title: 'Sesija 1', dates: [dayStr(DAY)], from: '18:00', to: '21:00' });
await call('POST', `/booking/${RID}/steps/${second.id}/slots`, { ...common, mode: 'single', title: 'Sesija 2', date: dayStr(DAY + 1), startTime: '18:00' });
console.log('slots created: session 1 on', dayStr(DAY), '18:00/19:00/20:00, session 2 on', dayStr(DAY + 1), '18:00');
