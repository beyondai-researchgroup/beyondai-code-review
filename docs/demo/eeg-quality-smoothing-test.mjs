// Display smoothing of the live EEG quality: 3 s average, colours with hysteresis, hold of the eq card, no effect on anything recorded.
// Run: node docs/demo/eeg-quality-smoothing-test.mjs
import {
  state, resetState, recordQuality, snapshot, nextLevel, SMOOTH_MS, LEVEL_THRESHOLDS,
} from 'file:///C:/Users/Andrej/Documents/admin-dashboard-andrejkatin/server/eeg-live/state.mjs';

let ok = 0, bad = 0;
const check = (name, cond, extra = '') => { if (cond) ok++; else { bad++; console.log('FAIL', name, extra); } };
const frame = (at, v, overall = v * 25) => ({ at, channels: { AF3: v, T7: v, Pz: v, T8: v, AF4: v }, overall, battery: 80, rawEq: '' });
const feedEq = (q) => { state.eq = q; recordQuality('eeg', q); };

// ---- nextLevel: thresholds and hysteresis
check('first value 4 -> good', nextLevel(4, null) === 'good');
check('first value 3.2 -> fair', nextLevel(3.2, null) === 'fair');
check('first value 1 -> poor', nextLevel(1, null) === 'poor');
check('good stays good at 3.2', nextLevel(3.2, 'good') === 'good');
check('good stays good at exactly 3.0', nextLevel(3.0, 'good') === 'good');
check('good -> fair below 3.0', nextLevel(2.9, 'good') === 'fair');
check('fair stays fair at 3.4', nextLevel(3.4, 'fair') === 'fair');
check('fair -> good from 3.5', nextLevel(3.5, 'fair') === 'good');
check('fair -> poor below 1.5', nextLevel(1.4, 'fair') === 'poor');
check('poor stays poor at 1.9', nextLevel(1.9, 'poor') === 'poor');
check('poor -> fair from 2.0', nextLevel(2.0, 'poor') === 'fair');
check('null average gives no level', nextLevel(null, 'good') === null);
check('thresholds as agreed', LEVEL_THRESHOLDS.goodUp === 3.5 && LEVEL_THRESHOLDS.goodDown === 3.0);

// ---- a flickering electrode (4,3,4,3 ...) stays green and does not blink
resetState();
const t0 = 1_000_000;
const seen = new Set();
for (let i = 0; i < 20; i++) {
  feedEq(frame(t0 + i * 500, i % 2 ? 3 : 4));
  seen.add(snapshot(t0 + i * 500).eegQuality.levels.AF3);
}
check('flicker 4/3 shows only good', seen.size === 1 && seen.has('good'), [...seen].join());

// raw single-sample behaviour for comparison: without smoothing the same sequence would alternate good/fair
const rawLevels = new Set([4, 3].map((v) => (v >= 4 ? 'good' : 'fair')));
check('(the old display would have alternated)', rawLevels.size === 2);

// ---- the average covers about SMOOTH_MS
resetState();
feedEq(frame(t0, 4, 100));
feedEq(frame(t0 + 1000, 2, 50));
const s2 = snapshot(t0 + 1000).eegQuality;
check('average of two samples', s2.channels.AF3 === 3 && s2.overall === 75, `${s2.channels.AF3} ${s2.overall}`);
feedEq(frame(t0 + SMOOTH_MS + 2000, 4, 100)); // the first two fall out of the window
const s3 = snapshot(t0 + SMOOTH_MS + 2000).eegQuality;
check('old samples leave the window', s3.channels.AF3 === 4 && s3.overall === 100, `${s3.channels.AF3} ${s3.overall}`);

// ---- a real drop shows after a few seconds, a recovery too
resetState();
for (let i = 0; i < 6; i++) feedEq(frame(t0 + i * 500, 4, 100));
check('good at the start', snapshot(t0 + 2500).eegQuality.levels.AF3 === 'good');
for (let i = 6; i < 20; i++) feedEq(frame(t0 + i * 500, 1, 25));
check('a lasting drop turns it poor', snapshot(t0 + 9500).eegQuality.levels.AF3 === 'poor');
for (let i = 20; i < 34; i++) feedEq(frame(t0 + i * 500, 4, 100));
check('recovery turns it good again', snapshot(t0 + 16500).eegQuality.levels.AF3 === 'good');

// ---- hold: the eq card stays for 10 s without data, then goes
resetState();
feedEq(frame(t0, 4, 100));
check('still there after 8 s', snapshot(t0 + 8000).eegQuality != null);
check('gone after 11 s', snapshot(t0 + 11000).eegQuality === null);

// ---- missing electrode does not break
resetState();
feedEq({ at: t0, channels: { AF3: 4, T7: null, Pz: 4, T8: 4, AF4: 4 }, overall: 90, battery: null, rawEq: '' });
const sm = snapshot(t0).eegQuality;
check('null electrode stays null', sm.channels.T7 === null && sm.levels.T7 === null);

console.log(`${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);
