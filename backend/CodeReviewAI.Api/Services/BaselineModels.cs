namespace CodeReviewAI.Api.Services;

/// <summary>
/// The guided baseline recorded before each laboratory review session (EEG): five phases of one minute, always in this order.
/// Each phase start/end is also written into the EEG recording as a marker (<c>BASELINE_&lt;PHASE&gt;_START</c> / <c>_END</c>).
/// </summary>
public static class BaselinePhases
{
    /// <summary>Eyes open, eyes closed, a pause, silent reading, typing a text.</summary>
    public static readonly string[] Order = ["EYES_CLOSED", "EYES_OPEN", "REST", "READING", "TYPING"];

    /// <summary>Length of every phase in seconds: 60 unless <c>Baseline:PhaseSeconds</c> shortens it (a demonstration), see <see cref="Configure"/>.</summary>
    public static int DurationSeconds { get; private set; } = 60;

    /// <summary>
    /// A phase can only be ended after this many seconds (a little less than <see cref="DurationSeconds"/> to allow for network delay),
    /// so a participant cannot skip through the baseline.
    /// </summary>
    public static int MinSecondsToEnd => Math.Max(1, DurationSeconds - (DurationSeconds >= 30 ? 5 : 3));

    /// <summary>Sets the phase length from configuration (5 to 600 seconds); anything else keeps the default of 60.</summary>
    public static void Configure(int? seconds)
    {
        DurationSeconds = seconds is >= 5 and <= 600 ? seconds.Value : 60;
    }

    /// <summary>True for one of the five phase names.</summary>
    public static bool IsValid(string? phase) => phase is not null && Array.IndexOf(Order, phase) >= 0;
}

/// <summary>One recorded baseline phase of a session.</summary>
public record BaselinePhaseRow(string Phase, DateTime StartedAt, DateTime? EndedAt, int? TypedChars);

/// <summary>The baseline of one session: the phases recorded so far.</summary>
public record BaselineStatus(IReadOnlyList<BaselinePhaseRow> Phases, bool Done);

/// <summary>
/// What produced an assistant reply, stored next to it so the AI condition can be shown to be the same for every participant:
/// the model, a short fingerprint of the system prompt, and how long the reply took (ms).
/// </summary>
public record ChatMessageMeta(string? Model, string? PromptVersion, int? LatencyMs);

/// <summary>Outcome of starting a baseline phase: an error code, or whether the EEG recording has to be started with this phase.</summary>
public record BaselineStartResult(string? Error, bool FirstStart);
