namespace CodeReviewAI.Api.Services;

/// <summary>
/// The guided baseline recorded before each laboratory review session (EEG): five phases, always in this order. Four of them last
/// a minute, the pause (<c>REST</c>) half a minute, so the whole baseline takes four and a half minutes.
/// Each phase start/end is also written into the EEG recording as a marker (<c>BASELINE_&lt;PHASE&gt;_START</c> / <c>_END</c>).
/// </summary>
public static class BaselinePhases
{
    /// <summary>Eyes open, eyes closed, a pause, silent reading, typing a text.</summary>
    public static readonly string[] Order = ["EYES_CLOSED", "EYES_OPEN", "REST", "READING", "TYPING"];

    /// <summary>The pause phase, shorter than the others.</summary>
    public const string RestPhase = "REST";

    /// <summary>Length of every phase except the pause in seconds: 60 unless <c>Baseline:PhaseSeconds</c> shortens it (a demonstration), see <see cref="Configure"/>.</summary>
    public static int DurationSeconds { get; private set; } = 60;

    /// <summary>Length of the pause in seconds: 30 unless <c>Baseline:RestSeconds</c> says otherwise (never longer than a normal phase by default).</summary>
    public static int RestSeconds { get; private set; } = 30;

    /// <summary>How long the given phase lasts, in seconds.</summary>
    public static int DurationFor(string? phase) => phase == RestPhase ? RestSeconds : DurationSeconds;

    /// <summary>
    /// A phase can only be ended after this many seconds (a little less than <see cref="DurationFor"/> to allow for network delay),
    /// so a participant cannot skip through the baseline.
    /// </summary>
    public static int MinSecondsToEnd(string? phase)
    {
        var duration = DurationFor(phase);
        return Math.Max(1, duration - (duration >= 30 ? 5 : 3));
    }

    /// <summary>The length of every phase by name, for the participant's timer.</summary>
    public static IReadOnlyDictionary<string, int> Durations => Order.ToDictionary(p => p, DurationFor);

    /// <summary>
    /// Sets the phase lengths from configuration (5 to 600 seconds); anything else keeps the defaults of 60 and 30.
    /// A shortened phase length (a demonstration) also caps the pause.
    /// </summary>
    public static void Configure(int? seconds, int? restSeconds = null)
    {
        DurationSeconds = seconds is >= 5 and <= 600 ? seconds.Value : 60;
        RestSeconds = restSeconds is >= 5 and <= 600 ? restSeconds.Value : Math.Min(30, DurationSeconds);
    }

    /// <summary>True for one of the five phase names.</summary>
    public static bool IsValid(string? phase) => phase is not null && Array.IndexOf(Order, phase) >= 0;
}

/// <summary>One recorded baseline phase of a session.</summary>
public record BaselinePhaseRow(string Phase, DateTime StartedAt, DateTime? EndedAt, int? TypedChars);

/// <summary>The baseline of one session: the phases recorded so far. <c>TextVariant</c> is 1 for the first laboratory review session and 2 for the second (the reading and typing texts differ, on the same topic).</summary>
public record BaselineStatus(IReadOnlyList<BaselinePhaseRow> Phases, bool Done, int TextVariant = 1);

/// <summary>
/// What produced an assistant reply, stored next to it so the AI condition can be shown to be the same for every participant:
/// the model, a short fingerprint of the system prompt, and how long the reply took (ms).
/// </summary>
public record ChatMessageMeta(string? Model, string? PromptVersion, int? LatencyMs);

/// <summary>Outcome of starting a baseline phase: an error code, or whether the EEG recording has to be started with this phase.</summary>
public record BaselineStartResult(string? Error, bool FirstStart);

/// <summary>One activity-log row about the setup before a review, rebuilt from what the database recorded.</summary>
public record SetupActivity(string EventType, string? Detail, DateTime StartedAt, DateTime EndedAt);

/// <summary>
/// The setup before a laboratory review as activity-log rows, one per part with its own start and end, so each part can be cut out of the
/// data by its name: <c>SignalCheck</c>, <c>BaselineEyesClosed</c>, <c>BaselineEyesOpen</c>, <c>BaselineRest</c>, <c>BaselineReading</c>,
/// <c>BaselineTyping</c> and <c>BaselineTotal</c> (from the first phase to the end of the last). A part that did not happen has no row.
/// </summary>
public static class BaselineActivity
{
    private static readonly Dictionary<string, string> PhaseEvents = new()
    {
        ["EYES_CLOSED"] = "BaselineEyesClosed",
        ["EYES_OPEN"] = "BaselineEyesOpen",
        ["REST"] = "BaselineRest",
        ["READING"] = "BaselineReading",
        ["TYPING"] = "BaselineTyping"
    };

    /// <summary>The rows of one session in time order.</summary>
    public static IReadOnlyList<SetupActivity> Build(
        DateTime? openedAt, DateTime? signalCheckDoneAt, DateTime? baselineStartedAt, DateTime? baselineDoneAt,
        IEnumerable<BaselinePhaseRow> phases)
    {
        var rows = new List<SetupActivity>();
        if (openedAt is not null && signalCheckDoneAt is not null)
            rows.Add(new SetupActivity("SignalCheck", null, openedAt.Value, signalCheckDoneAt.Value));
        if (baselineStartedAt is not null && baselineDoneAt is not null)
            rows.Add(new SetupActivity("BaselineTotal", null, baselineStartedAt.Value, baselineDoneAt.Value));
        foreach (var p in phases)
            if (p.EndedAt is not null && PhaseEvents.TryGetValue(p.Phase, out var name))
                rows.Add(new SetupActivity(name, p.TypedChars is null ? null : $"typedChars={p.TypedChars}", p.StartedAt, p.EndedAt.Value));
        return rows.OrderBy(r => r.StartedAt).ToList();
    }
}
