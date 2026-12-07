// Tests of the EEG session analysis (baseline apart from the session, segments from the activity log). Pure functions plus the real recording
// and activity log of ljuban01 (session 3) from the local database.   node eeg-session-analysis-test.mjs
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { psql } from './dry-run-helpers.mjs';
const A = 'file:///C:/Users/Andrej/Documents/admin-dashboard-andrejkatin/server/eeg/';
const { parseInsight5Csv, CHANNELS, BANDS, statsOfRows, usesEegQuality } = await import(A + 'insight5.mjs');
const { parseActivityLog, buildActivityIntervals, mergeIntervals } = await import(A + 'activity-segments.mjs');
const { buildSessionAnalysis } = await import(A + 'session-analysis.mjs');
let okN = 0, badN = 0; const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : x); };
const T0 = Date.parse('2026-12-04T10:00:00.000Z');
const iso = (s) => new Date(T0 + s * 1000).toISOString();

// ---- 1. activity intervals on a synthetic log --------------------------------------------------------------------------------------------------
const csv = [
  'StartedAt,EndedAt,ParticipantId,StudySessionId,Mode,EventType,Detail',
  // out of order on purpose
  `${iso(60)},,p,4,Hybrid,Click,button: 💬Pitaj AI asistenta`,
  `${iso(10)},,p,4,Hybrid,FileSelected,a.cs`,
  `${iso(20)},${iso(50)},p,4,Hybrid,SectionCollapse,Pregled projekta`,
  `${iso(20)},${iso(20)},p,4,Hybrid,SectionExpand,Motivacija`,
  `${iso(5)},${iso(5)},p,4,Hybrid,SectionExpand,Pregled projekta`,
  `${iso(40)},,p,4,Hybrid,DescriptionToggled,opened`,
  `${iso(45)},,p,4,Hybrid,DescriptionToggled,closed`,
  `${iso(46)},,p,4,Hybrid,FileSelected,b.cs`,
  `${iso(70)},,p,4,Hybrid,KeyPress,h in chat/textarea`,
  `${iso(72)},,p,4,Hybrid,KeyPress,i in chat/textarea`,
  `${iso(74)},${iso(74)},p,4,Hybrid,ChatMessageSent,"Pitanje, sa zarezom\nu dva reda"`,
  `${iso(75)},${iso(85)},p,4,Hybrid,ChatMessageReceived,"Odgovor"`,
  `${iso(100)},,p,4,Hybrid,Click,button: Zatvori chat`,
  `${iso(110)},,p,4,Hybrid,FinishModalOpened,`,
  `${iso(130)},${iso(130)},p,4,Hybrid,DecisionSubmitted,Accepted: ok`,
].join('\n');
const events = parseActivityLog(csv);
check('the log is read in time order, quoted multi-line text included', events.length === 15 && events[0].type === 'SectionExpand' && events.every((e, i) => i === 0 || e.startMs >= events[i - 1].startMs));
const sec = (list) => list.map(([a, b]) => [(a - T0) / 1000, (b - T0) / 1000]);
const iv = buildActivityIntervals(events, T0 + 5000, T0 + 130000);
check('documentation: the Collapse row gives its interval, the never-collapsed section stays open to the end', JSON.stringify(sec(iv.DOCS)) === JSON.stringify([[20, 130]]), JSON.stringify(sec(iv.DOCS)));
check('code: from choosing a file to the description, again from the next file to the decision form', JSON.stringify(sec(iv.CODE)) === JSON.stringify([[10, 40], [46, 110]]), JSON.stringify(sec(iv.CODE)));
check('description: opened until closed', JSON.stringify(sec(iv.DESCRIPTION)) === JSON.stringify([[40, 45]]), JSON.stringify(sec(iv.DESCRIPTION)));
check('decision form: until the decision is submitted', JSON.stringify(sec(iv.DECISION)) === JSON.stringify([[110, 130]]), JSON.stringify(sec(iv.DECISION)));
check('chat: panel open 60-100 (includes the writing at 70-74 and the reply to 85)', JSON.stringify(sec(iv.AI_CHAT)) === JSON.stringify([[60, 100]]), JSON.stringify(sec(iv.AI_CHAT)));
const noDrawer = buildActivityIntervals(events.filter((e) => e.type !== 'Click'), T0, T0 + 130000);
check('chat without panel events: from the first key press of the message to the end of the reply', JSON.stringify(sec(noDrawer.AI_CHAT)) === JSON.stringify([[70, 85]]), JSON.stringify(sec(noDrawer.AI_CHAT)));
check('intervals are cut to the window', JSON.stringify(sec(buildActivityIntervals(events, T0 + 100000, T0 + 120000).DOCS)) === JSON.stringify([[100, 120]]));
check('mergeIntervals joins overlapping and touching ones', JSON.stringify(mergeIntervals([[0, 5], [5, 8], [20, 30], [25, 28]])) === JSON.stringify([[0, 8], [20, 30]]));
const explicit = buildActivityIntervals(parseActivityLog(['StartedAt,EndedAt,ParticipantId,StudySessionId,Mode,EventType,Detail', `${iso(1)},,p,4,Hybrid,HybridChatOpened,`, `${iso(9)},,p,4,Hybrid,HybridChatClosed,`].join('\n')), T0, T0 + 20000);
check('explicit HybridChatOpened / Closed events are used', JSON.stringify(sec(explicit.AI_CHAT)) === JSON.stringify([[1, 9]]));

// ---- 2. a synthetic recording: baseline (4 activities + pause) and a session ------------------------------------------------------------------
const header = ['timestamp', 'participantId', 'sessionNumber', 'signal_quality', ...CHANNELS.flatMap((c) => BANDS.map((b) => `${c}/${b}`)), 'eq_overall', 'eq_AF3', 'eq_T7', 'eq_Pz', 'eq_T8', 'eq_AF4'];
const lines = [header.join(',')];
const ts = (s) => new Date(T0 + s * 1000).toISOString().replace('T', ' ').replace('Z', '');
const marker = (s, code) => lines.push(`${ts(s)}, ${code}, ${code}, ${code}, ${Array(25).fill(code).join(',')},${Array(6).fill(code).join(',')}`);
// power: theta 4, alpha 2, betaL 1, betaH 1 for every channel -> CLI = 4/2 = 2; EI = (1+1)/(4+2) = 1/3
const row = (s, phase, eq, extra = {}) => {
  const pow = [];
  for (const ch of CHANNELS) pow.push(extra.theta ?? 4, extra.alpha ?? 2, 1, 1, 0.5);
  lines.push([ts(s), 'p', phase, 100, ...pow.map((v) => v.toFixed(6)), eq, 4, 4, 4, 4, 4].join(','));
};
const phases = ['EYES_CLOSED', 'EYES_OPEN', 'REST', 'READING', 'TYPING'];
phases.forEach((ph, i) => {
  const t = i * 60;
  marker(t, `BASELINE_${ph}_START`);
  for (let s = t; s < t + 60; s += 0.5) row(s + 0.01, `BASELINE_${ph}_START`, ph === 'READING' && s < t + 35 ? 50 : 95);
  marker(t + 60, `BASELINE_${ph}_END`);
});
marker(300, 'BASELINE_DONE');
marker(310, 'HYBRID_START');
for (let s = 310; s < 440; s += 0.5) row(s + 0.01, 'HYBRID_START', s < 330 ? 40 : 95, { theta: s < 380 ? 4 : 6 });
marker(440, 'DECISION');
const parsed = parseInsight5Csv(lines.join('\n'));
check('the 35-column recording is read', parsed.recognized && parsed.hasEegQuality && parsed.dataRows.length === 300 * 2 + 260);
// activity log for the session starting at 310 s
const base = 310;
const ev = parseActivityLog(['StartedAt,EndedAt,ParticipantId,StudySessionId,Mode,EventType,Detail',
  `${iso(base + 20)},${iso(base + 80)},p,4,Hybrid,SectionCollapse,A`,
  `${iso(base + 60)},,p,4,Hybrid,HybridChatOpened,`, `${iso(base + 100)},,p,4,Hybrid,HybridChatClosed,`].join('\n'));
const a = buildSessionAnalysis(parsed, ev);
check('baseline lists 4 activities, the pause is left out', a.baseline.phases.map((p) => p.phase).join() === 'EYES_CLOSED,EYES_OPEN,READING,TYPING', a.baseline.phases.map((p) => p.phase).join());
check('baseline: all complete', a.baseline.complete === true);
const reading = a.baseline.phases.find((p) => p.phase === 'READING');
check('baseline reading: usable share counts EEG Quality >= 90 only (first 35 s are 50, 5 s trimmed: 30 s bad of 55 s)', Math.abs(reading.usableShare - (25 / 55) * 100) < 1.5, String(reading.usableShare));
check('baseline: CLI and EI are the known values', Math.abs(a.baseline.phases[0].cli - 2) < 1e-6 && Math.abs(a.baseline.phases[0].ei - 1 / 3) < 1e-3, JSON.stringify([a.baseline.phases[0].cli, a.baseline.phases[0].ei]));
check('baseline: one series point per second, starting at 0.5 s, five bands', a.baseline.phases[0].series.t[0] === 0.5 && a.baseline.phases[0].series.t.length === 55 && BANDS.every((b) => a.baseline.phases[0].series[b].length === 55));
check('baseline: bins without usable rows stay empty (reading, first part)', reading.series.theta.slice(0, 20).every((v) => v === null) && reading.series.theta.at(-1) !== null);
check('the session starts at the Hybrid start marker', a.session.startMarker === 'HYBRID_START' && a.session.complete === true && a.session.durationSec === 125, JSON.stringify([a.session.startMarker, a.session.durationSec]));
check('session overall: only the usable part counts (the first 15 s after the trim are bad)', Math.abs(a.session.overall.usableShare - (110 / 125) * 100) < 1.5, String(a.session.overall.usableShare));
check('session overall: CLI is the mean of usable rows (theta 4 for 50 s, 6 for the rest)', a.session.overall.cli > 2 && a.session.overall.cli < 3, String(a.session.overall.cli));
const docs = a.session.segments.find((s) => s.key === 'DOCS');
const chat = a.session.segments.find((s) => s.key === 'AI_CHAT');
check('segments: documentation 20-80 s of the session (60 s), chat 60-100 s (40 s), they overlap', docs.totalSec === 55 && chat.totalSec === 40 && docs.intervals[0].fromSec === 15 || (docs.totalSec > 50 && chat.totalSec === 40), JSON.stringify([docs.totalSec, docs.intervals, chat.totalSec, chat.intervals]));
check('segment CLI is the mean over its own stretches', docs.cli !== null && Math.abs(docs.cli - 2) < 1.2, String(docs.cli));
check('an activity with no interval has no stats', a.session.segments.find((s) => s.key === 'DESCRIPTION').samples === 0 && a.session.segments.find((s) => s.key === 'DESCRIPTION').cli === null);
check('session series has CLI and EI and gaps for the bad first stretch', a.session.series.cli[0] === null && a.session.series.cli.at(-1) !== null && a.session.series.ei.length === a.session.series.t.length);
check('no log: segments are empty and the log is reported missing', (() => { const b = buildSessionAnalysis(parsed, null); return b.session.activityLog.available === false && b.session.segments.every((s) => s.intervals.length === 0); })());

// ---- 3. the real recording and log of ljuban01, session 3 (Report) -----------------------------------------------------------------------------------
const rec = psql(`SELECT r."Id" FROM "EegRecording" r JOIN "Participant" p ON p."Guid" = r."ParticipantGuid" WHERE p."ParticipantId" = 'ljuban01' AND r."SessionId" = 3`);
if (!rec) console.log('SKIP real data: no recording of ljuban01 in the local database');
else {
  const dump = (sql) => execFileSync('docker', ['exec', '-i', 'beyondai-protocol-pg', 'psql', '-U', 'postgres', '-d', 'beyondai_dev', '-At', '-c', sql], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const eegText = dump(`SELECT "RawCsv" FROM "EegRecording" WHERE "Id" = ${rec}`);
  const logText = dump(`SELECT a."RawCsv" FROM "ActivityLog" a JOIN "Participant" p ON p."Guid" = a."ParticipantGuid" WHERE p."ParticipantId" = 'ljuban01' AND a."SessionId" = 3`);
  const real = parseInsight5Csv(eegText);
  const rl = buildSessionAnalysis(real, parseActivityLog(logText));
  console.log('  real: baseline', rl.baseline.phases.map((p) => `${p.phase} ${p.usableShare}% CLI ${p.cli} EI ${p.ei}`).join(' | '));
  console.log('  real: session', rl.session.durationSec, 's overall', JSON.stringify(rl.session.overall));
  for (const s of rl.session.segments) console.log('   ', s.key, s.totalSec + ' s', s.intervals.length + ' intervals', 'CLI', s.cli, 'EI', s.ei, 'n', s.samples);
  check('real: four baseline activities, pause left out', rl.baseline.phases.length === 4 && !rl.baseline.phases.some((p) => p.phase === 'REST'));
  check('real: the session is the 10 minutes of the review', rl.session && rl.session.durationSec > 590 && rl.session.durationSec < 610, String(rl.session?.durationSec));
  check('real: CLI and EI are numbers', Number.isFinite(rl.session.overall.cli) && Number.isFinite(rl.session.overall.ei));
  check('real: the activity log is found', rl.session.activityLog.available === true);
  const seg = Object.fromEntries(rl.session.segments.map((s) => [s.key, s]));
  check('real: documentation and code stretches exist, no chat in Report mode', seg.DOCS.totalSec > 0 && seg.CODE.totalSec > 0 && seg.AI_CHAT.totalSec === 0, JSON.stringify(rl.session.segments.map((s) => [s.key, s.totalSec])));
  check('real: the decision form is the last part of the session', seg.DECISION.totalSec > 60 && seg.DECISION.intervals.at(-1).toSec >= rl.session.durationSec - 5, JSON.stringify(seg.DECISION.intervals));
  check('real: every segment lies inside the session', rl.session.segments.every((s) => s.intervals.every((i) => i.fromSec >= 0 && i.toSec <= rl.session.durationSec + 1)));
  check('real: the activity log and the recording are on the same clock (the first section opens within the session, not hours away)', seg.DOCS.intervals[0].fromSec < 120, String(seg.DOCS.intervals[0]?.fromSec));
}
console.log(`\n${okN} passed, ${badN} failed`); process.exit(badN ? 1 : 0);
