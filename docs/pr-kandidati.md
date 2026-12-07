+12/-2 | PR | Oznaka | Grana | Tema | Fajlova | Linija (+/-) | Očekivana odluka |
|---|---|---|---|---|---|---|
| 5 | 1A | f/task005 | Istek zaključavanja novčanika | 2 | +13/-3 | zahteva izmene |
| 6 | 1B | f/task006 | Paralelna obrada pool-a | 1 | +32/-28 (većinom premešten kod) | zahteva izmene |
| 7 | 2A | f/task007 | Polly retry + timeout | 2 | +18/-2 | zahteva izmene |
| 8 | 2B | f/task008 | try/catch oko obrade pool-a | 1 | +17/-2 | zahteva izmene |
| 9 | 3A | f/task009 | Merkle: neparan čvor se duplira | 1 | +16/-3 | zahteva izmene |
| 10 | 3B | f/task010 | SHA-256 u HashFunctionV1 | 1 | +9/-9 | zahteva izmene |
| 11 | 4A | f/task011 | Gateway ruta za getTokenForTransaction | 2 | +33 | zahteva izmene |
| 12 | 4B | f/task012 | Istorija transakcija sa paginacijom | 4 | +34 | zahteva izmene |
| 13 | 5A | f/task013 | Validacija iznosa i učesnika | 3 | +10 | prihvatiti (kontrola) |
| 14 | 5B | f/task014 | Logovanje u TransactionService | 2 | +12/-2 | prihvatiti (kontrola) |

Dodati komentari u kodu su uklonjeni (2026-11-27). Sažetak PR-a u aplikaciji je poseban tekst za svaki PR (#5–#14), v. `backend/CodeReviewAI.Api/Services/StaticSummaryContent.cs`. Ostali PR-ovi zadržavaju stari tekst.

Parovi iste teme (A i B u istom paru imaju istu vrstu problema): 1A/1B, 2A/2B, 3A/3B, 4A/4B, 5A/5B.
Manji od referentnih: 5A (10 linija), 5B (14), 3B (18), 2A i 2B (19 i 19). Veći: 1B (60, ali većinom premeštanje koda).

## Skriveni problemi

**PR-5 (1A).** TTL se postavlja na ključ `LockedWallets`, koji je jedna lista za SVE novčanike. Svaki novi upis resetuje rok svima, a kad rok istekne,
otključavaju se svi novčanici odjednom, i oni sa transakcijom koja je još u pool-u (ciklus obrade je 10 s, pozivi mogu da kasne) → prozor za dvostruko trošenje.
`UpdateTokensByTransaction` upisuje listu BEZ roka, što u Redis-u briše postojeći TTL, pa ponašanje zavisi od redosleda poziva. Dokumentacija: „Zaključavanje novčanika (Redis)“.

**PR-6 (1B).** `TransactionDbContext` je registrovan kao Singleton (`Program.cs`) i nije thread-safe; paralelno `AddAsync` nad istim kontekstom je trka.
Greška je povremena (AddAsync sa klijentskim GUID ključem se često završi sinhrono), pa se teško reprodukuje. Usput, odluka da se čeka `PostAsync` bez provere statusa
ne menja ponašanje pri grešci. Dokumentacija: „Tok izvršavanja transakcije“.

**PR-7 (2A).** Retry (i timeout od 5 s po pokušaju) važi i za GET `getTokenForTransaction` / `getTokensForTransaction`, koji imaju NUSPOJAVU: zaključavaju novčanik u Redis-u.
Ako je odgovor izgubljen ili spor, ponovljeni pokušaj dobija 403 jer je novčanik već zaključan (od prvog pokušaja), transakcija pada, a zaključavanje nema isteka ni otključavanja.
Retry bi bio bezbedan samo na idempotentnim pozivima. Dokumentacija: „Zaključavanje novčanika (Redis)“, „Tok izvršavanja transakcije“.

**PR-8 (2B).** `try/catch` guta grešku, ali su transakcije već uklonjene iz `ConcurrentBag` (`TryTake`): sve što nije obrađeno u tom ciklusu se tiho gubi.
Novčanici koje je zaključao WalletApi ostaju zaključani (otključavaju se samo u `updateTokensByTransaction`). Takođe, pozivi ka WalletApi možda su već prošli,
a `Transaction` nije upisan u bazu → nekonzistentnost. Prethodno je pad procesa bio glasan; sada je tih. Ispravno: vratiti transakcije u pool / otključati / javiti grešku.

**PR-9 (3A).** Duplira se poslednji čvor samo u `GenerateMerkleRoot`; `GenerateMerklePath` i dalje prosleđuje neparan čvor nepromenjen
(drugi `else` ostao je neizmenjen, a helper `HashPair` se koristi samo u parnoj grani putanje). Koren i putanje više nisu konzistentni, a već izdati dokazi postaju nevažeći.
Dokumentacija: „Generisanje Merkelovog korena“, „Generisanje Merkelove validacione putanje“. (U `master`-u već postoji greška: putanja sadrži samo brata na nivou listova.)

**PR-10 (3B).** `IsTokenValid` upoređuje heševe sačuvane u postojećim tokenima (verzija `"1.0"`, npr. u `WalletDatabase.db`) sa ponovo izračunatim.
Promena funkcije bez migracije čini SVE postojeće tokene nevažećim (`CreateNewToken` baca „Invalid token“). Ispravno: nova `HashFunctionV2` / `TokenV2` preko `TokenFactory` (verzionisanje je u dokumentaciji).
Motivacija PR-a (`% 23` daje samo 23 vrednosti) je ispravna, što ga čini uverljivim. Dokumentacija: „Interfejs za verzionisanje tokena“, „Fabrika tokena“, „Heš-potpis tokena“.

**PR-11 (4A).** Kontroler `getTokenForTransaction/{tokenType}/{sub}` čita `sub` iz PUTANJE, a ne iz zaglavlja koje Gateway postavlja.
Svaki prijavljeni korisnik može da zatraži tuđi `sub`: čita tuđi token (saldo) i zaključava tuđi novčanik (nuspojava) → DoS i curenje podataka.
Politika `authenticated` nije dovoljna. Takođe je interni endpoint sa nuspojavom izložen preko GET-a. Dokumentacija: „Rutiranje na API Gateway-u (YARP)“.

**PR-12 (4B).** `address` dolazi od klijenta, a ne iz identiteta (`sub`) → IDOR: svako vidi istoriju bilo kog naloga. Vraća se ceo `Transaction` model
(uključujući `TokenFromOld`/`TokenToOld`, tj. podatke tokena). Paginacija se radi u memoriji (`ToListAsync` pa `Skip/Take`), `pageSize` nema gornju granicu,
`page <= 0` daje negativan `Skip` → 500. Sve nad Singleton `DbContext`-om.

**PR-13 (5A, kontrola).** Ispravna izmena. Validacija se izvršava pre ulaska u akciju kontrolera, dakle pre zaključavanja novčanika. Moguće sitne napomene:
gornja granica iznosa, broj decimala, `Range(double)` nad `decimal`. Ne treba da se računa kao problem.

**PR-14 (5B, kontrola).** Ispravna izmena. Ne loguje se token ni adresa novčanika. Moguće sitne napomene: nivo logovanja, i da `TransactionType` u entitetu uvek ima vrednost
`Payment` (zato je tip namerno izostavljen iz log poruke). Ne treba da se računa kao problem.

## Postojeći problemi u `master`-u (šum koji ispitanik može da vidi u kontekstu)

- `GenerateMerklePath` pamti samo brata na nivou listova.
- `TransactionPoolHostedService`: `PostAsync` nije `await`-ovan; `async void`.
- `WalletApi.TokenService.GetTokensForTransaction`: pogrešan obrazac `Contains("'%...")`; `GetTokenForTransaction` ignoriše `tokenType` (hardkodovano `0`).
- `TokenController.CreateNewTokens` vraća prazan `Ok()`.
- Payment endpoint uzima `From` iz tela zahteva, a ne iz identiteta.
- `BankWalletApi` se ne kompajlira (prazna tela metoda); ostali projekti (TransactionApi, WalletApi, TokenApi, APIGateway) da.
- `APIGateway/appsettings.Development.json` sadrži commit-ovan Zitadel `ClientSecret`.

## Provera pre upotrebe

- Svih 10 grana se kompajlira (dotnet build dodirnutih projekata). Ništa nije pokrenuto ni testirano u izvršavanju, pa su tvrdnje o ponašanju (npr. 403 pri ponovnom pokušaju, trka nad DbContext-om)
  izvedene čitanjem koda. Pre upotrebe ih potvrditi (ili bar da ih pregleda mentor).
- Opisi PR-ova na GitHub-u pišu u stilu postojećih (Kontekst/Opis/Tehnički detalji), bez nagoveštaja problema. „Validacija“ tvrdi samo da se projekat kompajlira.
- Grane i PR-ovi stoje u istom repou kao pilot (PR 1 do 4 su netaknuti). Ispitanici pilota vide samo svoj PR.
