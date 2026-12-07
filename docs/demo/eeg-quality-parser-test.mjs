import fs from 'node:fs';
import { parseInsight5Csv, buildProtocolAnalysis, avgEegQuality, CHANNELS, BANDS } from 'file:///C:/Users/Andrej/Documents/admin-dashboard-andrejkatin/server/eeg/insight5.mjs';
let ok = 0, bad = 0; const check = (n, c, x = '') => { c ? ok++ : bad++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : x); };

// 1. the old recording (29 columns) is read exactly as before
const old = fs.readFileSync('C:/Users/Andrej/Documents/ljuban-backup-2026-12-03/2026-12-03_13-18-47_Pljuban01_S3_emotiv_eeg_signals.csv', 'utf8');
const po = parseInsight5Csv(old);
check('old 29-column recording is recognized', po.recognized === true && po.hasEegQuality === false && po.dataRows.length === 10299);
check('old rows have no EEG Quality', po.dataRows.every((r) => r.eegQuality === null) && avgEegQuality(po.dataRows) === null);
const ao = buildProtocolAnalysis(po.markers, po.dataRows);
check('old analysis uses the contact-quality rule', ao.task?.usableCriterion === 'CONTACT_QUALITY' && ao.phases.every((p) => p.usableCriterion === 'CONTACT_QUALITY') && ao.minEegQuality === 90, JSON.stringify(ao.task));
console.log('  old: task usable share', ao.task.usableShare.toFixed(3), 'phases', ao.phases.map((p) => p.phase + ':' + p.usableShare.toFixed(2)).join(' '));

// 2. a new recording (35 columns) incl. marker rows and blank eq cells
const header = ['timestamp', 'participantId', 'sessionNumber', 'signal_quality', ...CHANNELS.flatMap((c) => BANDS.map((b) => `${c}/${b}`)), 'eq_overall', 'eq_AF3', 'eq_T7', 'eq_Pz', 'eq_T8', 'eq_AF4'];
const lines = [header.join(',')];
const mk = (t, code) => lines.push(`${t}, ${code}, ${code}, ${code}, ${Array(25).fill(code).join(',')},${Array(6).fill(code).join(',')}`);
const t0 = Date.parse('2026-12-04T10:00:00.000Z');
const ts = (ms) => new Date(t0 + ms).toISOString().replace('T', ' ').replace('Z', '');
const row = (ms, q, eq) => lines.push([ts(ms), 'p1', 'X', q, ...Array(25).fill('1.000000'), ...eq].join(','));
mk(ts(0), 'BASELINE_EYES_OPEN_START');
for (let i = 0; i < 100; i++) row(i * 125 + 1, 100, i < 50 ? ['95.0', '4.0', '4.0', '4.0', '4.0', '4.0'] : i < 75 ? ['60.0', '2.0', '3.0', '2.0', '3.0', '2.0'] : ['', '', '', '', '', '']);
const parsed = parseInsight5Csv(lines.join('\n'));
check('new 35-column recording is recognized, with markers and data', parsed.recognized && parsed.hasEegQuality === true && parsed.markers.length === 1 && parsed.dataRows.length === 100, JSON.stringify([parsed.recognized, parsed.hasEegQuality, parsed.markers?.length, parsed.dataRows?.length]));
check('EEG Quality values are read; blank cells are null, not 0', parsed.dataRows[0].eegQuality === 95 && parsed.dataRows[60].eegQuality === 60 && parsed.dataRows[90].eegQuality === null);
const mean = avgEegQuality(parsed.dataRows);
check('average ignores the blanks (75 values: 50x95 + 25x60)', Math.abs(mean - (50 * 95 + 25 * 60) / 75) < 1e-9, String(mean));
const a = buildProtocolAnalysis(parsed.markers, parsed.dataRows.map((r) => ({ ...r, timeMs: r.timeMs })));
const ph = a.phases[0];
// every contact quality is 100 (all usable by contact); only rows 0-49 have EEG Quality >= 90; the first 5 s (40 rows) are trimmed, so 60 rows remain, 10 of them usable
check('new analysis counts usable rows by EEG Quality >= 90', ph.usableCriterion === 'EEG_QUALITY' && ph.usableSamples === 10 && ph.samples === 60, JSON.stringify(ph));
check('the contact-only share is still reported (100%)', ph.contactUsableShare === 1);
check('average EEG Quality of the window is reported', Math.abs(ph.avgEegQuality - (10 * 95 + 25 * 60) / 35) < 1e-6, String(ph.avgEegQuality));
// 3. a wrong header is still refused
check('a header with other extra columns is refused', parseInsight5Csv(header.concat('x').join(',') + '\n').recognized === false);
check('a 29-column header with a missing column is refused', parseInsight5Csv(header.slice(0, 28).join(',') + '\n').recognized === false);
console.log(`\n${ok} passed, ${bad} failed`);
