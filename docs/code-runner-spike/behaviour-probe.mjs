// Phase 0 probe: what can C# in the browser (WasmSharp) really do for programming tasks?
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const here = new URL('.', import.meta.url).pathname.replace(/^\//, '');
const server = spawn('node', [here + 'serve.mjs'], { env: { ...process.env, PORT: '4410' }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1000));

const out = [];
const note = (name, ok, extra = '') => { out.push({ name, ok }); console.log(ok === true ? 'PASS' : ok === false ? 'FAIL' : 'INFO', name, extra); };

const browser = await chromium.launch();
const ctx = await browser.newContext();
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 200)));
await page.goto('http://localhost:4410/?r=runner2');
await page.waitForFunction(() => window.spikeReady === true);

const call = (fn, ...args) => page.evaluate(([f, a]) => window.spike[f](...a), [fn, args]);
const stdin = (text) => String.raw`

internal static class __StdinInit
{
    [System.Runtime.CompilerServices.ModuleInitializer]
    internal static void Init() { System.Console.SetIn(new System.IO.StringReader(${JSON.stringify(text)})); }
}
`;

// 1) startup
await call('start');
const t0 = Date.now();
const init = await call('init');
const wall = Date.now() - t0;
const served = JSON.parse(await (await page.request.get('http://localhost:4410/__stats')).text()).served;
note('init', init.ok, `in-worker ${init.ms} ms, wall ${wall} ms, downloaded (gzip) ${(served / 1048576).toFixed(1)} MB, progress ${JSON.stringify(await call('progress'))}`);
if (!init.ok) { console.log(init.error); process.exit(1); }

// 2) hello world, top-level statements
let r = await call('run', 'System.Console.WriteLine("Hello from C#");', 20000);
note('hello (top-level)', r.ok && r.result?.success && /Hello from C#/.test(r.result.stdOut), `${r.ms} ms ${JSON.stringify(r.result ?? r).slice(0, 160)}`);
r = await call('run', 'System.Console.WriteLine("again");', 20000);
note('second run is fast', r.ok && r.result?.success, `${r.ms} ms`);

// 3) classic Main
r = await call('run', 'using System; class Program { static void Main(string[] args) { Console.WriteLine("main " + args.Length); } }', 20000);
note('classic class Program.Main', r.ok && r.result?.success && /main 0/.test(r.result.stdOut), JSON.stringify(r.result ?? r).slice(0, 200));

// 4) diagnostics without running
const bad = 'using System;\nint x = 5\nConsole.WriteLine(x);\nvar y = undefinedName + 1;\n';
r = await call('diag', bad);
note('diagnostics (syntax + semantic)', r.ok && r.diagnostics.length >= 2, `${r.ms} ms ${JSON.stringify(r.diagnostics)}`);
const sev = r.ok ? r.diagnostics.map((d) => d.id + ':' + d.severity).join(',') : '';
note('diagnostic ids', null, sev);
r = await call('diag', 'using System;\nConsole.WriteLine("ok");\n');
note('no diagnostics for valid code', r.ok && r.diagnostics.length === 0, `${r.ms} ms`);
r = await call('run', bad, 20000);
note('run with errors returns diagnostics, no output', r.ok && r.result && r.result.success === false && r.result.diagnostics.length >= 2, JSON.stringify(r.result).slice(0, 160));

// 5) stdin through a module initializer appended to the source
r = await call('run', 'var a = int.Parse(System.Console.ReadLine()); var s = System.Console.ReadLine(); System.Console.WriteLine(a * 2 + ":" + s);' + stdin('21\nhello\n'), 20000);
note('stdin via ModuleInitializer (top-level)', r.ok && r.result?.success && /42:hello/.test(r.result.stdOut), JSON.stringify(r.result ?? r).slice(0, 220));
r = await call('run', 'using System; class P { static void Main() { string line; int sum = 0; while ((line = Console.ReadLine()) != null) sum += int.Parse(line); Console.WriteLine("sum=" + sum); } }' + stdin('1\n2\n3\n'), 20000);
note('stdin via ModuleInitializer (class Main, read until EOF)', r.ok && r.result?.success && /sum=6/.test(r.result.stdOut), JSON.stringify(r.result ?? r).slice(0, 220));
r = await call('run', 'var x = System.Console.ReadLine(); System.Console.WriteLine(x == null ? "null" : x);', 20000);
note('ReadLine with no stdin does not hang', r.ok, JSON.stringify(r.result ?? r).slice(0, 200));

// 6) errors at run time
r = await call('run', 'System.Console.WriteLine("before"); throw new System.InvalidOperationException("boom");', 20000);
note('uncaught exception', r.ok, JSON.stringify(r.result ?? r).slice(0, 300));
r = await call('run', 'System.Console.Error.WriteLine("to stderr"); System.Console.WriteLine("to stdout");', 20000);
note('stderr is separate', r.ok && r.result?.success && /to stderr/.test(r.result.stdErr) && /to stdout/.test(r.result.stdOut), JSON.stringify(r.result ?? r).slice(0, 200));
r = await call('run', 'System.Console.WriteLine("exiting"); System.Environment.Exit(3);', 20000);
note('Environment.Exit', null, JSON.stringify(r.result ?? r).slice(0, 220));
if (r.timedOut || !(await call('alive'))) { await call('start'); await call('init'); }

// 7) library coverage
const libs = String.raw`
using System; using System.Linq; using System.Collections.Generic; using System.Text; using System.Text.RegularExpressions; using System.Text.Json;
using System.Numerics; using System.Threading; using System.Threading.Tasks; using System.Globalization;
var list = Enumerable.Range(1, 10).Where(n => n % 2 == 0).Select(n => n * n).ToList();
Console.WriteLine(string.Join(",", list));
Console.WriteLine(Regex.Match("abc123", @"\d+").Value);
Console.WriteLine(JsonSerializer.Serialize(new { a = 1, b = "x" }));
Console.WriteLine(BigInteger.Pow(2, 100));
var sb = new StringBuilder(); sb.Append("sb").Append(1); Console.WriteLine(sb);
var d = new Dictionary<string,int>{{"a",1}}; Console.WriteLine(d["a"]);
Console.WriteLine(new DateTime(2020,1,2).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
Console.WriteLine(Math.Sqrt(2).ToString("F4", CultureInfo.InvariantCulture));
Thread.Sleep(200); Console.WriteLine("slept");
var t = Task.Run(() => 5); Console.WriteLine(t.Result);
async Task<int> F() { await Task.Delay(50); return 7; } Console.WriteLine(F().Result);
record Person(string Name, int Age); Console.WriteLine(new Person("A", 3));
Console.WriteLine(new Random(1).Next(100));
`;
r = await call('run', libs, 30000);
note('BCL coverage (LINQ, Regex, Json, BigInteger, StringBuilder, Dictionary, DateTime, Math, Thread.Sleep, Task, async, records, Random)', r.ok && r.result?.success, JSON.stringify(r.result ?? r).slice(0, 500));

// 8) performance of the interpreter
r = await call('run', 'long Fib(int n) => n < 2 ? n : Fib(n-1) + Fib(n-2); var sw = System.Diagnostics.Stopwatch.StartNew(); System.Console.WriteLine(Fib(27)); System.Console.WriteLine("ms=" + sw.ElapsedMilliseconds);', 60000);
note('Fib(27) recursion', r.ok, `${r.ms} ms total ${JSON.stringify(r.result ?? r).slice(0, 120)}`);
r = await call('run', 'long s = 0; for (int i = 0; i < 20000000; i++) s += i % 7; System.Console.WriteLine(s);', 60000);
note('20M loop iterations', r.ok, `${r.ms} ms ${JSON.stringify(r.result ?? r).slice(0, 100)}`);

// 9) output flood
r = await call('run', 'for (int i = 0; i < 200000; i++) System.Console.WriteLine("line " + i);', 60000);
note('200k lines of output', r.ok, `${r.ms} ms stdout length ${r.result?.stdOut?.length}`);

// 10) endless loop: terminate the worker, then recover
r = await call('run', 'while (true) { }', 3000);
note('endless loop is stopped by terminate()', r.timedOut === true && (await call('alive')) === false, JSON.stringify(r));
await call('start');
const t1 = Date.now();
const init2 = await call('init');
note('worker restart after terminate', init2.ok, `in-worker ${init2.ms} ms, wall ${Date.now() - t1} ms (browser cache warm)`);
r = await call('run', 'System.Console.WriteLine("alive again");', 20000);
note('runs again after restart', r.ok && r.result?.success && /alive again/.test(r.result.stdOut), '');

// 11) resource abuse
r = await call('run', 'void F(int n) { F(n + 1); } F(0);', 30000);
note('stack overflow', null, JSON.stringify(r).slice(0, 300));
if (r.timedOut || !(await call('alive'))) { await call('start'); await call('init'); }
r = await call('run', 'var l = new System.Collections.Generic.List<byte[]>(); for (int i = 0; i < 200; i++) l.Add(new byte[20_000_000]); System.Console.WriteLine("allocated");', 30000);
note('memory hog (4 GB request)', null, JSON.stringify(r).slice(0, 300));

await browser.close();
server.kill();
const fails = out.filter((o) => o.ok === false).length;
console.log(fails ? `${fails} FAILED` : 'NO HARD FAILURES');
process.exit(0);
