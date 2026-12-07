import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const esbuild = createRequire('C:/Users/Andrej/Documents/admin-dashboard-andrejkatin/package.json')('esbuild');
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\//, ''));
const out = path.join(here, 'public', 'runner2');
fs.rmSync(out, { recursive: true, force: true });
const t0 = Date.now();
const res = await esbuild.build({
  entryPoints: [path.join(here, 'entry-worker2.js')],
  bundle: true,
  format: 'esm',
  outfile: path.join(out, 'worker.js'),
  loader: { '.dll': 'file', '.wasm': 'file', '.dat': 'file' },
  assetNames: '[dir]/[name]',
  outbase: path.join(here, 'public', 'wasmsharp2'),
  platform: 'browser',
  external: ['process', 'module', 'fs', 'path', 'url', 'os', 'crypto', 'worker_threads', 'perf_hooks', 'util'],
  logLevel: 'warning',
  metafile: true,
});
const files = fs.readdirSync(out);
const total = files.reduce((n, f) => n + fs.statSync(path.join(out, f)).size, 0);
console.log(`built in ${Date.now() - t0} ms: ${files.length} files, ${(total / 1048576).toFixed(1)} MB; worker.js ${(fs.statSync(path.join(out, 'worker.js')).size / 1024).toFixed(0)} KB`);
