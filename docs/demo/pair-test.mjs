// Checks the lab sequence rule: two different conditions, the same pair in every group (REPORT + HYBRID is allowed).
import { admin } from './dry-run-helpers.mjs';
const RID = 343;
const g = await admin('GET', `/protocol/${RID}`);
const steps = g.json.steps ?? g.json;
const exp = steps.find((s) => s.stepType === 'EXPERIMENT');
console.log('stored sequence', JSON.stringify(exp.config.sequenceByGroup));
const put = async (mutate) => {
  const copy = JSON.parse(JSON.stringify(steps));
  mutate(copy.find((s) => s.stepType === 'EXPERIMENT').config);
  return admin('PUT', `/protocol/${RID}`, { steps: copy });
};
let r = await put(() => {});
console.log('unchanged REPORT+HYBRID ->', r.status, typeof r.json === 'object' ? JSON.stringify(r.json).slice(0, 120) : r.json);
r = await put((c) => { c.sequenceByGroup[0].sessions[1].mode = 'HYBRID'; });
console.log('HYBRID twice (expect 400) ->', r.status, JSON.stringify(r.json).slice(0, 140));
r = await put((c) => { c.sequenceByGroup[0].sessions[1].mode = 'AI'; });
console.log('AI+HYBRID (valid pair, may be locked) ->', r.status, JSON.stringify(r.json).slice(0, 140));
const after = await admin('GET', `/protocol/${RID}`);
console.log('after', JSON.stringify((after.json.steps ?? after.json).find((s) => s.stepType === 'EXPERIMENT').config.sequenceByGroup));
