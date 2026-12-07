namespace CodeReviewAI.Api.Services;

/// <summary>
/// Reference excerpts (public standards and vendor guidance) that the chat assistant can draw on for the candidate PRs #5 to #14,
/// in the same way it already uses the repository's <c>Docs/</c> folder for the hashing PR: the block is added to the prompt only when the
/// participant's question itself asks about a standard, a specification or a recommendation (see
/// <see cref="ContextManagerService"/>). Nothing here is shown in the UI. Every other PR, the pilot's PRs 1 to 4 included, gets no excerpt
/// and keeps the original trigger words, so its prompt stays exactly as before.
/// The excerpts are short paraphrases with the source named; they are written for the assistant, in English.
/// </summary>
internal static class StaticReferenceContent
{
    /// <summary>
    /// Extra words (on top of the original <c>standard</c>, <c>spec</c>, <c>nist</c>, <c>fips</c> ...) that make a question for a candidate PR
    /// pull the excerpt into the prompt: names of the sources and the usual ways of asking whether something follows them.
    /// </summary>
    public static readonly string[] TriggerWords =
    [
        "rfc", "owasp", "cwe", "asvs", "redis", "ef core", "entity framework", "dbcontext",
        "usklađen", "uskladjen", "u skladu", "preporuk", "smernic", "complian", "conform", "recommendation", "guideline", "best practice",
        "nf6", "dokumentacij", "documentation"
    ];

    /// <summary>Returns the excerpt for a candidate PR, or <c>null</c> for any other PR.</summary>
    public static string? Get(string? owner, int? prNumber) =>
        StaticSummaryContent.IsCandidate(owner, prNumber) && prNumber is { } n && Excerpts.TryGetValue(n, out var text) ? text : null;

    private static readonly Dictionary<int, string> Excerpts = new()
    {
        [5] = """
            Redis, "Distributed Locks with Redis" (redis.io/docs/latest/develop/clients/patterns/distributed-locks/):
            - A lock is one key per locked resource. To acquire it: SET resource_name my_random_value NX PX 30000 (create only if absent, with an expiry on that key).
            - The expiry belongs to that resource's key, so one lock expiring never affects another resource. The random value identifies the owner.
            - To release, delete the key only if it still holds the owner's value (a script); a plain DEL can delete a lock another client acquired after the first expired.
            - Use the single SET ... NX PX form, not separate SETNX and EXPIRE calls.
            """,

        [6] = """
            Microsoft, Entity Framework Core, "DbContext Lifetime, Configuration, and Initialization" and "Asynchronous programming":
            - EF Core does not support multiple parallel operations on the same DbContext instance. That covers parallel async queries and any explicit concurrent use from several threads.
            - Always await an operation before starting the next one on the same context; for work that really runs in parallel use a separate DbContext instance per task (for example created by IDbContextFactory).
            - Overlapping use throws InvalidOperationException ("A second operation was started on this context instance before a previous operation completed"), but not always: when the first call happens to complete synchronously the problem does not show up, which makes it intermittent.
            """,

        [7] = """
            IETF RFC 9110, "HTTP Semantics", section 9.2 (Common Method Properties):
            - Safe methods (GET, HEAD, OPTIONS, TRACE) have semantics that are essentially read-only; the client does not request or expect any state change on the server.
            - Idempotent methods (the safe ones, PUT and DELETE) have the same intended effect on the server when the request is repeated as for a single request.
            - A client or intermediary may automatically retry an idempotent request when it cannot tell whether the first attempt was applied. It should not automatically retry a non-idempotent request unless it knows the request is safe to repeat.
            - These properties describe the contract of the method. They only hold when the server implements the method that way: an endpoint that changes state behind a GET breaks the assumption a retry policy relies on.
            """,

        [8] = """
            MITRE, CWE-390 "Detection of Error Condition Without Action" (cwe.mitre.org/data/definitions/390.html):
            - The software detects a specific error but takes no action to handle it. Ignoring a fault can leave the system in an irregular state and lead to unintended logic running.
            - Logging an error is not the same as handling it: handling includes bringing the state back to a consistent one (retry, requeue, release held resources, report the failure).
            """,

        [9] = """
            IETF RFC 6962, "Certificate Transparency", section 2.1 (Merkle Hash Trees):
            - The hash of a list of n > 1 entries is HASH(0x01 || MTH(D[0:k]) || MTH(D[k:n])), where k is the largest power of two smaller than n. An unpaired node is not duplicated; a single entry is hashed as HASH(0x00 || entry).
            - Leaf and interior hashes use different prefixes (0x00 and 0x01) so that a leaf cannot be passed off as an interior node.
            MITRE CVE-2012-2459 (Bitcoin block Merkle calculation):
            - Bitcoin pads an odd level by repeating its last hash. As a result, a list and the same list with its last entry repeated produce the same Merkle root, so different data can share one root.
            - Any inclusion path has to be built with exactly the same rule as the root, otherwise a path no longer reproduces the root.
            """,

        [10] = """
            NIST SP 800-131A Rev. 2, "Transitioning the Use of Cryptographic Algorithms and Key Lengths":
            - Moving from one algorithm to another is a managed transition: values produced by the old algorithm (stored hashes, signatures) cannot be verified with the new one, so existing data needs a migration or versioning.
            NIST FIPS 180-4 (Secure Hash Standard) is the standard already attached to this repository: it defines SHA-1 and the SHA-2 family with their full digest lengths (SHA-256 = 256 bits). Keeping only part of a digest reduces the security strength it provides.
            """,

        [11] = """
            OWASP API Security Top 10 (2023), owasp.org/API-Security:
            - API1:2023 Broken Object Level Authorization: endpoints that take an object identifier from the request must check that the caller is allowed to act on that object; a valid login alone is not enough.
            - API5:2023 Broken Function Level Authorization: functions that change state or are meant for internal use must not be reachable by ordinary authenticated users.
            IETF RFC 9110, section 9.2.1: a GET request is expected to be safe (read-only); a state change, such as locking a resource, behind GET breaks that expectation.
            """,

        [12] = """
            OWASP API Security Top 10 (2023), owasp.org/API-Security:
            - API1:2023 Broken Object Level Authorization: an identifier supplied by the client (here the account address) must be checked against the identity of the caller; otherwise any authenticated user can read another user's objects.
            - API3:2023 Broken Object Property Level Authorization: return only the properties the caller needs, not the whole internal model.
            - API4:2023 Unrestricted Resource Consumption: list endpoints need an upper bound on page size and paging done in the database, not in memory.
            """,

        [13] = """
            OWASP Logging Cheat Sheet (cheatsheetseries.owasp.org) and OWASP ASVS 4.0, chapter V7 "Error Handling and Logging":
            - Input validation failures (protocol violations, unacceptable values, invalid parameters) are security-relevant events that should be logged, with enough context to spot patterns; a single one is not proof of an attack, repetition and context are.
            - A rejected request that leaves no trace cannot be audited later.
            - Log the event, not the sensitive values that were submitted.
            """,

        [14] = """
            MITRE, CWE-532 "Insertion of Sensitive Information into Log File" (cwe.mitre.org/data/definitions/532.html):
            - Writing sensitive information to a log gives an attacker an additional, less protected way to obtain it.
            OWASP Logging Cheat Sheet and OWASP ASVS 4.0, V7.1: do not log credentials, payment details or other sensitive data as defined by privacy law or the organisation's security policy; an audit trail records who did what and when, not more data than needed.
            """,
    };
}
