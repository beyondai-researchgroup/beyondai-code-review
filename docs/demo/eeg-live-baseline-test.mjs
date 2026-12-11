// The EEG live tiles against the participant's own baseline (server logic with a controlled clock, no servers needed).
//   node eeg-live-baseline-test.mjs
import { state, resetState, interpretPow, addFrame, trackBaseline, indexSnapshot, REFERENCE } from 'file:///C:/Users/Andrej/Documents/admin-dashboard-andrejkatin/server/eeg-live/state.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

let now = 1_000_000;
let quality = 100;
const status = (phase, participantId = 'p1', recording = true) => {
  state.recorder.status = { participantId, phase, recording };
  trackBaseline(state.recorder.status, now);
};
// engagement = beta / (alpha + theta); load = frontal theta (AF3, AF4) / Pz alpha. Five electrodes x (theta, alpha, betaL, betaH, gamma);
// here all electrodes get the same values, the electrode choice is checked separately below.
const pow = (theta, alpha, beta) => Array.from({ length: 5 }, () => [theta, alpha, beta / 2, beta / 2, 1]).flat();
function run(seconds, values) {
  for (let i = 0; i < seconds * 8; i++, now += 125) {
    state.eq = { overall: quality, at: now };
    const [theta, alpha, beta] = typeof values === 'function' ? values(i) : values;
    addFrame(interpretPow(now, pow(theta, alpha, beta)), now);
  }
}
// a baseline that moves a little: epochs of 2 s alternate, so it has a standard deviation
const calm = (i) => (Math.floor(i / 16) % 2 ? [11, 10, 11] : [9, 10, 9]);

// electrode order AF3, T7, Pz, T8, AF4: only AF3/AF4 theta and Pz alpha may move the load
const mixed = [[6, 100, 1, 1, 1], [70, 80, 1, 1, 1], [90, 4, 1, 1, 1], [50, 60, 1, 1, 1], [10, 200, 1, 1, 1]].flat();
ok(interpretPow(0, mixed).idx.c === 2, 'load is mean AF3/AF4 theta over Pz alpha: ' + interpretPow(0, mixed).idx.c);

resetState();
state.recorder.connected = true;
status('BASELINE_EYES_CLOSED_START');
run(10, [10, 10, 10]);
ok(indexSnapshot(now).reference === 'none', 'no reference before the eyes-open phase');
status('BASELINE_EYES_OPEN_START');
run(20, calm);
ok(indexSnapshot(now).reference === 'measuring', 'measuring during the eyes-open phase');
run(40, calm);
status('BASELINE_EYES_OPEN_END');
run(30, [60, 10, 90]); // the pause must not change the reference
let s = indexSnapshot(now);
ok(s.reference === 'ready', 'ready after the phase: ' + s.reference);
ok(Math.abs(s.cognitiveLoad.median - 1.0) < 0.11, 'load baseline comes from the eyes-open phase only: ' + s.cognitiveLoad.median);
ok(s.cognitiveLoad.low < s.cognitiveLoad.median && s.cognitiveLoad.high > s.cognitiveLoad.median, 'the band lies around the median');

run(45, [10, 10, 10]);
s = indexSnapshot(now);
ok(s.engagement.level === 'around' && s.cognitiveLoad.level === 'around', 'same as the baseline reads "around": ' + s.engagement.level + ' ' + s.cognitiveLoad.level);
run(45, [20, 10, 60]);
s = indexSnapshot(now);
ok(s.engagement.level === 'above' && s.cognitiveLoad.level === 'above', 'higher values read "above" for BOTH indices: ' + s.engagement.level + ' ' + s.cognitiveLoad.level);
run(45, [5, 10, 2]);
s = indexSnapshot(now);
ok(s.engagement.level === 'below' && s.cognitiveLoad.level === 'below', 'lower values read "below" for both: ' + s.engagement.level + ' ' + s.cognitiveLoad.level);

// the value is the last 40 s
run(30, [10, 10, 10]);
s = indexSnapshot(now);
ok(Math.abs(s.cognitiveLoad.value - (0.5 * 10 + 1 * 30) / 40) < 0.02, '40 s window: ' + s.cognitiveLoad.value);
quality = 40;
run(50, [30, 10, 10]);
s = indexSnapshot(now);
ok(s.cognitiveLoad.value === null && s.cognitiveLoad.level === null && s.reference === 'ready', 'unusable signal gives no value and no level');
quality = 100;

status('BASELINE_EYES_CLOSED_START');
ok(indexSnapshot(now).reference === 'none', 'a new instrument setup drops the old baseline');
status('BASELINE_EYES_OPEN_START', 'p2');
quality = 40;
run(60, calm);
status('BASELINE_EYES_OPEN_END', 'p2');
ok(indexSnapshot(now).reference === 'weak', 'a baseline without usable signal is reported as such');
quality = 100;
status('BASELINE_EYES_CLOSED_START', 'p2');
status('BASELINE_EYES_OPEN_START', 'p2');
run(60, calm);
status('REPORT_START', 'p2');
ok(indexSnapshot(now).reference === 'ready', 'ready for the second participant');
status('REPORT_START', 'p3');
ok(indexSnapshot(now).reference === 'none', 'another participant never inherits a baseline');
status('', 'p2', false);
ok(indexSnapshot(now).reference === 'none', 'nothing is compared while no recording runs');
ok(REFERENCE.k === 0.5 && REFERENCE.windowMs === 40_000, 'documented constants');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
