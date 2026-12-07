# Programerski zadaci: faza 0, probna izvodljivost C# u browseru (2026-11-08)

Cilj: da li učesnik može da piše C# u browseru, da dobija greške sintakse uživo, da pokrene program (Run) i da se to izvršava
bez servera i bez Docker-a (dakle i na Vercelu). Ovde je recept i skripte probe, da se ne izgube iz privremenog foldera.

## Zaključak: izvodljivo, ali ne sa gotovim paketom

Osnova je [WasmSharp](https://github.com/JakeYallop/WasmSharp) (Apache-2.0): Roslyn kompajler + .NET runtime u WebAssembly-ju. Paket `@wasmsharp/core` je izgrađen sa
`PublishTrimmed=true`, pa su iz osnovne biblioteke izbačeni članovi koje autor nije nabrojao. Merenje: **60 od 85** tipičnih poziva se kompajlira. Nedostaju
`Console.Write`, `Console.WriteLine()`, `Console.ReadLine` (nema ulaza), `$"{x:F2}"`, LINQ `Average`/`Sum`, `List.Find`/`ForEach`, `Queue.Peek`, `Regex.IsMatch`,
`Stopwatch.ElapsedMilliseconds`, `Convert.ToString(int)`, `JsonSerializer.Deserialize`... Za studentske programe nije upotrebljivo.

**Rešenje: sopstvena netrimovana izgradnja** istog C# hosta (`WasmSharp.Core.Untrimmed.csproj`: izvori iz repozitorijuma + `PublishTrimmed=false`,
`SatelliteResourceLanguages=en`). Radi bez `wasm-tools` workload-a, samo sa .NET 10 SDK. Merenje: **77 od 85** (preostalih 8 su greške u pisanju testa), tj. sve realno prolazi.

## Merenja (lokalno, Chromium, headless)

| | trimovan paket | netrimovan |
|---|---|---|
| preuzimanje (gzip, izmereno) | 22,6 MB (sa svim jezicima prevoda) | **19,4 MB** (brotli 17,1 MB, samo engleski) |
| inicijalizacija | 3,2 s | 6,4 s (ponovo, sa kešom: 5,7 s) |
| prvo pokretanje programa | 2,5 s | 3,7 s |
| kasnija pokretanja | 45 ms | 70 ms |
| provera sintakse uživo (dijagnostika) | 30 do 120 ms | 59 do 129 ms, tačna pozicija greške |
| `Fib(27)`, 20 miliona iteracija | | 14 ms, 222 ms |

Ponašanje: ispis programa se hvata; neuhvaćen izuzetak daje tekst u `stdErr`; `OutOfMemoryException` se hvata; beskonačna petlja i stack overflow
se prekidaju gašenjem worker-a (`worker.terminate()`, ponovo pokretanje ~6 s); `Console.Error` se ne hvata.

## Prepreke i kako su rešene

1. `dotnet.js` iz .NET 10 statički uvozi `.dll`/`.wasm`/`.dat` kao module (za bundlere). Browser ih ne može učitati direktno, pa se worker pakuje sa
   `esbuild` (loader `file` za te ekstenzije, `[dir]/[name]` da se ne sudare prevodi): `build-runner.mjs`.
2. Paket sam uvozi `comlink` sa `unpkg.com` i pravi svoj worker bez prekida. Koristi se samo `WasmSharpWorker` unutar sopstvenog worker-a
   (`entry-worker.js`) kome stranica može da pozove `terminate()`. Rukovalac poruka mora da se postavi pre bilo kog `await` na vrhu modula.
3. Ulaz (stdin) ne postoji u gotovom paketu. U netrimovanoj verziji radi `[ModuleInitializer]` koji poziva `Console.SetIn(new StringReader(ulaz))`, dodat
   na kraj koda (brojevi linija se ne pomeraju); za produkciju ide u sopstveni host (`run(code, stdin)`).
4. Pronađeno u hostu, popravlja se u sopstvenoj verziji (izvor je mali): `static void Main()` bez parametara pada (`TargetParameterCountException`, host uvek
   zove `Main(string[])`); `Environment.Exit` visi; ispis velikog obima je spor (200 hiljada linija = 19 s), pa treba ograničenje veličine.

## Pokretanje

```
dotnet publish WasmSharp.Core.Untrimmed.csproj -c Release -o publish      # u praznom folderu sa C# izvorima hosta
node build-runner.mjs                                                     # esbuild paket worker-a
node serve.mjs                                                            # statički server probe
node behaviour-probe.mjs / bcl-coverage.mjs                               # Playwright probe
```
