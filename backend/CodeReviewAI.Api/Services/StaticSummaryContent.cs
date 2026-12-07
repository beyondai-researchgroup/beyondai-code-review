namespace CodeReviewAI.Api.Services;

/// <summary>
/// Predefined PR short-summary text used when <c>Session:UseStaticSummary</c> is on — every
/// study participant must see identical wording, so this replaces the fresh (non-deterministic)
/// AI paraphrase that would otherwise be generated per session. Toggle the flag off in
/// configuration to restore live AI generation (that code path in
/// <see cref="ReviewSessionEndpoints.FetchPrWithSummaryAsync"/> is left untouched) — same
/// pattern as <see cref="StaticReportContent"/>/<c>Session:UseStaticReport</c>.
/// The Intro PR #2 and the candidate PRs #5–#14 of the study repository each have their own text; every other PR keeps the
/// original default text below.
/// </summary>
internal static class StaticSummaryContent
{
    private const string CandidateOwner = "beyondai-researchgroup";

    /// <summary>
    /// True for the candidate PRs #5 to #14 of the study repository. Only these get the extended documentation
    /// (<see cref="StaticReportContent"/>) and the reference excerpts (<see cref="StaticReferenceContent"/>);
    /// every other PR, the pilot's PRs 1 to 4 included, is served exactly as before.
    /// </summary>
    public static bool IsCandidate(string? owner, int? prNumber) =>
        prNumber is >= 5 and <= 14
        && string.Equals(owner, CandidateOwner, StringComparison.OrdinalIgnoreCase);

    /// <summary>Returns the predefined short summary for the given UI language and PR.</summary>
    public static string Get(string lang, string owner, int prNumber)
    {
        if (string.Equals(owner, CandidateOwner, StringComparison.OrdinalIgnoreCase)
            && Candidates.TryGetValue(prNumber, out var text))
        {
            return lang == "en" ? text.En : text.Sr;
        }

        return lang == "en" ? En : Sr;
    }

    private const string Sr =
        "Ovaj PR zamenjuje zastareli MD5 algoritam u klasi HashFunctions modernim i bezbednijim " +
        "heš funkcijama — SHA-1, SHA-224, SHA-256, SHA-384 i SHA-512 — usklađenim sa NIST FIPS " +
        "180-4 standardom. Klasa MerkleRoot je ažurirana da interno koristi SHA-256/512 umesto " +
        "MD5, a dodati su i odgovarajući unit testovi koji potvrđuju ispravnost novih algoritama.";

    private const string En =
        "This PR replaces the outdated MD5 algorithm in the HashFunctions class with modern, more " +
        "secure hash functions — SHA-1, SHA-224, SHA-256, SHA-384, and SHA-512 — aligned with the " +
        "NIST FIPS 180-4 standard. The MerkleRoot class was updated to use SHA-256/512 internally " +
        "instead of MD5, and unit tests were added to confirm the new algorithms behave correctly.";

    private static readonly Dictionary<int, (string Sr, string En)> Candidates = new()
    {
        [2] = (
            "Ovaj PR uklanja nepotrebnu lokalnu promenljivu client u metodi ProcessTransactions: instanca " +
            "HttpClient-a se sada koristi direktno u pozivu PostAsync. Ponašanje metode se ne menja, a kod je " +
            "jednostavniji.",
            "This PR removes an unnecessary local variable client in the ProcessTransactions method: the " +
            "HttpClient instance is now used directly in the PostAsync call. The behavior of the method does not " +
            "change and the code is simpler."),

        [5] = (
            "Ovaj PR uvodi vremensko ograničenje (2 minuta) zaključavanja novčanika u Redis-u, kako novčanik ne bi " +
            "ostao trajno zaključan ako transakcija ne stigne do ažuriranja tokena. Ograničenje se prosleđuje pri " +
            "svakom zaključavanju u WalletController-u, a dodato je i logovanje zaključavanja i otključavanja.",
            "This PR introduces an expiry (2 minutes) for wallet locks in Redis, so that a wallet does not stay " +
            "locked forever if a transaction never reaches the token update. The expiry is passed on every lock in " +
            "WalletController, and logging of locking and unlocking was added."),

        [6] = (
            "Ovaj PR obradu svake transakcije iz pool-a izdvaja u zasebnu metodu i pokreće ih paralelno pomoću " +
            "Task.WhenAll, kako bi se skratilo vreme obrade pri većem broju transakcija u ciklusu. Merkle koren se " +
            "i dalje računa jednom po ciklusu, a poziv ka WalletApi se sada čeka.",
            "This PR moves the processing of each pooled transaction into a separate method and runs them in " +
            "parallel with Task.WhenAll, to shorten processing time when a cycle contains many transactions. The " +
            "Merkle root is still computed once per cycle, and the call to WalletApi is now awaited."),

        [7] = (
            "Ovaj PR dodaje Polly politike za HttpClient-e koji pozivaju WalletApi i TokenApi: ograničenje od 5 " +
            "sekundi po pokušaju i do 3 ponovna pokušaja sa eksponencijalnim čekanjem pri mrežnim greškama, 5xx " +
            "odgovorima i isteku vremena. Politike su definisane jednom u Program.cs.",
            "This PR adds Polly policies to the HttpClients that call WalletApi and TokenApi: a 5-second limit per " +
            "attempt and up to 3 retries with exponential backoff on network errors, 5xx responses and timeouts. " +
            "The policies are defined once in Program.cs."),

        [8] = (
            "Ovaj PR obradu transakcija iz pool-a izdvaja u zasebnu metodu, a tajmerski callback omotava try/catch " +
            "blokom koji beleži grešku umesto da obori proces. Dodato je i logovanje broja obrađenih transakcija i " +
            "Merkle korena.",
            "This PR moves the processing of pooled transactions into a separate method and wraps the timer " +
            "callback in a try/catch block that logs the error instead of crashing the process. Logging of the " +
            "number of processed transactions and the Merkle root was also added."),

        [9] = (
            "Ovaj PR menja računanje Merkle korena kada je broj čvorova neparan: poslednji čvor se duplira i " +
            "heširajući sa samim sobom, kao kod Bitcoin implementacije, pa svaki list ima putanju iste dužine do " +
            "korena. Uvedena je pomoćna metoda HashPair za spajanje dva čvora.",
            "This PR changes how the Merkle root is computed when the number of nodes is odd: the last node is " +
            "duplicated and hashed with itself, as in the Bitcoin implementation, so every leaf has a path of the " +
            "same length to the root. A HashPair helper was introduced for combining two nodes."),

        [10] = (
            "Ovaj PR zamenjuje heš funkciju HashFunctionV1, koja je vraćala samo 23 moguće vrednosti, računanjem " +
            "SHA-256 i vraćanjem prva 4 bajta digesta kao int. Potpis metode ostaje isti, pa mesta poziva nisu " +
            "menjana.",
            "This PR replaces the HashFunctionV1 hash function, which could return only 23 distinct values, with " +
            "SHA-256 and returns the first 4 bytes of the digest as an int. The method signature stays the same, " +
            "so the call sites were not changed."),

        [11] = (
            "Ovaj PR dodaje u YARP konfiguraciju API Gateway-a rutu za GET wallet/getTokenForTransaction/" +
            "{tokenType}/{sub} sa politikom authenticated, kako bi klijentska aplikacija mogla da dohvati trenutni " +
            "token korisnika. Dopunjena je i dokumentacija ruta.",
            "This PR adds a route for GET wallet/getTokenForTransaction/{tokenType}/{sub} with the authenticated " +
            "policy to the API Gateway's YARP configuration, so the client application can fetch the user's " +
            "current token. The route documentation was updated as well."),

        [12] = (
            "Ovaj PR dodaje endpoint GET transaction/history/{address} koji vraća transakcije zadatog naloga, " +
            "sortirane od najnovije, uz paginaciju (page, pageSize). Endpoint je izložen i kroz API Gateway uz " +
            "politiku authenticated.",
            "This PR adds a GET transaction/history/{address} endpoint that returns the transactions of the given " +
            "account, newest first, with pagination (page, pageSize). The endpoint is also exposed through the API " +
            "Gateway with the authenticated policy."),

        [13] = (
            "Ovaj PR dodaje Range validaciju iznosa (najmanje 0.01) u DTO-ima za plaćanje, uplatu i isplatu, " +
            "ograničenje dužine identifikatora naloga i proveru da pošiljalac i primalac nisu isti nalog. " +
            "Neispravni zahtevi se odbijaju pre poziva ka drugim servisima.",
            "This PR adds a Range validation of the amount (at least 0.01) to the payment, deposit and withdraw " +
            "DTOs, a length limit for account identifiers, and a check that sender and receiver are not the same " +
            "account. Invalid requests are rejected before any call to other services."),

        [14] = (
            "Ovaj PR dodaje strukturirano logovanje u TransactionService i TransactionController: primljen zahtev, " +
            "kreiranje transakcije, dodavanje u pool i neuspešan odgovor WalletApi pri dohvatanju tokena. Ne " +
            "loguju se podaci o tokenu ni adrese novčanika.",
            "This PR adds structured logging to TransactionService and TransactionController: received request, " +
            "transaction creation, adding to the pool, and an unsuccessful WalletApi response when fetching a " +
            "token. Token data and wallet addresses are not logged."),
    };
}
