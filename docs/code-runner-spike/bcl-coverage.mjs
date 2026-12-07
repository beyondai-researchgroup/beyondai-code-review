// How much of the everyday BCL surface is missing from the trimmed reference set? Each snippet is only compiled (diagnostics), not run.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const here = new URL('.', import.meta.url).pathname.replace(/^\//, '');
const server = spawn('node', [here + 'serve.mjs'], { env: { ...process.env, PORT: '4414' }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch();
const page = await (await browser.newContext()).newPage();
await page.goto('http://localhost:4414/');
await page.waitForFunction(() => window.spikeReady === true);
const call = (fn, ...args) => page.evaluate(([f, a]) => window.spike[f](...a), [fn, args]);
await call('start');
await call('init');

const U = 'using System; using System.Linq; using System.Collections.Generic; using System.Text; using System.Globalization; ';
const snippets = [
  // strings
  'var s = "a,b,c".Split(\',\');', 'var s = string.Join(", ", new[]{"a","b"});', 'var s = "abc".Substring(1,1);', 'var s = "abc".Replace("a","b");', 'var s = "abc".ToUpper().ToLower();',
  'var s = "5".PadLeft(3, \'0\');', 'var b = "abc".Contains("b");', 'var i = "abc".IndexOf(\'b\');', 'var s = " a ".Trim();', 'var b = "abc".StartsWith("a") && "abc".EndsWith("c");',
  'var s = string.Format("{0}-{1}", 1, 2);', 'var s = $"{1.5:F2} {DateTime.Now.Year}";', 'var c = "abc".ToCharArray(); Array.Reverse(c); var s = new string(c);', 'var b = string.IsNullOrEmpty("x") || string.IsNullOrWhiteSpace(" ");',
  'var n = "abc".Length; var ch = "abc"[0]; var cmp = string.Compare("a", "b", StringComparison.Ordinal);', 'var s = "abc".Insert(1, "x").Remove(0, 1);', 'var r = "a b".Split(new[]{\' \'}, StringSplitOptions.RemoveEmptyEntries);',
  // numbers
  'var i = int.Parse("5"); var ok = int.TryParse("x", out var j);', 'var d = double.Parse("1.5", CultureInfo.InvariantCulture);', 'var s = (1.2345).ToString("F2", CultureInfo.InvariantCulture);', 'var i = Convert.ToInt32("7"); var s = Convert.ToString(5);',
  'var m = Math.Max(1,2) + Math.Min(1,2) + Math.Abs(-1) + Math.Pow(2,3) + Math.Sqrt(4) + Math.Round(1.5) + Math.Floor(1.2) + Math.Ceiling(1.2);', 'long l = long.MaxValue; decimal dm = 1.5m; var x = (int)l;',
  'var r = new Random(1); var n = r.Next(1, 10); var d = r.NextDouble();', 'var b = int.MaxValue; var c = checked(b + 0);', 'var big = System.Numerics.BigInteger.Parse("123");',
  // collections
  'var l = new List<int>{3,1,2}; l.Add(4); l.Sort(); l.Reverse(); l.RemoveAt(0); l.Insert(0, 9); var c = l.Contains(1); var f = l.Find(x => x > 1); var fa = l.FindAll(x => x > 1);',
  'var d = new Dictionary<string,int>(); d["a"] = 1; d.Add("b", 2); var ok = d.TryGetValue("a", out var v); var k = d.Keys; var vals = d.Values; foreach (var kv in d) { var a = kv.Key; }', 'var h = new HashSet<int>{1,2}; h.Add(3); var c = h.Contains(2);',
  'var q = new Queue<int>(); q.Enqueue(1); var x = q.Dequeue(); var p = q.Peek();', 'var s = new Stack<int>(); s.Push(1); var x = s.Pop();', 'var a = new int[3]; Array.Sort(a); var i = Array.IndexOf(a, 1); Array.Copy(a, a, 1); var l = a.Length;',
  'var a = new int[2,2]; var l = a.GetLength(0);', 'var ll = new LinkedList<int>(); ll.AddLast(1);', 'var sd = new SortedDictionary<int,int>(); var sl = new SortedList<int,int>(); var ss = new SortedSet<int>();',
  'var t = (1, "a"); var (a, b) = t;', 'var list = new List<string>(); list.ForEach(x => { });', 'var arr = new List<int>{1}.ToArray(); var ro = new List<int>{1}.AsReadOnly();',
  // linq
  'var r = new[]{1,2,3}.Where(x => x > 1).Select(x => x * 2).OrderBy(x => x).ToList();', 'var r = new[]{1,2,3}.Sum() + new[]{1,2}.Max() + new[]{1,2}.Min() + (int)new[]{1,2}.Average() + new[]{1}.Count();',
  'var g = new[]{1,2,3}.GroupBy(x => x % 2).ToDictionary(x => x.Key, x => x.Count());', 'var r = new[]{1,2,3}.Aggregate((a, b) => a + b); var f = new[]{1}.First(); var any = new[]{1}.Any(); var all = new[]{1}.All(x => x > 0);',
  'var r = new[]{1,2,3}.Skip(1).Take(1).Distinct().Reverse().Concat(new[]{4}).Zip(new[]{1}, (a, b) => a + b).ToArray();', 'var r = Enumerable.Range(0, 3).Select(i => i * i).ToList(); var s = Enumerable.Repeat("a", 3);',
  'var r = new[]{"a","b"}.OrderByDescending(x => x).ThenBy(x => x).FirstOrDefault(); var l = new[]{1}.LastOrDefault(); var e = new[]{1}.SingleOrDefault();',
  // text / io
  'var sb = new StringBuilder(); sb.Append("a").AppendLine("b").Append(1).Insert(0, "x"); var s = sb.ToString(); var l = sb.Length;', 'var sw = new System.IO.StringWriter(); sw.Write("a"); sw.WriteLine("b"); var s = sw.ToString();',
  'var sr = new System.IO.StringReader("a\\nb"); var l = sr.ReadLine(); var rest = sr.ReadToEnd();', 'var m = System.Text.RegularExpressions.Regex.IsMatch("a1", "[a-z][0-9]"); var r = System.Text.RegularExpressions.Regex.Replace("a1", "[0-9]", "x");',
  'var j = System.Text.Json.JsonSerializer.Serialize(new[]{1}); var o = System.Text.Json.JsonSerializer.Deserialize<int[]>(j);', 'var bytes = Encoding.UTF8.GetBytes("a"); var s = Encoding.UTF8.GetString(bytes);', 'var p = System.IO.Path.Combine("a", "b");',
  'System.IO.File.WriteAllText("a.txt", "x");',
  // language features
  'record P(string N, int A); var p = new P("a", 1) with { A = 2 };', 'interface IA { int F(); } class B : IA { public int F() => 1; } IA x = new B();', 'abstract class A { public abstract int F(); } class B : A { public override int F() => 1; } A a = new B();',
  'enum E { A, B } var e = E.A; var s = e.ToString(); var p = Enum.Parse<E>("B"); var v = Enum.GetValues<E>();', 'var o = (object)5; var s = o switch { int i when i > 3 => "big", int => "small", _ => "other" };',
  'Func<int,int> f = x => x + 1; Action a = () => { }; Predicate<int> p = x => x > 0; var r = f(1);', 'try { throw new ArgumentException("x"); } catch (ArgumentException ex) when (ex.Message == "x") { } finally { }',
  'int? n = null; var v = n ?? 5; var h = n.HasValue; string s = null; var l = s?.Length;', 'struct S { public int X; } var s = new S { X = 1 };', 'class G<T> where T : class { public T V; } var g = new G<string>();',
  'var t = Task.Run(() => 1); var r = t.Result; Task.WhenAll(t).Wait();', 'async Task<int> F() { await Task.Delay(1); return 1; } var r = F().GetAwaiter().GetResult();', 'var lk = new object(); lock (lk) { }', 'var th = new System.Threading.Thread(() => { }); th.Start(); th.Join();',
  'var sw = System.Diagnostics.Stopwatch.StartNew(); var ms = sw.ElapsedMilliseconds;', 'var d = DateTime.Now; var s = d.ToString("yyyy-MM-dd"); var t = TimeSpan.FromSeconds(1); var u = DateTime.UtcNow.AddDays(1);', 'var g = Guid.NewGuid().ToString();', 'var s = Environment.NewLine + Environment.MachineName;',
  'var c = char.IsDigit(\'1\') && char.IsLetter(\'a\') && char.IsUpper(\'A\'); var u = char.ToUpper(\'a\');', 'var s = Console.ReadLine();', 'Console.Write("a");', 'Console.WriteLine("{0}", 1);', 'Console.WriteLine();', 'Console.WriteLine(1); Console.WriteLine("a"); Console.WriteLine(1.5);',
  'var t = typeof(int).Name; var o = new object().GetType().FullName; var h = "a".GetHashCode();', 'var a = new int[]{1}; var s = string.Concat(a); var c = a.Clone();', 'GC.Collect(); var m = GC.GetTotalMemory(false);', 'var e = new Exception("a"); var s = e.StackTrace + e.Message + e.ToString();',
  'IEnumerable<int> Gen() { yield return 1; } foreach (var x in Gen()) { }', 'var i = new System.Collections.ArrayList(); i.Add(1);', 'var w = new WeakReference(new object());', 'Environment.Exit(0);',
];
let ok = 0;
const bad = [];
for (const sn of snippets) {
  const r = await call('diag', U + sn.replace(/\\\\n/g, '\\n'));
  const errs = (r.diagnostics ?? []).filter((d) => d.severity === 'Error');
  if (errs.length) bad.push([sn.slice(0, 90), errs.map((e) => e.id + ' ' + e.message.slice(0, 70)).slice(0, 2).join(' | ')]); else ok++;
}
console.log(`compiles: ${ok}/${snippets.length}`);
for (const [s, e] of bad) console.log('MISSING:', s, '=>', e);
await browser.close();
server.kill();
