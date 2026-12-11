# Demo: celo istraživanje na localhost-u

Istraživanje **BeyondAI - Demo research** (PROTOCOL), jedan ispitanik (`demo01`). Admin portal je istraživač, ostale aplikacije su ispitanik.

## Pokretanje (sve na lokalnoj bazi 127.0.0.1:5434)

Svaki Node API se pokreće sa `LOCAL_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5434/beyondai_dev`, Code Review backend sa
`Study__DatabaseUrl` na istu adresu i `Eeg__Enabled=false` (bez recordera svaki poziv čeka 2 s). Za pravi mejl admin API treba
`GMAIL_USER` / `GMAIL_APP_PASSWORD` (lokalni SMTP); za probni prolaz `MAIL_RELAY_URL=http://localhost:4399 MAIL_RELAY_SECRET=x` i
`node docs/demo/fake-mail-relay.mjs 4399` hvata mejlove umesto slanja.

| Aplikacija | Frontend | API |
|---|---|---|
| Admin portal | 4302 | 4312 |
| Forms (pristanak, materijal) | 4306 | 4316 |
| Booking | 4309 | 4319 |
| Demografski upitnik | 4305 | 4315 |
| REI-40 / Big Five | 4300 / 4301 | 4310 / 4311 |
| NASA-TLX | 4201 | 4000 (`npm run serve:db`) |
| Code Review | 4202 | 5000 |
| Video (statički) | | 4390 (`node docs/demo/static-media.mjs`) |

## Priprema podataka

```
GH_TOKEN=<token repozitorijuma> node docs/demo/seed-demo.mjs --name "BeyondAI - Demo research" --email <mejl ispitanika> --participant demo01
```

Pravi istraživanje, grupu „Demo“, dva PR-a (Sesija 1 AI režim (u kodu Hybrid) = PR #5, Sesija 2 Report = PR #9), protokol od 9 koraka, PDF i termine
(Sesija 1: danas 18:00, 19:00, 20:00; Sesija 2: sutra 18:00), uvozi ispitanika. Ispitanik **nije pokrenut**.

## Tok demoa

1. Admin: Učesnici → `demo01` → **Pokreni protokol** → stiže mejl „Informisani pristanak“ (tekst kao u Pilot istraživanju).
2. Posle pristanka → mejl sa izborom termina Sesije 1 → potvrda mejlom.
3. Posle potvrde → jedan mejl sa tri sekcije: **Uvodni materijal** (video i PDF na jednoj stranici), **NASA-TLX** za Intro sesiju i **tri upitnika**
   (demografski, Upitnik 1, Upitnik 2). Upitnici ne zaustavljaju tok, ali moraju biti popunjeni pre sesije.
4. Kad je uvodni materijal pogledan i NASA-TLX popunjen → mejl sa linkom ka Code Review aplikaciji (ona čeka na početnom ekranu).
5. Admin: **Sesije u laboratoriji** (ili stranica učesnika) → **Otvori sesiju** (odbija se dok nešto od prethodnog nedostaje) → učesnik prvo prolazi proveru signala (dve glave, vi kliknete „Nastavi“ na njegovom ekranu; na početku dana i pre Sesije 2), pa podešavanje instrumenta (4:30, pauza 30 s)
   → kad je gotovo **Pusti na review**.
6. Sesija 1 (AI režim) → odluka → NASA-TLX → post-session upitnik → odmah booking Sesije 2 (razmak 120 min) → zahvalnica.

Stranica učesnika prikazuje redom: pristanak, zakazivanje Sesije 1, uvodni materijal, NASA-TLX, upitnike, **Sesija 1** (baseline, pregled koda, NASA-TLX,
post-session upitnik), zakazivanje Sesije 2, **Sesija 2**. Osvežava se na 5 s. EEG uživo: meni „EEG uživo“ (traži recorder; `EEG_SIMULATE=1` šalje probne podatke).

Ispravke primenjene na postojeće istraživanje bez gubitka stanja: `update-demo-343.sql`.

## Dodatno (2026-11-30)

- **Reset ispitanika na početak** (istraživanje i protokol ostaju): `docker exec -i beyondai-protocol-pg psql -U postgres -d beyondai_dev -v ON_ERROR_STOP=1 -v rid=343 -v pid=demo01 < reset-demo.sql`.
- **Post-experiment upitnik** je poslednji korak protokola (`Config.afterReviewSession: 2`): otvara se odmah posle post-session upitnika Sesije 2. Za već pripremljeno istraživanje: `node post-experiment.mjs --research 343`.
- Svi termini su u **Laboratoriji ITC 03** (uživo). NASA-TLX se podešava u Konfiguraciji (računanje skorova, ponderisanje).
- Faze „oči otvorene“ i „oči zatvorene“ u baseline-u ne prikazuju ništa (prazan prostor u okviru izgleda aplikacije).

## Posle demoa (2026-12-01): šest izmena

Skripte: `apply-post-demo.mjs` (primenjuje izmene na već napravljeno istraživanje 343), `make-slots.mjs` (nove termine kad stari prođu), `reset-demo.sql` (vraća `demo01` na početak),
`post-demo-test.mjs` + `post-demo-test2.mjs` (API provera, admin API sa lažnim relejem), `ui-post-demo.mjs` i `ui-tlx-popup.mjs` (Playwright).

- Ispitanik nigde ne vidi reč „baseline“: koristi se „Podešavanje instrumenta“ / „Instrument setup“ (admin isto).
- Nema online Introa (video + PDF + samostalni NASA-TLX). Intro je tutorijal na početku prve sesije (korak „Eksperimentalne sesije“, `Config.labIntro`), na jednostavnom PR-u
  (`IsIntro` red u `ResearchPrConfig`, PR #2); posle odluke ide NASA-TLX bez upitnika o sesiji, pa podešavanje instrumenta i prva sesija. Istraživač i dalje otvara samo „Sesiju 1“.
- Ispitanik dobija samo dva mejla: pristanak, pa jedan „sledeći koraci“ sa dugmetom na njegovu stranicu napretka (`/p/<token>` u forms aplikaciji, `Research.UseProgressPortal`).
  Svi koraci se otvaraju sa te stranice; „Eksperimentalne sesije“ su jedna stavka bez dugmeta; završni upitnik je posebna poslednja stavka. Potvrde zakazivanja (booking) i dalje stižu.
- NASA-TLX za ovo istraživanje je skraćen (`TlxIncludeWeightings = false`), umesto trake „Rezultati sačuvani“ je prozorčić.
- Admin: „Eksperimentalne sesije“ su jedna stavka u timeline-u ispitanika; klikom se otvara tok (Intro, otvaranje sesije, podešavanje instrumenta, puštanje, pregled, NASA-TLX, upitnik, zakazivanje sesije 2, sesija 2, završni upitnik).
- Informisani pristanak ima dugme „Ne želim da učestvujem“ (druge boje) sa potvrdom; odbijanje isključuje ispitanika (`ExclusionReason = 'CONSENT_DECLINED'`) i niko mu više ništa ne šalje.
- Termini za zakazivanje: `node make-slots.mjs --day 1` pravi nove (protokol ne šalje stranicu za zakazivanje bez slobodnog termina u budućnosti).


## Questionnaires of the demo (revised 2026-12-02)

`node demographic-demo.mjs --research 343` replaces the demographic questions (14, four of them conditional on "do you have industry experience?"), `node post-experiment.mjs --research 343` brings the post-experiment questionnaire up to date; `seed-demo.mjs` does both for a new demo. The post-session questionnaire ("Kratak follow-up") is a fixed form of the NASA-TLX app: version 2 for protocol researches, version 1 for classic ones.
Tests: `demographic-conditions-test.mjs`, `ui-demographic-conditions.mjs <dir>`, `ui-post-session-v2.mjs <dir>`.

## Reference reviewer (one person, 10 PRs, timed)

`node seed-reference-reviewer.mjs` makes a separate research for the owner of the reviewed repository: PRs #5 to #14 one after another, each started by the reviewer, Report and AI mode mixed, no NASA-TLX.
It prints the personal link (`http://localhost:4202/?link=...`). Needs the admin API (4312), the Code Review backend (5000, `Study__DatabaseUrl` on the local DB) and the app (4202).
The researcher sees the times in the admin portal under Results, "Vremena pregleda" (median, mean, 90th percentile, CSV). `ref-reviewer-test.mjs <researchId> <participantId>` and `ui-ref-reviewer.mjs <dir> <researchId> <participantId>` test it on a fresh research.
