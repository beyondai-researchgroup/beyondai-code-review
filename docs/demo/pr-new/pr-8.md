**_Kontekst i problem:_** Metoda `ProcessTransactions` je `async void` i poziva se iz tajmera. Svaki neobrađeni izuzetak u njoj (npr. greška pri pristupu bazi) ruši ceo proces TransactionApi, što prekida i sve ostale zahteve koji su u toku.

**_Opis promena:_** Obrada je izdvojena u metodu `ProcessPendingTransactionsAsync`, a `ProcessTransactions` je sada samo omotač sa `try/catch` blokom koji beleži grešku i dozvoljava da tajmer nastavi sa radom u sledećem ciklusu. Neobrađene transakcije ulaze u sledeći ciklus, u skladu sa opisanim oporavkom u dokumentaciji (sistem ostaje u konzistentnom stanju).

**_Tehnički detalji:_** U hosted service je ubrizgan `ILogger`. Greške se beleže na nivou `Error`, a uspešna obrada ciklusa na nivou `Information` (broj obrađenih transakcija i Merkle koren).

**_Validacija_**: Projekat se uspešno kompajlira.

**_Benefiti_**: Servis se više ne ruši zbog pojedinačne greške u obradi, a greške su vidljive u logovima.

**_Fleksibilnost_**: Izdvojena metoda omogućava lakše testiranje same obrade.
