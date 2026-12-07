**_Kontekst i problem:_** TransactionApi komunicira sa WalletApi i TokenApi preko `HttpClient`-a bez ikakvog ograničenja vremena i bez ponovnog pokušaja. Privremeni prekid mreže ili kratko opterećenje drugog servisa završava neuspelom transakcijom, a sporiji odgovor može da blokira obradu zahteva na neodređeno vreme.

**_Opis promena:_** Za klijente `WalletApi` i `TokenApi` uvedene su Polly politike: ograničenje trajanja jednog pokušaja na 5 sekundi i ponavljanje do 3 puta uz eksponencijalno čekanje (2s, 4s, 8s) u slučaju mrežne greške, 5xx odgovora ili isteka vremena. Ponovni pokušaji su bezbedni jer su GET pozivi idempotentni prema RFC 9110, pa politika važi za sve pozive ka ova dva servisa.

**_Tehnički detalji:_** Dodat je paket `Microsoft.Extensions.Http.Polly`. Politike su definisane jednom u `Program.cs` i povezane na oba imenovana klijenta pomoću `AddPolicyHandler`. Pristup je isti kao u `RedisService` u WalletApi, gde se Polly već koristi.

**_Validacija_**: Projekat se uspešno kompajlira.

**_Benefiti_**: Veća otpornost na privremene greške i predvidljivo trajanje poziva.

**_Fleksibilnost_**: Parametre politika je lako izmestiti u konfiguraciju ili prilagoditi po servisu.
