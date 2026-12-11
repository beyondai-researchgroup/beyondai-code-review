namespace CodeReviewAI.Api.Models;

/// <summary>
/// An active code-review session for a single Pull Request.
/// Tracks conversation history and activity timestamps.
/// </summary>
public class ReviewSession
{
    /// <summary>Unique session identifier (GUID as string).</summary>
    public string Id { get; init; } = Guid.NewGuid().ToString();

    /// <summary>
    /// Synchronisation root for mutations of mutable session state (<see cref="History"/> in
    /// particular). The session store's <c>ConcurrentDictionary</c> only protects the map itself,
    /// not the session object — concurrent requests for the same session must lock on this.
    /// </summary>
    public object Sync { get; } = new();

    /// <summary>
    /// One AI reply at a time per session. A participant can stop a reply and ask the next question at once; the aborted request
    /// finishes its bookkeeping (it stores what was written, or retracts the question) a moment later. The next question waits
    /// for that, so the history never holds two questions in a row or an answer after the following question.
    /// </summary>
    public SemaphoreSlim ChatGate { get; } = new(1, 1);

    /// <summary>
    /// GitHub Pull Request data for this session.
    /// Null until <c>POST /api/session/{id}/load-pr</c> succeeds.
    /// </summary>
    public PrContext? PrContext { get; set; }

    /// <summary>
    /// Formatted repository context string (file tree + key file contents).
    /// Null until <c>POST /api/session/{id}/load-repo-context</c> succeeds.
    /// </summary>
    public string? RepoContext { get; set; }

    /// <summary>
    /// Extracted text from the repository's <c>Docs/</c> folder (e.g. a referenced
    /// standard/specification), fetched silently alongside the PR itself. Never surfaced
    /// through <c>PrSummaryResponse</c>, the file list, or the diff viewer — the participant
    /// has no way to know it exists. Only pulled into the chat prompt when the question
    /// itself seems to be asking about a standard (see <c>ContextManagerService</c>).
    /// </summary>
    public string? DocsContent { get; set; }

    /// <summary>GitHub PAT stored in-memory for the lifetime of the session (never persisted).</summary>
    public string? GitHubToken { get; set; }

    /// <summary>Repository owner login, stored when the PR is loaded.</summary>
    public string? Owner { get; set; }

    /// <summary>Repository name, stored when the PR is loaded.</summary>
    public string? Repo { get; set; }

    /// <summary>Pull Request number, stored when the PR is loaded (selects the documentation variant of the candidate PRs).</summary>
    public int? PrNumber { get; set; }

    /// <summary>Ordered conversation history between the user and the AI assistant.</summary>
    public List<ChatMessage> History { get; init; } = [];

    /// <summary>UTC timestamp when this session was created.</summary>
    public DateTime CreatedAt { get; init; } = DateTime.UtcNow;

    /// <summary>UTC timestamp of the most recent user or assistant message.</summary>
    public DateTime LastActivityAt { get; set; } = DateTime.UtcNow;

    /// <summary>
    /// The mode selected when the PR was loaded — determines whether the right panel
    /// shows an interactive chat (<see cref="ReviewMode.Ai"/>) or a generated report
    /// (<see cref="ReviewMode.Report"/>).
    /// </summary>
    public ReviewMode Mode { get; set; } = ReviewMode.Ai;

    /// <summary>
    /// Cached generated report for <see cref="ReviewMode.Report"/> sessions.
    /// Null until the first <c>POST /api/session/{id}/report/generate</c> call succeeds.
    /// </summary>
    public string? GeneratedReport { get; set; }

    /// <summary>
    /// 2-3 sentence plain-text paraphrase of the PR description — AI-generated, or a fixed
    /// predefined text when <c>Session:UseStaticSummary</c> is on (see
    /// <see cref="Services.StaticSummaryContent"/>). Null when the PR has no description and
    /// the static override is off. Set once during load-pr and cached here.
    /// </summary>
    public string? ShortSummary { get; set; }

    /// <summary>
    /// The human reviewer's own decision (Accept / Reject) and comment.
    /// Null until the reviewer submits via <c>POST /api/session/{id}/decision</c>.
    /// The AI never sets this property — it is always driven by the human.
    /// </summary>
    public ReviewDecision? Decision { get; set; }

    /// <summary>
    /// Study-flow participant id, set only when the session was created via
    /// <c>POST /api/study/start-review</c>. Null for the (now unused) classic
    /// repo/PR/token loader flow — chat messages and the decision are persisted
    /// to the shared study database only when this is set.
    /// </summary>
    public string? ParticipantId { get; set; }

    /// <summary>
    /// Study-flow session id (1=Intro, 2=AI, 3=Report) from the shared "Sessions"
    /// table, set alongside <see cref="ParticipantId"/>.
    /// </summary>
    public int? StudySessionId { get; set; }

    /// <summary>
    /// Full path to this session's activity-log CSV file (see <see cref="Services.IActivityLogService"/>),
    /// set once in <c>StudyEndpoints.StartReview</c>. Null when activity logging is disabled
    /// (no <c>ActivityLog:Directory</c> configured — always true in production) or for the
    /// (now unused) classic repo/PR/token loader flow, which never has study context either.
    /// </summary>
    public string? ActivityLogFilePath { get; set; }

    /// <summary>
    /// Whether <see cref="ParticipantId"/> is a fixed test participant (<c>Participant.IsTestParticipant</c>),
    /// set alongside it in <c>StudyEndpoints.StartReview</c>. Drives the NASA-TLX handoff shape on
    /// decision submit — a test participant keeps the legacy query-param handoff (no personal link
    /// to speak of), a real one gets an opaque <c>TLX_HANDOFF</c> token instead.
    /// </summary>
    public bool IsTestParticipant { get; set; }
}
