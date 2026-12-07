**_Kontekst i problem:_** Metoda `ProcessTransactions` obrađuje transakcije iz pool-a jednu po jednu: za svaku se kreira dokaz, šalje se poziv ka WalletApi i transakcija se dodaje u bazu. Pri većem broju transakcija u jednom ciklusu (10 sekundi) obrada traje sve duže jer se pozivi ka drugom servisu izvršavaju sekvencijalno.

**_Opis promena:_** Obrada svake transakcije izdvojena je u zasebnu metodu `ProcessTransactionAsync`, a ciklus ih pokreće paralelno pomoću `Task.WhenAll`. Merkle koren se i dalje računa jednom za ceo ciklus, a `SaveChangesAsync` se poziva nakon što se sve transakcije obrade.

**_Tehnički detalji:_** Telo petlje je prebačeno u novu metodu bez izmene logike. Poziv ka WalletApi se sada čeka (`await`) umesto da se rezultat ignoriše. Zadaci koriste postojeći `TransactionDbContext`, u skladu sa EF Core smernicama, pa dodatne izmene konfiguracije nisu potrebne.

**_Validacija_**: Projekat se uspešno kompajlira.

**_Benefiti_**: Kraće vreme obrade pri većem broju transakcija u ciklusu.

**_Fleksibilnost_**: Obrada pojedinačne transakcije je izdvojena i može se lakše testirati i proširivati.
