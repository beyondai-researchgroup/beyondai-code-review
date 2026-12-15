# Laboratorijski dan: kako se pokreće studija sa EEG uređajem

Za protokol sa dve review sesije (AI asistent i dokumentacija), baseline pre svake sesije i EEG snimak po sesiji. Sesije se sprovode na laptopu istraživača, pa
aplikacije koje učesnik koristi tokom sesije rade lokalno na tom laptopu. Admin portal i aplikacije koje učesnik radi kod kuće (pristanak, zakazivanje, materijal,
upitnici) mogu ostati u oblaku.

## Lab dan sa lokalnom bazom (od 2026-12-07, ovako se radi)

Ispitanici kod kuće rade sve online (Neon). Na laptopu sve radi nad **lab bazom** (lokalna kopija jednog istraživanja sa istim ID-jevima), a rezultati idu u Neon tek kad pritisnete dugme.

1. Pokrenite Docker Desktop, pa u folderu `admin-dashboard-andrejkatin`: `npm run lab` (pravi lab bazu ako je nema, preuzme istraživanje 97, pokrene aplikacije i recorder).
   Ispitanik na drugom uređaju u istoj mreži: `npm run lab -- --lan <IP laptopa>`. Gašenje: `npm run lab:stop`. Drugo istraživanje: `--research <id>`. Logovi: `lab-logs/`.
2. Pre dolaska ispitanika na stranici **Sesije u laboratoriji** kliknite **Preuzmi sa Neon-a** (da stignu pristanak, termin i upitnici popunjeni u međuvremenu).
   Sesija se ne otvara dok ispitanik nije popunio demografski upitnik, REI-40 i Big Five.
3. Posle sesije kliknite **Prenesi u Neon**. Prenosi se samo ono što se u laboratoriji promenilo: stanje sesija, podešavanje instrumenta, odluka, poruke, log, EEG snimak, NASA-TLX, upitnici i završen korak.
   Ako EEG snimak stigne posle prenosa, dugme se ponovo aktivira.
4. Preuzimanje je blokirano dok postoji neprenet rezultat. Bez interneta se sve čuva lokalno i prenosi kasnije.

Sa lab servera se **ne šalju mejlovi**; uvoz ispitanika i slanje rade se u online adminu. Komentari i checkliste na terminima eksperimentalnih sesija se ne prenose.
Posle promene šeme baze: `npm run lab -- --rebuild-db`. Test celog toka bez diranja Neon-a: `node docs/demo/lab-sync-test.mjs`, pa `node docs/demo/ui-lab-sync.mjs`.

## Šta radi gde

| Deo | Gde | Zašto |
|---|---|---|
| Admin portal | oblak ili lokalno | istraživač otvara sesije sa stranice učesnika |
| Pristanak, zakazivanje, uvodni materijal (forms), demografski, REI-40, Big Five, NASA-TLX standalone | oblak | učesnik ih radi kod kuće |
| Code Review backend + frontend | **laptop sa uređajem** | šalje markere EEG recorderu na `localhost:5900` |
| NASA-TLX (frontend + `serve:db`) | **laptop sa uređajem** | posle sesije zaustavlja (pauzira) snimanje i vraća učesnika |
| Forms (frontend + API) | laptop sa uređajem | završni upitnik se otvara odmah posle sesije 2 |
| EEG recorder (`EmotivEEG_DataCollecting`) | laptop sa uređajem | |

Sve lokalne aplikacije moraju koristiti **istu bazu kao admin** (`Study__DatabaseUrl`, `DATABASE_URL`/`LOCAL_DATABASE_URL`).

## Podešavanje

- Code Review backend: `Eeg:Enabled=true` (već u `appsettings.Development.json`), `Eeg:ControlUrl` ostaje `http://localhost:5900`.
- NASA-TLX: `EEG_CONTROL_ENABLED=true`, `EEG_CONTROL_URL=http://localhost:5900`, `PROTOCOL_ENGINE_URL` i `PROTOCOL_ENGINE_SECRET` (admin).
- Admin: `LAB_CODE_REVIEW_URL` je adresa Code Review frontend-a na laptopu (podrazumevano `http://localhost:4202`); `FORMS_APP_URL` adresa forms aplikacije
  koju učesnik otvara posle sesije 2.
- Recorder: `EEG_LIVE_SECRET` (za stranicu EEG uživo). Pokreće se jednom za ceo dan; svaka sesija otvara sopstveni CSV
  (`<vreme>_P<učesnik>_S<sesija>_emotiv_eeg_signals.csv` u `C:\EmotivData\`).

## Tok jedne sesije

1. Učesnik je u laboratoriji, uređaj je postavljen. Na stranici **EEG uživo** proverite da su sve elektrode zelene.
2. Na stranici učesnika (Učesnici, klik na učesnika) kliknite **Otvori sesiju**. Otvara se novi tab sa Code Review aplikacijom i ličnim linkom.
   Dugme je zaključano dok prethodna sesija nije završena i dok ne prođe minimalni razmak (podrazumevano 120 minuta, podesivo u koraku protokola).
3. **Postavljanje uređaja i provera signala** (samo istraživanje sa EEG-om; na početku laboratorijskog dana, pre Introa, i pre Sesije 2; Sesija 1 posle Introa je nema): učesnik prvo vidi uputstvo kako se postavlja uređaj (četiri crteža, srpski ili engleski) i pritiska „Uređaj je postavljen, nastavi“. Zatim na svom ekranu vidi samo dve glave (kontakt elektroda i kvalitet EEG signala, uživo po elektrodi).
   Kad je signal stabilan, **vi** kliknete **Nastavi** na učesnikovom ekranu. Dugme se odbija dok uređaj nije povezan sa portalom. Dugme „Pusti na review“ u adminu čeka da se provera i podešavanje završe.
   Isključuje se u koraku protokola (`signalCheck: false`).
4. Učesnik prolazi vođeno podešavanje instrumenta: oči otvorene, oči zatvorene, pauza (30 s), čitanje u tišini, prekucavanje teksta (ostale faze po 1 minut, ukupno 4:30). Aplikacija sama šalje markere
   `BASELINE_<FAZA>_START/END` i pokreće novi EEG fajl. Faze se smenjuju same: jedan isti zvučni signal označava kraj jedne i početak sledeće (učesnik ne klika ništa posle prvog "Počni merenje"). Početak svake faze se računa od trenutka signala, a prvih 5 s svake faze se ionako izostavlja iz analize.
5. Posle baseline-a učesnik radi review (režim i PR prema sekvenci njegove grupe), pa NASA-TLX i kratak upitnik o sesiji. Recorder se pauzira (ne gasi).
6. Posle sesije 2 učesnik se odmah vodi na završni upitnik (korak Upitnik sa uključenim "Otvori odmah").

## Posle sesije

- Otpremite oba CSV fajla na stranici učesnika (Učesnici, detalj, EEG): izbor sesije (AI ili Dokumentacija), pa otpremanje. Stranica odmah prikazuje faze baseline-a i
  zadatak sa primarnom merom (frontalni theta / parijetalni alpha Pz), udelom upotrebljivog signala i odnosom zadatka prema svakoj fazi baseline-a.
- Skup podataka za analizu: stranica Učesnici, dugme **Preuzmi skup podataka za analizu** (jedan red po učesniku i sesiji).
- Učesnika koji ispada iz studije (loš signal, tehnički problem, povlačenje) isključite na njegovoj stranici: ne računa se pri raspodeli po grupama i nije u izvozu.

## Provera pre prvog učesnika

- [ ] EEG uživo prikazuje zeleno za sve elektrode, baterija je dovoljna.
- [ ] Recorder radi i na `http://localhost:5900` odgovara (marker se upisuje u CSV).
- [ ] Code Review, NASA-TLX i forms rade lokalno i vide istu bazu kao admin.
- [ ] Protokol: grupe imaju sekvence (dugme "Popuni Latin kvadrat"), korak Materijal ima video i/ili PDF, Upitnik posle sesija ima "Otvori odmah".
- [ ] Probni prolaz sa testnim učesnikom kroz oba dolaska.

## Poznata ograničenja

- Sirovi EEG tok nije dostupan (licenca), pa se kvalitet procenjuje samo preko `signal_quality`; prag upotrebljivosti (`MIN_SIGNAL_QUALITY` u `server/eeg/insight5.mjs`,
  podrazumevano 50) treba uskladiti sa OSF protokolom.
- Brojevi tokena i trajanje odgovora AI-a se ne beleže (beleže se model, otisak prompta i latencija).
- Faza 3 (seeded defects) nije deo ovoga.

## Izmene 2026-11-27: tok posle baseline-a, Hybrid, završni upitnik

- **Drugi uslov je Hybrid.** U koraku Code Review (laboratorijski dizajn) izbor „Drugi uslov (uz AI asistenta)“ je podrazumevano Hibridni (dokumentacija u sekcijama + AI chat); starije istraživanje sa Dokumentacijom (Report) zadržava svoj izbor. Svaka sekvenca je jedna AI sesija i jedna sesija tog drugog uslova.
- **Posle baseline-a učesnik čeka.** Na stranici učesnika sesija prelazi u stanje „Baseline završen, čeka vas“ i dugme **Pusti na review** pokreće zadatak. Učesnikov ekran prati stanje sam (provera na 3 s), nema osvežavanja.
- **Druga sesija** se i dalje otvara komandom istraživača (dugme „Otvori sesiju“), tek posle završetka prve i minimalnog razmaka (podrazumevano 120 min). Razmak je minimum: sesija se otvara kad istraživač odluči, najranije posle razmaka, pa može i drugog dana.
- **Završni upitnik na komandu.** Korak Upitnik posle sesija ima prekidač „Otvara istraživač na licu mesta“ (zamenjuje „Otvori odmah“). Mejl se ne šalje; istraživač na stranici učesnika klikne **Otvori upitnik (na licu mesta)** i upitnik se otvara u novom tabu.
- Migracija `061_lab_review_release.sql` (kolone `ReviewReleasedAt`, `ReviewReleasedBy`); na Neon tek uz backup i odobrenje.

- **Gde su rezultati baseline-a:** vremena faza i broj otkucanih znakova su u tabeli `SessionBaselinePhase` (stranica učesnika, kartica sesije: faze sa vremenom u opisu i brojem znakova; kolona `baseline_typed_chars` u skupu za analizu). EEG mere po fazama (primarna mera, udeo upotrebljivog signala, odnos zadatka prema svakoj fazi) pojavljuju se tek kad se otpremi CSV te sesije (Učesnici, detalj, EEG) i u izvozu su kao `eeg_<faza>_primary`.

## Automatsko otpremanje EEG snimka (2026-11-27)

Recorder uvek čuva CSV lokalno u `C:\EmotivData\` (jedan fajl po sesiji). Sada može da pošalje i drugi primerak u admin portal kad se snimanje sesije završi (pauza posle sesije), kao „double-check“.

- Uključuje se sa dve promenljive okruženja **u recorderu**: `EEG_UPLOAD_URL` (npr. `http://localhost:4312/api/eeg-recorder/upload`, ili adresa admin portala u oblaku) i `EEG_UPLOAD_SECRET` (ista vrednost kao `EEG_UPLOAD_SECRET` u admin API-ju, `.env.local`). Bez njih recorder radi kao pre i piše „otpremanje isključeno“.
- Recorder računa SHA-256 lokalnog fajla, server računa SHA-256 primljenih bajtova i vraća ga. Tek kad se hešovi i broj bajtova poklapaju, pored CSV-a se upisuje `<fajl>.uploaded.json`. Bez potvrde pokušaj se ponavlja (3 s, 10 s, 30 s, 2 min, 5 min, 15 min), a pri sledećem pokretanju recorder ponovo šalje sve fajlove sesija bez potvrde.
- Admin portal: Učesnici, detalj, EEG pokazuje „Otpremljeno automatski sa recordera“ i prvih 12 znakova heša; ručno otpremanje sa stranice i dalje radi i zamenjuje automatski primerak (izvor se vraća na „ručno“).
- Server prima samo sesije 2, 3 i 4 PROTOCOL istraživanja i traži tajnu; bez `EEG_UPLOAD_SECRET` u admin API-ju ruta je isključena (503). Ako isti ID učesnika postoji u dva istraživanja, otpremanje se odbija (409) i ostaje ručno.
- Migracija `062_eeg_auto_upload.sql` (kolone `Source`, `Sha256`). Na Vercelu zahtev ima ograničenje od 4,5 MB (recorder šalje gzip, što je obično dovoljno).

## Završni upitnik i post-session pitanje

- Demo istraživanje „ZZ Lab probni prolaz“ ima korak **Završni upitnik** (na licu mesta) sa upitnikom od 11 stavki: težina PR-a u prvoj i u drugoj sesiji, u kojoj je sesiji bilo lakše odlučiti, koja pomoć je korisnija, uticaj pomoći na odluku, sigurnost u odluke, ugodnost rada sa EEG uređajem i slobodan komentar. Uređuje se na stranici Upitnici.
- Post-session upitnik u protokol istraživanjima ima šesto pitanje: zadovoljstvo kvalitetom donete odluke o PR-u (skala 1 do 5). Prikazuje se pre slobodnog teksta, čuva se kao `q6`, u izvozu je kolona `post_q6`. Klasična istraživanja (pilot) ga ne dobijaju.
