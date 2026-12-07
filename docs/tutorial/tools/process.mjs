import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const ffmpeg = createRequire(import.meta.url)('ffmpeg-static');
const tl = JSON.parse(fs.readFileSync('timeline.json', 'utf8'));
const START = 0.55, END = tl.marks['video-end'] + 0.3;
const out = process.argv[2] || 'tutorial.mp4';
// cut the time axis into normal and sped-up pieces
const speeds = tl.speeds.filter(s => s.end > s.start + 0.5).sort((a, b) => a.start - b.start);
const pieces = []; let cur = START;
for (const s of speeds) { if (s.start > cur) pieces.push({ a: cur, b: s.start, f: 1 }); pieces.push({ a: s.start, b: s.end, f: s.factor }); cur = s.end; }
pieces.push({ a: cur, b: END, f: 1 });
const fc = pieces.map((p, i) => `[0:v]trim=start=${p.a.toFixed(3)}:end=${p.b.toFixed(3)},setpts=(PTS-STARTPTS)/${p.f},fps=25[v${i}]`).join(';') + ';' + pieces.map((_, i) => `[v${i}]`).join('') + `concat=n=${pieces.length}:v=1:a=0[outv]`;
const dur = pieces.reduce((s, p) => s + (p.b - p.a) / p.f, 0);
console.log('pieces', pieces.length, 'expected duration', dur.toFixed(1), 's');
execFileSync(ffmpeg, ['-y', '-i', tl.video, '-filter_complex', fc, '-map', '[outv]', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' });
