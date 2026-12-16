using CodeReviewAI.Api.Services;

namespace CodeReviewAI.Api.Endpoints;

/// <summary>Identifies the participant for a baseline call: the id plus (for everyone but a test participant) the personal-link token.</summary>
public record BaselineRequest(string ParticipantId, string? LinkToken = null);

/// <summary>Starts or ends one baseline phase (<c>Action</c> is <c>start</c> or <c>end</c>); <c>TypedChars</c> is only sent when the typing phase ends.</summary>
public record BaselinePhaseRequest(string ParticipantId, string Phase, string Action, int? TypedChars = null, string? LinkToken = null);

/// <summary>
/// The guided baseline recorded before each laboratory review session (<c>/api/study/baseline/*</c>): five phases of one minute, in order.
/// The session the baseline belongs to is always the participant's current opened session, resolved here from the database — never
/// taken from the client — and every phase start/end is also written into the EEG recording as a marker.
/// </summary>
internal static partial class StudyEndpoints
{
    private static void MapBaselineRoutes(RouteGroupBuilder group)
    {
        group.MapPost("/baseline/status", BaselineStatusAsync);
        group.MapPost("/baseline/phase", BaselinePhaseAsync);
        group.MapPost("/baseline/complete", BaselineCompleteAsync);
        group.MapPost("/signal/status", SignalStatusAsync);
        group.MapPost("/signal/complete", SignalCompleteAsync);
    }

    /// <summary>
    /// Validates the participant for the signal check page: the same identity rules as the baseline (a non-test participant must present the
    /// personal-link token), then the participant's current opened lab session whose signal check is still to be confirmed.
    /// Returns the participant's login state so the caller can tell "pending" from "already confirmed".
    /// </summary>
    private static async Task<(IResult? Error, StudyLoginState? State, string ParticipantId)> ResolveSignalParticipantAsync(
        string? participantIdRaw, string? linkToken, IStudyService study, CancellationToken ct)
    {
        var participantId = participantIdRaw?.Trim() ?? string.Empty;
        if (participantId.Length is 0 or > 50)
            return (Results.BadRequest(new { error = "Invalid participant id.", detail = "Participant id is required." }), null, "");

        var state = await study.GetLoginStateAsync(participantId, ct);
        if (state.AmbiguousParticipantId)
            return (Results.Conflict(new { error = "AMBIGUOUS_PARTICIPANT_ID", detail = "This participant id exists in more than one research." }), null, "");
        if (!state.ParticipantExists)
            return (Results.NotFound(new { error = "Participant not found.", detail = participantId }), null, "");
        if (state.NotApplicable)
            return (Results.BadRequest(new { error = "NOT_APPLICABLE", detail = "This participant's research doesn't use the PR-review flow." }), null, "");

        if (!state.IsTestParticipant)
        {
            var token = linkToken?.Trim();
            var tokenParticipantId = string.IsNullOrEmpty(token) ? null : await study.ResolveParticipantIdByLinkTokenAsync(token, ct);
            if (tokenParticipantId is null || !string.Equals(tokenParticipantId, participantId, StringComparison.Ordinal))
                return (Results.Json(
                    new { error = "PERSONAL_LINK_REQUIRED", detail = "A valid personal-link token for this participant is required." },
                    statusCode: StatusCodes.Status403Forbidden), null, "");
        }

        if (state.WaitingForResearcher)
            return (Results.Conflict(new { error = "WAITING_FOR_RESEARCHER", detail = "The researcher has not opened this session yet." }), null, "");
        return (null, state, participantId);
    }

    /// <summary>The live electrode quality for the signal check page, or <c>done: true</c> once the researcher has pressed "Nastavi".</summary>
    private static async Task<IResult> SignalStatusAsync(BaselineRequest body, IStudyService study, IEegSignal signal, CancellationToken ct)
    {
        var (error, state, _) = await ResolveSignalParticipantAsync(body.ParticipantId, body.LinkToken, study, ct);
        if (error is not null) return error;
        if (state is null || !state.SignalCheckPending) return Results.Ok(new { done = true });

        var snapshot = await signal.GetAsync(ct);
        return Results.Ok(new
        {
            done = false,
            sessionId = state.SessionId,
            connected = snapshot.Connected,
            contact = snapshot.Contact,
            eegQuality = snapshot.EegQuality
        });
    }

    /// <summary>"Nastavi": the researcher confirms the signal is stable; the instrument setup start screen follows. Idempotent.</summary>
    private static async Task<IResult> SignalCompleteAsync(BaselineRequest body, IStudyService study, IEegSignal signal, CancellationToken ct)
    {
        var (error, state, participantId) = await ResolveSignalParticipantAsync(body.ParticipantId, body.LinkToken, study, ct);
        if (error is not null) return error;
        if (state is null || !state.SignalCheckPending || state.SessionId is null) return Results.Ok(new { done = true });

        // Without a linked headset there is no signal to be stable: refuse, so the page cannot be clicked through by mistake.
        var snapshot = await signal.GetAsync(ct);
        if (snapshot.Available && !snapshot.Connected)
            return Results.Conflict(new { error = "EEG_NOT_CONNECTED", detail = "The EEG headset is not connected." });

        await study.CompleteSignalCheckAsync(participantId, state.SessionId.Value, ct);
        return Results.Ok(new { done = true });
    }

    /// <summary>
    /// Validates the participant and returns the session the baseline is for, or the error to answer with. Same identity rules as
    /// <see cref="StartReview"/>: a non-test participant must present the personal-link token they logged in with.
    /// </summary>
    private static async Task<(IResult? Error, int SessionId, string SessionName)> ResolveBaselineSessionAsync(
        string? participantIdRaw, string? linkToken, IStudyService study, CancellationToken ct)
    {
        var participantId = participantIdRaw?.Trim() ?? string.Empty;
        if (participantId.Length is 0 or > 50)
            return (Results.BadRequest(new { error = "Invalid participant id.", detail = "Participant id is required." }), 0, "");

        var state = await study.GetLoginStateAsync(participantId, ct);
        if (state.AmbiguousParticipantId)
            return (Results.Conflict(new { error = "AMBIGUOUS_PARTICIPANT_ID", detail = "This participant id exists in more than one research." }), 0, "");
        if (!state.ParticipantExists)
            return (Results.NotFound(new { error = "Participant not found.", detail = participantId }), 0, "");
        if (state.NotApplicable)
            return (Results.BadRequest(new { error = "NOT_APPLICABLE", detail = "This participant's research doesn't use the PR-review flow." }), 0, "");

        if (!state.IsTestParticipant)
        {
            var token = linkToken?.Trim();
            var tokenParticipantId = string.IsNullOrEmpty(token) ? null : await study.ResolveParticipantIdByLinkTokenAsync(token, ct);
            if (tokenParticipantId is null || !string.Equals(tokenParticipantId, participantId, StringComparison.Ordinal))
                return (Results.Json(
                    new { error = "PERSONAL_LINK_REQUIRED", detail = "A valid personal-link token for this participant is required." },
                    statusCode: StatusCodes.Status403Forbidden), 0, "");
        }

        if (state.WaitingForResearcher)
            return (Results.Conflict(new { error = "WAITING_FOR_RESEARCHER", detail = "The researcher has not opened this session yet." }), 0, "");
        if (state.SignalCheckPending)
            return (Results.Conflict(new { error = "SIGNAL_CHECK_REQUIRED", detail = "The signal check of this session has not been confirmed yet." }), 0, "");
        if (!state.LabSession || !state.LabBaselineEnabled || state.SessionId is null)
            return (Results.BadRequest(new { error = "NOT_LAB_BASELINE", detail = "This participant has no laboratory instrument setup to record." }), 0, "");

        return (null, state.SessionId.Value, state.SessionName ?? "");
    }

    private static object ToStatusBody(string participantId, int sessionId, string sessionName, BaselineStatus status) => new
    {
        participantId,
        sessionId,
        sessionName,
        order = BaselinePhases.Order,
        durationSeconds = BaselinePhases.DurationSeconds,
        durations = BaselinePhases.Durations,
        textVariant = status.TextVariant,
        done = status.Done,
        phases = status.Phases.Select(p => new { phase = p.Phase, startedAt = p.StartedAt, endedAt = p.EndedAt, typedChars = p.TypedChars })
    };

    private static async Task<IResult> BaselineStatusAsync(BaselineRequest body, IStudyService study, IEegGuard eegGuard, CancellationToken ct)
    {
        var (error, sessionId, sessionName) = await ResolveBaselineSessionAsync(body.ParticipantId, body.LinkToken, study, ct);
        if (error is not null) return error;
        var status = await study.GetBaselineStatusAsync(body.ParticipantId.Trim(), sessionId, ct);
        var eegNow = await eegGuard.CheckAsync(body.ParticipantId.Trim(), ct);
        return Results.Ok(new
        {
            participantId = body.ParticipantId.Trim(), sessionId, sessionName, order = BaselinePhases.Order, durationSeconds = BaselinePhases.DurationSeconds, durations = BaselinePhases.Durations, textVariant = status.TextVariant,
            done = status.Done,
            phases = status.Phases.Select(p => new { phase = p.Phase, startedAt = p.StartedAt, endedAt = p.EndedAt, typedChars = p.TypedChars }),
            eeg = new { required = eegNow.Required, connected = eegNow.Connected }
        });
    }

    private static async Task<IResult> BaselinePhaseAsync(BaselinePhaseRequest body, IStudyService study, IEegControlService eeg, IEegGuard eegGuard, CancellationToken ct)
    {
        var (error, sessionId, sessionName) = await ResolveBaselineSessionAsync(body.ParticipantId, body.LinkToken, study, ct);
        if (error is not null) return error;
        var participantId = body.ParticipantId.Trim();

        if (!BaselinePhases.IsValid(body.Phase))
            return Results.BadRequest(new { error = "INVALID_PHASE", detail = "Unknown setup phase." });
        if (body.TypedChars is < 0 or > 100000)
            return Results.BadRequest(new { error = "INVALID_TYPED_CHARS", detail = "Typed characters out of range." });

        if (string.Equals(body.Action, "start", StringComparison.OrdinalIgnoreCase))
        {
            // The baseline is an EEG recording: a research that uses the device cannot begin it while the device is not connected.
            if (string.Equals(body.Phase, BaselinePhases.Order[0], StringComparison.Ordinal))
            {
                var eegState = await eegGuard.CheckAsync(participantId, ct);
                if (eegState.Required && !eegState.Connected)
                    return Results.Conflict(new { error = "EEG_NOT_CONNECTED", detail = "The EEG device is not connected." });
            }
            var started = await study.StartBaselinePhaseAsync(participantId, sessionId, body.Phase, ct);
            if (started.Error is not null)
                return Results.Conflict(new { error = started.Error, detail = "The setup phases must run in order." });
            // The session's own EEG file starts with its very first phase; a reload of a running phase only repeats the marker.
            if (started.FirstStart)
                await eeg.StartSessionAsync(participantId, sessionId, ct);
            await eeg.MarkerAsync($"BASELINE_{body.Phase}_START", ct);
        }
        else if (string.Equals(body.Action, "end", StringComparison.OrdinalIgnoreCase))
        {
            var ended = await study.EndBaselinePhaseAsync(participantId, sessionId, body.Phase, body.TypedChars, ct);
            if (ended is not null)
                return Results.Conflict(new { error = ended, detail = "This phase cannot be ended yet." });
            await eeg.MarkerAsync($"BASELINE_{body.Phase}_END", ct);
        }
        else
        {
            return Results.BadRequest(new { error = "INVALID_ACTION", detail = "Action must be start or end." });
        }

        var status = await study.GetBaselineStatusAsync(participantId, sessionId, ct);
        return Results.Ok(ToStatusBody(participantId, sessionId, sessionName, status));
    }

    private static async Task<IResult> BaselineCompleteAsync(BaselineRequest body, IStudyService study, IEegControlService eeg, CancellationToken ct)
    {
        var (error, sessionId, sessionName) = await ResolveBaselineSessionAsync(body.ParticipantId, body.LinkToken, study, ct);
        if (error is not null) return error;
        var participantId = body.ParticipantId.Trim();

        var incomplete = await study.CompleteBaselineAsync(participantId, sessionId, ct);
        if (incomplete is not null)
            return Results.Conflict(new { error = incomplete, detail = "All five setup phases have to be finished first." });

        await eeg.MarkerAsync("BASELINE_DONE", ct);
        var status = await study.GetBaselineStatusAsync(participantId, sessionId, ct);
        return Results.Ok(ToStatusBody(participantId, sessionId, sessionName, status));
    }
}
