// Entry of the runner worker; bundled with esbuild (the .dll/.wasm/.dat imports of dotnet.js become file URLs).
import { WasmSharpWorker } from './public/wasmsharp2/WasmSharpWorker.js';

let mod = null;

self.onmessage = async (e) => {
  const { id, type, code } = e.data;
  try {
    if (type === 'init') {
      const t0 = performance.now();
      mod = await WasmSharpWorker.initializeAsync({}, {
        onDownloadResourceProgress: (loaded, total) => postMessage({ type: 'progress', loaded, total }),
      });
      postMessage({ id, ok: true, ms: Math.round(performance.now() - t0) });
    } else if (type === 'diag') {
      const t0 = performance.now();
      const comp = await mod.createCompilationAsync(code);
      const diagnostics = await comp.getDiagnosticsAsync();
      postMessage({ id, ok: true, diagnostics, ms: Math.round(performance.now() - t0) });
    } else if (type === 'run') {
      const t0 = performance.now();
      const comp = await mod.createCompilationAsync(code);
      const result = await comp.run();
      postMessage({ id, ok: true, result, ms: Math.round(performance.now() - t0) });
    }
  } catch (err) {
    postMessage({ id, ok: false, error: String(err && err.stack ? err.stack : err) });
  }
};
