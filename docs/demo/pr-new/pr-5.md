**_Kontekst i problem:_** Novčanik se zaključava u Redis-u čim servis vrati tokene za transakciju, a otključava tek kada `updateTokensByTransaction` obradi izmenjene tokene. Ukoliko transakcija iz bilo kog razloga ne stigne do tog poziva (pad servisa, prekid mreže), novčanik ostaje zaključan i korisnik ne može da izvrši nijednu novu transakciju.

**_Opis promena:_** Ovaj PR uvodi vremensko ograničenje zaključavanja novčanika (2 minuta). Posle isteka tog perioda novčanik se automatski oslobađa, tako da jedna neuspela transakcija ne blokira korisnika trajno. Isticanje roka prati mehanizam iz tehničke dokumentacije (SET NX sa rokom, preporuka Redis-a za distribuirana zaključavanja).

**_Tehnički detalji:_** U `WalletController` je dodata konstanta `LockExpiry` koja se prosleđuje metodi `StoreListAsync` svaki put kada se novčanik zaključava (`getTokenForTransaction` i `getTokensForTransaction`). U `RedisService` je dodato debug logovanje upisa liste, a u `WalletController` informativno logovanje zaključavanja i otključavanja novčanika, radi lakšeg praćenja stanja zaključavanja.

**_Validacija_**: Projekat se uspešno kompajlira.

**_Benefiti_**: Neuspele transakcije ne blokiraju korisnike, a nema potrebe za ručnim čišćenjem Redis ključa.

**_Fleksibilnost_**: Trajanje zaključavanja je izdvojeno u jednu konstantu, pa se lako prebacuje u konfiguraciju.
