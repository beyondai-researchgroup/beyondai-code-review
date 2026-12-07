**_Kontekst i problem:_** Kada je broj transakcija u ciklusu neparan, poslednji čvor stabla se pri računanju Merkle korena prenosi na sledeći nivo bez heširanja. Zbog toga se koren ne ponaša kao kod standardnih implementacija, a poslednja transakcija ima kraću putanju do korena od ostalih.

**_Opis promena:_** U `GenerateMerkleRoot` poslednji čvor neparnog nivoa se sada duplira i heširajući sa samim sobom (pristup koji koristi Bitcoin), pa svaki list ima putanju iste dužine do korena. Dupliranje poslednjeg čvora je usklađeno sa uobičajenim implementacijama i sa opisom Merkelovog stabla iz tehničke dokumentacije.

**_Tehnički detalji:_** Dodata je pomoćna metoda `HashPair` koja spaja dva čvora, i koristi se na mestima gde su se ranije ručno nadovezivali heševi. `GenerateMerkleRoot` sada proverava da lista nije `null`.

**_Validacija_**: Projekat se uspešno kompajlira.

**_Benefiti_**: Ujednačene putanje do korena i ponašanje usklađeno sa uobičajenim implementacijama Merkle stabla.

**_Fleksibilnost_**: Spajanje čvorova je izdvojeno u jednu metodu, pa je buduća promena algoritma jednostavnija.
