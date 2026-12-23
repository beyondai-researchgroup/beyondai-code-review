using CodeReviewAI.Api.Models;
using Npgsql;

namespace CodeReviewAI.Api.Services;

/// <summary>
/// Npgsql-backed implementation of <see cref="IStudyService"/> against the shared
/// Neon Postgres database (same one the NASA-TLX app uses). The connection URL is
/// read from <c>Study:DatabaseUrl</c> (postgres:// URI form, as issued by Neon).
/// </summary>
internal sealed class StudyService : IStudyService, IAsyncDisposable
{
    private static readonly Dictionary<int, string> SessionNamesById = new() { [1] = "Intro", [2] = "AI", [3] = "Report", [4] = "Hybrid" };

    private readonly Lazy<NpgsqlDataSource> _dataSource;
    private readonly IActivityLogService _activityLog;
    private readonly IBlobStorageService _blobStorage;
    private readonly ILogger<StudyService> _logger;

    /// <summary>Creates the service; the data source is initialised lazily on first use.</summary>
    public StudyService(
        IConfiguration configuration,
        IActivityLogService activityLog,
        IBlobStorageService blobStorage,
        ILogger<StudyService> logger)
    {
        _activityLog = activityLog;
        _blobStorage = blobStorage;
        _logger = logger;
        _dataSource = new Lazy<NpgsqlDataSource>(() =>
        {
            var url = configuration["Study:DatabaseUrl"];
            if (string.IsNullOrWhiteSpace(url))
                throw new InvalidOperationException(
                    "Study:DatabaseUrl is not configured. Set it via user-secrets to the shared Neon connection URL.");
            return NpgsqlDataSource.Create(ToConnectionString(url));
        });
    }

    /// <inheritdoc />
    public async Task<StudyLoginState> GetLoginStateAsync(string participantId, CancellationToken ct)
    {
        await using var conn = await _dataSource.Value.OpenConnectionAsync(ct);

        string? language;
        bool consentGiven;
        bool usesConsentForm;
        string taskType;
        int? timerMinutes;
        bool timerContinues;
        bool isTestParticipant;
        int? testFixedSessionId;
        bool baselineDone;
        bool isProtocolResearch;
        bool showBranding;
        await using (var infoCmd = new NpgsqlCommand(
            """
            SELECT p."Language", p."ConsentGivenAt", COALESCE(r."UsesConsentForm", TRUE), COALESCE(r."TaskType", 'PR_REVIEW'),
                   CASE WHEN r."TimerCodeReviewEnabled" THEN r."TimerCodeReviewMinutes" ELSE NULL END,
                   p."IsTestParticipant", p."TestFixedSessionId", p."BaselineDoneAt",
                   COALESCE(r."FlowMode", 'CLASSIC') = 'PROTOCOL',
                   COALESCE(r."ShowBeyondAiBranding", TRUE),
                   COALESCE(r."TimerCodeReviewContinues", FALSE)
            FROM "Participant" p
            LEFT JOIN "Research" r ON r."Id" = p."ResearchId"
            WHERE p."ParticipantId" = @pid
            """, conn))
        {
            infoCmd.Parameters.AddWithValue("pid", participantId);
            await using var infoReader = await infoCmd.ExecuteReaderAsync(ct);
            if (!await infoReader.ReadAsync(ct))
                return new StudyLoginState(false, null, null, false, false, null);

            language = await infoReader.IsDBNullAsync(0, ct) ? null : infoReader.GetString(0);
            consentGiven = !await infoReader.IsDBNullAsync(1, ct);
            usesConsentForm = infoReader.GetBoolean(2);
            taskType = infoReader.GetString(3);
            timerMinutes = await infoReader.IsDBNullAsync(4, ct) ? null : infoReader.GetInt32(4);
            isTestParticipant = infoReader.GetBoolean(5);
            testFixedSessionId = await infoReader.IsDBNullAsync(6, ct) ? null : infoReader.GetInt32(6);
            baselineDone = !await infoReader.IsDBNullAsync(7, ct);
            isProtocolResearch = infoReader.GetBoolean(8);
            showBranding = infoReader.GetBoolean(9);
            timerContinues = infoReader.GetBoolean(10);

            // Item 1 of the "platform improvements round 2" plan — ParticipantId is scoped per
            // research now, not globally unique, and this login form still takes only a bare id
            // with no research to disambiguate with. A second matching row means this specific
            // id genuinely collides across two researches — fail loud instead of silently using
            // whichever row happened to come back first.
            if (await infoReader.ReadAsync(ct))
                return new StudyLoginState(false, null, null, false, false, null, AmbiguousParticipantId: true);
        }

        // This app only ever runs the PR-review flow (Intro/AI/Report + EEG) — those are specific
        // to a PR_REVIEW research, not generic platform primitives. A participant whose research
        // is Google-Forms/Generic-typed is refused here rather than incorrectly started on a flow
        // that was never meant for their study. Defense in depth: such a participant is never told
        // to open this app in normal operation.
        if (!string.Equals(taskType, "PR_REVIEW", StringComparison.OrdinalIgnoreCase))
            return new StudyLoginState(true, null, null, false, false, language, NotApplicable: true, ShowBranding: showBranding);

        // Fixed test participants (Participant.IsTestParticipant + TestFixedSessionId) always
        // land on the one session TestFixedSessionId pins them to — regardless of their actual
        // ParticipantSession.IsFinished flags, and regardless of consent status. NASA-TLX still
        // updates IsFinished/TlxResult normally for a REAL participant; for a test participant it
        // deliberately does not (see the NASA-TLX side of this change) — the whole point of this
        // override is letting them repeatedly exercise the same flow without ever "using it up".
        if (isTestParticipant && testFixedSessionId is not null)
        {
            var sessionId = testFixedSessionId.Value;
            return new StudyLoginState(true, sessionId, SessionNamesById[sessionId], false, false, language, IsTestParticipant: true, TimerMinutes: timerMinutes, TimerContinues: timerContinues, ShowBranding: showBranding);
        }

        // A test participant WITHOUT a fixed session is a "cycling" one (e.g. 005): they walk their
        // own ParticipantSession rows in order (Intro → AI → Report, with whatever PR each row
        // assigns), and once every row is finished, all rows are reset so the next login starts
        // over at the first one. Consent and baseline are still skipped, like every test participant.
        // NASA-TLX flips IsFinished for this kind of test participant (unlike fixed ones).
        if (isTestParticipant)
        {
            var next = await GetNextUnfinishedSessionAsync(conn, participantId, ct);
            if (next is null)
            {
                await using var resetCmd = new NpgsqlCommand(
                    """
                    UPDATE "ParticipantSession" SET "IsFinished" = FALSE, "FinishedAt" = NULL
                    WHERE "ParticipantId" = @pid
                    """, conn);
                resetCmd.Parameters.AddWithValue("pid", participantId);
                await resetCmd.ExecuteNonQueryAsync(ct);
                next = await GetNextUnfinishedSessionAsync(conn, participantId, ct);
            }

            // No ParticipantSession rows at all — fall back to Intro, the old default.
            var (cycleSessionId, cycleSessionName) = next is null
                ? (1, SessionNamesById[1])
                : (next.Value.SessionId, next.Value.Name);
            return new StudyLoginState(true, cycleSessionId, cycleSessionName, false, false, language, IsTestParticipant: true, TimerMinutes: timerMinutes, TimerContinues: timerContinues, ShowBranding: showBranding);
        }

        if (usesConsentForm && !consentGiven)
            return new StudyLoginState(true, null, null, false, true, language, ShowBranding: showBranding);

        await using var nextCmd = new NpgsqlCommand(
            """
            SELECT ps."SessionId", s."Name", ps."SequenceOrder", ps."ReviewMode", ps."ReviewAttempts"
            FROM "ParticipantSession" ps
            JOIN "Sessions" s ON s."Id" = ps."SessionId"
            WHERE ps."ParticipantId" = @pid AND ps."IsFinished" = FALSE
            ORDER BY COALESCE(ps."SequenceOrder", ps."SessionId")
            LIMIT 1
            """, conn);
        nextCmd.Parameters.AddWithValue("pid", participantId);

        await using var reader = await nextCmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
            return new StudyLoginState(true, null, null, true, false, language, ShowBranding: showBranding);

        var nextSessionId = reader.GetInt32(0);
        var nextSessionName = reader.GetString(1);
        var sequenceOrder = await reader.IsDBNullAsync(2, ct) ? (int?)null : reader.GetInt32(2);
        var reviewMode = await reader.IsDBNullAsync(3, ct) ? null : reader.GetString(3);
        var reviewAttempts = reader.GetInt32(4);

        // Reference-review queue: the participant reviews several PRs one after another and starts each one themselves. No baseline, no researcher gate:
        // the next unfinished PR is returned together with how far the queue has come. (Rows without a ReviewMode never reach this.)
        if (reviewMode is not null)
        {
            await reader.CloseAsync();
            var queue = await GetQueueInfoAsync(conn, participantId, reviewMode, reviewAttempts, ct);
            return new StudyLoginState(true, nextSessionId, nextSessionName, false, false, language, TimerMinutes: timerMinutes, TimerContinues: timerContinues, ShowBranding: showBranding, Queue: queue);
        }

        // "First experimental session" is SequenceOrder = 2 — not a fixed SessionId, since AI/Report
        // can be swapped per participant for counterbalancing (Excel import order). Same effective-
        // order computation as this query's own ORDER BY (COALESCE(SequenceOrder, SessionId)) and
        // the one admin-dashboard-andrejkatin's overview endpoint already uses.
        var effectiveSequence = sequenceOrder ?? nextSessionId;
        // The baseline (EEG) gate belongs to the original study. A protocol research has no baseline step: its
        // Code Review step creates the sessions itself and the protocol decides when the participant is sent here.
        if (effectiveSequence == 2 && !baselineDone && !isProtocolResearch)
            return new StudyLoginState(true, null, null, false, false, language, BaselineRequired: true, ShowBranding: showBranding);

        // Laboratory design (a protocol research whose Code Review step has labMode): the session only opens once the researcher
        // opened it from the Admin Dashboard, and the guided baseline comes before the review. Close the reader first: the gate
        // query below uses the same connection.
        await reader.CloseAsync();
        if (isProtocolResearch)
        {
            var lab = await GetLabGateAsync(conn, participantId, nextSessionId, ct);
            if (lab is not null)
            {
                if (!lab.Opened)
                    return new StudyLoginState(true, null, null, false, false, language, ShowBranding: showBranding, WaitingForResearcher: true, UnlockAt: lab.UnlockAt);
                // The signal check (two head diagrams while the device is put on) comes before everything else of an opened session.
                var signalCheckPending = lab.SignalCheckEnabled && !lab.SignalCheckDone;
                var baselinePending = !signalCheckPending && lab.BaselineEnabled && !lab.BaselineDone;
                return new StudyLoginState(true, nextSessionId, nextSessionName, false, false, language, TimerMinutes: timerMinutes, TimerContinues: timerContinues, ShowBranding: showBranding,
                    LabSession: true, LabBaselineEnabled: lab.BaselineEnabled, BaselinePending: baselinePending,
                    ReviewPending: !signalCheckPending && !baselinePending && !lab.Released, SignalCheckPending: signalCheckPending);
            }
        }

        return new StudyLoginState(true, nextSessionId, nextSessionName, false, false, language, TimerMinutes: timerMinutes, TimerContinues: timerContinues, ShowBranding: showBranding);
    }

    private static async Task<ReviewQueueInfo> GetQueueInfoAsync(NpgsqlConnection conn, string participantId, string mode, int attempts, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand(
            """
            SELECT COUNT(*)::int, (COUNT(*) FILTER (WHERE "IsFinished"))::int
            FROM "ParticipantSession" WHERE "ParticipantId" = @pid AND "ReviewMode" IS NOT NULL
            """, conn);
        cmd.Parameters.AddWithValue("pid", participantId);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        await r.ReadAsync(ct);
        var total = r.GetInt32(0);
        var done = r.GetInt32(1);
        return new ReviewQueueInfo(mode, done + 1, total, done, attempts > 0);
    }

    private sealed record LabGate(bool Opened, bool BaselineEnabled, bool BaselineDone, DateTime? UnlockAt, bool Released, bool SignalCheckEnabled, bool SignalCheckDone);

    /// <summary>
    /// The laboratory gate of one session (SequenceOrder 0 is the Intro tutorial: it opens together with session 1 and has neither an instrument setup nor a release), or null when the participant's research has no laboratory Code Review step (then the
    /// ordinary flow applies). <c>UnlockAt</c> is when the minimum gap after the previous session ends, shown to the participant.
    /// </summary>
    private static async Task<LabGate?> GetLabGateAsync(NpgsqlConnection conn, string participantId, int sessionId, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand(
            """
            SELECT ps."OpenedAt" IS NOT NULL,
                   COALESCE(step."Config"->>'baseline', 'true') <> 'false' AND COALESCE(ps."SequenceOrder", 1) > 0,
                   ps."BaselineDoneAt" IS NOT NULL,
                   CASE WHEN prev."FinishedAt" IS NULL THEN NULL
                        ELSE prev."FinishedAt" + make_interval(mins => COALESCE((step."Config"->>'minGapMinutes')::int, 120)) END,
                   ps."ReviewReleasedAt" IS NOT NULL OR COALESCE(ps."SequenceOrder", 1) = 0,
                   -- Signal check: a research that records EEG, at the start of the lab day (the Intro, or session 1 when there is no Intro) and before session 2.
                   COALESCE(rs."UsesEeg", FALSE) AND COALESCE(step."Config"->>'signalCheck', 'true') <> 'false'
                       AND (COALESCE(ps."SequenceOrder", 1) IN (0, 2)
                            OR (COALESCE(ps."SequenceOrder", 1) = 1 AND NOT EXISTS (
                                SELECT 1 FROM "ParticipantSession" intro WHERE intro."ParticipantGuid" = p."Guid" AND intro."SequenceOrder" = 0))),
                   ps."SignalCheckDoneAt" IS NOT NULL
            FROM "Participant" p
            JOIN "Research" rs ON rs."Id" = p."ResearchId"
            JOIN "ParticipantSession" ps ON ps."ParticipantGuid" = p."Guid" AND ps."SessionId" = @sid
            JOIN LATERAL (
                SELECT s."Config" FROM "ResearchProtocolStep" s
                WHERE s."ResearchId" = p."ResearchId" AND s."StepType" = 'EXPERIMENT'
                  AND s."Config"->>'taskKind' = 'CODE_REVIEW' AND s."Config"->>'labMode' = 'true'
                ORDER BY s."SortOrder", s."Id" LIMIT 1) step ON TRUE
            LEFT JOIN "ParticipantSession" prev
                   ON prev."ParticipantGuid" = p."Guid" AND ps."SequenceOrder" > 1 AND prev."SequenceOrder" = ps."SequenceOrder" - 1
            WHERE p."ParticipantId" = @pid
            LIMIT 1
            """, conn);
        cmd.Parameters.AddWithValue("pid", participantId);
        cmd.Parameters.AddWithValue("sid", sessionId);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return null;
        return new LabGate(r.GetBoolean(0), r.GetBoolean(1), r.GetBoolean(2), await r.IsDBNullAsync(3, ct) ? null : r.GetDateTime(3), r.GetBoolean(4), r.GetBoolean(5), r.GetBoolean(6));
    }

    /// <inheritdoc />
    public async Task<bool> CompleteSignalCheckAsync(string participantId, int sessionId, CancellationToken ct)
    {
        await using var conn = await _dataSource.Value.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand(
            """
            UPDATE "ParticipantSession" ps SET "SignalCheckDoneAt" = COALESCE(ps."SignalCheckDoneAt", NOW())
            FROM "Participant" p
            WHERE p."ParticipantId" = @pid AND ps."ParticipantGuid" = p."Guid" AND ps."SessionId" = @sid
              AND ps."OpenedAt" IS NOT NULL
            """, conn);
        cmd.Parameters.AddWithValue("pid", participantId);
        cmd.Parameters.AddWithValue("sid", sessionId);
        return await cmd.ExecuteNonQueryAsync(ct) > 0;
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<SetupActivity>> GetSetupActivityAsync(string participantId, int sessionId, CancellationToken ct)
    {
        try
        {
            await using var conn = await _dataSource.Value.OpenConnectionAsync(ct);
            DateTime? openedAt = null, signalDoneAt = null, startedAt = null, doneAt = null;
            await using (var cmd = new NpgsqlCommand(
                """
                SELECT ps."OpenedAt", ps."SignalCheckDoneAt", ps."BaselineStartedAt", ps."BaselineDoneAt"
                FROM "ParticipantSession" ps JOIN "Participant" p ON p."Guid" = ps."ParticipantGuid"
                WHERE p."ParticipantId" = @pid AND ps."SessionId" = @sid
                """, conn))
            {
                cmd.Parameters.AddWithValue("pid", participantId);
                cmd.Parameters.AddWithValue("sid", sessionId);
                await using var r = await cmd.ExecuteReaderAsync(ct);
                if (await r.ReadAsync(ct))
                {
                    openedAt = await r.IsDBNullAsync(0, ct) ? null : r.GetDateTime(0);
                    signalDoneAt = await r.IsDBNullAsync(1, ct) ? null : r.GetDateTime(1);
                    startedAt = await r.IsDBNullAsync(2, ct) ? null : r.GetDateTime(2);
                    doneAt = await r.IsDBNullAsync(3, ct) ? null : r.GetDateTime(3);
                }
            }
            var phases = await ReadBaselinePhasesAsync(conn, participantId, sessionId, ct);
            return BaselineActivity.Build(openedAt, signalDoneAt, startedAt, doneAt, phases);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to read the setup of participant {ParticipantId}, session {SessionId} for the activity log", participantId, sessionId);
            return [];
        }
    }

    // ── Guided baseline (laboratory design) ───────────────────────────────────

    /// <inheritdoc />
    public async Task<BaselineStatus> GetBaselineStatusAsync(string participantId, int sessionId, CancellationToken ct)
    {
        await using var conn = await _dataSource.Value.OpenConnectionAsync(ct);
        var phases = await ReadBaselinePhasesAsync(conn, participantId, sessionId, ct);
        var done = phases.Count == BaselinePhases.Order.Length && phases.All(p => p.EndedAt is not null);
        return new BaselineStatus(phases, done, await ReadTextVariantAsync(conn, participantId, sessionId, ct));
    }

    /// <summary>1 for the first review session of the laboratory protocol, 2 for the second: each setup has its own reading and typing text.</summary>
    private static async Task<int> ReadTextVariantAsync(NpgsqlConnection conn, string participantId, int sessionId, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand(
            """
            SELECT ps."SequenceOrder"
            FROM "ParticipantSession" ps JOIN "Participant" p ON p."Guid" = ps."ParticipantGuid"
            WHERE p."ParticipantId" = @pid AND ps."SessionId" = @sid
            LIMIT 1
            """, conn);
        cmd.Parameters.AddWithValue("pid", participantId);
        cmd.Parameters.AddWithValue("sid", sessionId);
        var order = await cmd.ExecuteScalarAsync(ct);
        // SequenceOrder is a SMALLINT, so Npgsql hands back a short: convert instead of matching on int (that never matched).
        return order is null or DBNull ? 1 : Convert.ToInt32(order) >= 2 ? 2 : 1;
    }

    private static async Task<List<BaselinePhaseRow>> ReadBaselinePhasesAsync(NpgsqlConnection conn, string participantId, int sessionId, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand(
            """
            SELECT b."Phase", b."StartedAt", b."EndedAt", b."TypedChars"
            FROM "SessionBaselinePhase" b JOIN "Participant" p ON p."Guid" = b."ParticipantGuid"
            WHERE p."ParticipantId" = @pid AND b."SessionId" = @sid
            ORDER BY b."StartedAt"
            """, conn);
        cmd.Parameters.AddWithValue("pid", participantId);
        cmd.Parameters.AddWithValue("sid", sessionId);
        var list = new List<BaselinePhaseRow>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            list.Add(new BaselinePhaseRow(r.GetString(0), r.GetDateTime(1), await r.IsDBNullAsync(2, ct) ? null : r.GetDateTime(2), await r.IsDBNullAsync(3, ct) ? null : r.GetInt32(3)));
        return list;
    }

    /// <inheritdoc />
    public async Task<BaselineStartResult> StartBaselinePhaseAsync(string participantId, int sessionId, string phase, CancellationToken ct)
    {
        await using var conn = await _dataSource.Value.OpenConnectionAsync(ct);
        var existing = await ReadBaselinePhasesAsync(conn, participantId, sessionId, ct);
        var index = Array.IndexOf(BaselinePhases.Order, phase);
        if (index < 0) return new BaselineStartResult("OUT_OF_ORDER", false);

        // Every earlier phase must have ended; this phase must not have ended already (a running one may be restarted after a reload).
        for (var i = 0; i < index; i++)
            if (existing.FirstOrDefault(p => p.Phase == BaselinePhases.Order[i])?.EndedAt is null)
                return new BaselineStartResult("OUT_OF_ORDER", false);
        if (existing.FirstOrDefault(p => p.Phase == phase)?.EndedAt is not null)
            return new BaselineStartResult("ALREADY_DONE", false);

        await using var cmd = new NpgsqlCommand(
            """
            INSERT INTO "SessionBaselinePhase" ("ParticipantId", "SessionId", "Phase", "StartedAt")
            VALUES (@pid, @sid, @phase, NOW())
            ON CONFLICT ("ParticipantGuid", "SessionId", "Phase") DO UPDATE SET "StartedAt" = NOW(), "EndedAt" = NULL
            WHERE "SessionBaselinePhase"."EndedAt" IS NULL;
            UPDATE "ParticipantSession" SET "BaselineStartedAt" = COALESCE("BaselineStartedAt", NOW())
            WHERE "ParticipantGuid" = (SELECT "Guid" FROM "Participant" WHERE "ParticipantId" = @pid) AND "SessionId" = @sid
            """, conn);
        cmd.Parameters.AddWithValue("pid", participantId);
        cmd.Parameters.AddWithValue("sid", sessionId);
        cmd.Parameters.AddWithValue("phase", phase);
        await cmd.ExecuteNonQueryAsync(ct);
        // The EEG recording is started with the very first phase of the session (a reload of that phase must not start a second file).
        return new BaselineStartResult(null, existing.Count == 0);
    }

    /// <inheritdoc />
    public async Task<string?> EndBaselinePhaseAsync(string participantId, int sessionId, string phase, int? typedChars, CancellationToken ct)
    {
        await using var conn = await _dataSource.Value.OpenConnectionAsync(ct);
        var existing = await ReadBaselinePhasesAsync(conn, participantId, sessionId, ct);
        var row = existing.FirstOrDefault(p => p.Phase == phase);
        if (row is null || row.EndedAt is not null) return "NOT_STARTED";
        if ((DateTime.UtcNow - row.StartedAt.ToUniversalTime()).TotalSeconds < BaselinePhases.MinSecondsToEnd(phase)) return "TOO_EARLY";

        await using var cmd = new NpgsqlCommand(
            """
            UPDATE "SessionBaselinePhase" SET "EndedAt" = NOW(), "TypedChars" = @typed
            WHERE "ParticipantGuid" = (SELECT "Guid" FROM "Participant" WHERE "ParticipantId" = @pid)
              AND "SessionId" = @sid AND "Phase" = @phase AND "EndedAt" IS NULL
            """, conn);
        cmd.Parameters.AddWithValue("pid", participantId);
        cmd.Parameters.AddWithValue("sid", sessionId);
        cmd.Parameters.AddWithValue("phase", phase);
        cmd.Parameters.AddWithValue("typed", (object?)typedChars ?? DBNull.Value);
        await cmd.ExecuteNonQueryAsync(ct);
        return null;
    }

    /// <inheritdoc />
    public async Task<string?> CompleteBaselineAsync(string participantId, int sessionId, CancellationToken ct)
    {
        await using var conn = await _dataSource.Value.OpenConnectionAsync(ct);
        var existing = await ReadBaselinePhasesAsync(conn, participantId, sessionId, ct);
        var complete = BaselinePhases.Order.All(ph => existing.FirstOrDefault(p => p.Phase == ph)?.EndedAt is not null);
        if (!complete) return "INCOMPLETE";

        await using var cmd = new NpgsqlCommand(
            """
            UPDATE "ParticipantSession" SET "BaselineDoneAt" = COALESCE("BaselineDoneAt", NOW())
            WHERE "ParticipantGuid" = (SELECT "Guid" FROM "Participant" WHERE "ParticipantId" = @pid) AND "SessionId" = @sid
            """, conn);
        cmd.Parameters.AddWithValue("pid", participantId);
        cmd.Parameters.AddWithValue("sid", sessionId);
        await cmd.ExecuteNonQueryAsync(ct);
        return null;
    }

    /// <inheritdoc />
    public async Task MarkReviewOpenedAsync(string participantId, int sessionId, CancellationToken ct)
    {
        try
        {
            await using var conn = await _dataSource.Value.OpenConnectionAsync(ct);
            await using var cmd = new NpgsqlCommand(
                """
                UPDATE "ParticipantSession"
                SET "ReviewStartedAt" = NOW(), "ReviewFirstStartedAt" = COALESCE("ReviewFirstStartedAt", NOW()), "ReviewAttempts" = "ReviewAttempts" + 1
                WHERE "ParticipantGuid" = (SELECT "Guid" FROM "Participant" WHERE "ParticipantId" = @pid)
                  AND "SessionId" = @sid AND "ReviewMode" IS NOT NULL AND "IsFinished" = FALSE
                """, conn);
            cmd.Parameters.AddWithValue("pid", participantId);
            cmd.Parameters.AddWithValue("sid", sessionId);
            await cmd.ExecuteNonQueryAsync(ct);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to mark review opened for {ParticipantId}, session {SessionId}", participantId, sessionId);
        }
    }

    /// <inheritdoc />
    public async Task<ReviewQueueProgress?> CompleteQueueReviewAsync(string participantId, int sessionId, CancellationToken ct)
    {
        try
        {
            await using var conn = await _dataSource.Value.OpenConnectionAsync(ct);
            await using var cmd = new NpgsqlCommand(
                """
                WITH finished AS (
                    UPDATE "ParticipantSession" SET "IsFinished" = TRUE, "FinishedAt" = COALESCE("FinishedAt", NOW())
                    WHERE "ParticipantGuid" = (SELECT "Guid" FROM "Participant" WHERE "ParticipantId" = @pid)
                      AND "SessionId" = @sid AND "ReviewMode" IS NOT NULL
                    RETURNING "ParticipantGuid")
                SELECT f."ParticipantGuid",
                       (SELECT COUNT(*)::int FROM "ParticipantSession" q WHERE q."ParticipantGuid" = f."ParticipantGuid" AND q."ReviewMode" IS NOT NULL),
                       -- the UPDATE above is not visible to this sub-select (same statement), so the row just finished is counted explicitly
                       (SELECT COUNT(*)::int FROM "ParticipantSession" q WHERE q."ParticipantGuid" = f."ParticipantGuid" AND q."ReviewMode" IS NOT NULL AND (q."IsFinished" OR q."SessionId" = @sid))
                FROM finished f
                """, conn);
            cmd.Parameters.AddWithValue("pid", participantId);
            cmd.Parameters.AddWithValue("sid", sessionId);
            await using var r = await cmd.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct)) return null;
            // The query selects (guid, total, done); the record is (guid, done, total).
            return new ReviewQueueProgress(r.GetGuid(0), r.GetInt32(2), r.GetInt32(1));
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to complete the queue review for {ParticipantId}, session {SessionId}", participantId, sessionId);
            return null;
        }
    }

    /// <inheritdoc />
    public async Task MarkLabSessionStartedAsync(string participantId, int sessionId, CancellationToken ct)
    {
        try
        {
            await using var conn = await _dataSource.Value.OpenConnectionAsync(ct);
            await using var cmd = new NpgsqlCommand(
                """
                UPDATE "ParticipantSession" SET "BaselineStartedAt" = COALESCE("BaselineStartedAt", NOW())
                WHERE "ParticipantGuid" = (SELECT "Guid" FROM "Participant" WHERE "ParticipantId" = @pid) AND "SessionId" = @sid
                """, conn);
            cmd.Parameters.AddWithValue("pid", participantId);
            cmd.Parameters.AddWithValue("sid", sessionId);
            await cmd.ExecuteNonQueryAsync(ct);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to mark lab session started for {ParticipantId}, session {SessionId}", participantId, sessionId);
        }
    }

    /// <summary>
    /// The participant's first unfinished study session in their own order
    /// (<c>COALESCE(SequenceOrder, SessionId)</c>), or null when every row is finished or none exist.
    /// </summary>
    private static async Task<(int SessionId, string Name)?> GetNextUnfinishedSessionAsync(
        NpgsqlConnection conn, string participantId, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand(
            """
            SELECT ps."SessionId", s."Name"
            FROM "ParticipantSession" ps
            JOIN "Sessions" s ON s."Id" = ps."SessionId"
            WHERE ps."ParticipantId" = @pid AND ps."IsFinished" = FALSE
            ORDER BY COALESCE(ps."SequenceOrder", ps."SessionId")
            LIMIT 1
            """, conn);
        cmd.Parameters.AddWithValue("pid", participantId);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        return (reader.GetInt32(0), reader.GetString(1));
    }

    /// <inheritdoc />
    public async Task<PrConfig?> GetPrConfigForParticipantAsync(string participantId, int sessionId, CancellationToken ct)
    {
        await using var conn = await _dataSource.Value.OpenConnectionAsync(ct);
        // "explicit" = this participant+session's own PrConfigId override, if any (set via the
        // Admin Dashboard's Excel import, by task label). "introCfg" = the research's single task
        // flagged IsIntro — only ever relevant for session 1 (Intro never gets an explicit
        // PrConfigId; the Excel import deliberately never assigns one there). COALESCE per column
        // so an explicit override always wins when present. There is no other fallback: an AI/
        // Report session with no explicit assignment (and Intro when the research has no IsIntro
        // task configured) resolves to null, which the caller (StudyEndpoints.StartReview) turns
        // into a clear "PR not configured" error instead of silently picking some other PR.
        // Joined on ParticipantGuid (not the bare, per-research-scoped ParticipantId) — resolved
        // from ParticipantId via the shared set_participant_guid-populated Participant.Guid.
        await using var cmd = new NpgsqlCommand(
            """
            SELECT COALESCE(explicitCfg."GitHubOwner", introCfg."GitHubOwner"),
                   COALESCE(explicitCfg."GitHubRepo", introCfg."GitHubRepo"),
                   COALESCE(explicitCfg."GitHubPrNumber", introCfg."GitHubPrNumber"),
                   COALESCE(explicitCfg."GitHubToken", introCfg."GitHubToken")
            FROM "Participant" p
            JOIN "ParticipantSession" ps ON ps."ParticipantGuid" = p."Guid" AND ps."SessionId" = @sid
            LEFT JOIN "ResearchPrConfig" explicitCfg ON explicitCfg."Id" = ps."PrConfigId"
            LEFT JOIN "ResearchPrConfig" introCfg
                ON introCfg."ResearchId" = p."ResearchId" AND introCfg."IsIntro" = TRUE AND ps."SessionId" = 1
            WHERE p."ParticipantId" = @pid
            """, conn);
        cmd.Parameters.AddWithValue("pid", participantId);
        cmd.Parameters.AddWithValue("sid", sessionId);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct) || await reader.IsDBNullAsync(0, ct))
            return null;

        return new PrConfig(reader.GetString(0), reader.GetString(1), reader.GetInt32(2), reader.GetString(3));
    }

    /// <inheritdoc />
    public async Task<string?> ResolveParticipantIdByLinkTokenAsync(string token, CancellationToken ct)
    {
        await using var conn = await _dataSource.Value.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand(
            """
            SELECT p."ParticipantId"
            FROM "SurveyAccessToken" sat
            JOIN "Participant" p ON p."Guid" = sat."ParticipantGuid"
            WHERE sat."Token" = @token AND sat."SurveyType" = 'CODE_REVIEW' AND sat."ExpiresAt" > NOW()
            """, conn);
        cmd.Parameters.AddWithValue("token", token);
        var result = await cmd.ExecuteScalarAsync(ct);
        return result as string;
    }

    /// <inheritdoc />
    public async Task<string?> IssueTlxHandoffTokenAsync(string participantId, int sessionId, CancellationToken ct)
    {
        try
        {
            await using var conn = await _dataSource.Value.OpenConnectionAsync(ct);
            var token = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(24)).ToLowerInvariant();
            await using var cmd = new NpgsqlCommand(
                """
                INSERT INTO "SurveyAccessToken" ("ParticipantId", "ParticipantGuid", "SurveyType", "Token", "ExpiresAt", "StudySessionId")
                SELECT p."ParticipantId", p."Guid", 'TLX_HANDOFF', @token, NOW() + INTERVAL '2 hours', @sid
                FROM "Participant" p WHERE p."ParticipantId" = @pid
                ON CONFLICT ("ParticipantGuid", "SurveyType") DO UPDATE SET
                    "Token" = EXCLUDED."Token", "ExpiresAt" = EXCLUDED."ExpiresAt",
                    "StudySessionId" = EXCLUDED."StudySessionId", "CreatedAt" = NOW()
                """, conn);
            cmd.Parameters.AddWithValue("token", token);
            cmd.Parameters.AddWithValue("sid", sessionId);
            cmd.Parameters.AddWithValue("pid", participantId);
            var rows = await cmd.ExecuteNonQueryAsync(ct);
            return rows > 0 ? token : null;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to issue TLX handoff token for participant {ParticipantId}, session {SessionId}", participantId, sessionId);
            return null;
        }
    }

    /// <inheritdoc />
    public async Task ResetTestParticipantSessionDataAsync(string participantId, int sessionId, CancellationToken ct)
    {
        try
        {
            await using var conn = await _dataSource.Value.OpenConnectionAsync(ct);
            await using var cmd = new NpgsqlCommand(
                """
                DELETE FROM "ChatMessage" WHERE "ParticipantGuid" = (SELECT "Guid" FROM "Participant" WHERE "ParticipantId" = @pid) AND "SessionId" = @sid;
                DELETE FROM "HybridSectionEngagement" WHERE "ParticipantGuid" = (SELECT "Guid" FROM "Participant" WHERE "ParticipantId" = @pid) AND "SessionId" = @sid;
                """, conn);
            cmd.Parameters.AddWithValue("pid", participantId);
            cmd.Parameters.AddWithValue("sid", sessionId);
            await cmd.ExecuteNonQueryAsync(ct);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to reset test-participant session data for {ParticipantId}, session {SessionId}", participantId, sessionId);
        }
    }

    /// <inheritdoc />
    public async Task SaveDecisionAsync(
        string participantId,
        int sessionId,
        ReviewMode reviewMode,
        ReviewDecisionType decision,
        string comment,
        CancellationToken ct)
    {
        try
        {
            await using var conn = await _dataSource.Value.OpenConnectionAsync(ct);
            await using var cmd = new NpgsqlCommand(
                """
                INSERT INTO "ReviewDecision" ("ParticipantId", "SessionId", "ReviewMode", "Decision", "Comment")
                VALUES (@pid, @sid, @mode, @decision, @comment)
                -- Conflict target moved from (ParticipantId, SessionId) to (ParticipantGuid,
                -- SessionId) -- item 1 of admin-dashboard-andrejkatin's "platform improvements
                -- round 2" plan. ParticipantGuid is auto-populated by a shared-DB trigger from
                -- ParticipantId before the conflict check runs (also fails loud with a clear
                -- Postgres exception if this ParticipantId is ambiguous across researches).
                ON CONFLICT ("ParticipantGuid", "SessionId") DO UPDATE SET
                    "ReviewMode" = EXCLUDED."ReviewMode",
                    "Decision" = EXCLUDED."Decision",
                    "Comment" = EXCLUDED."Comment",
                    "DecidedAt" = NOW()
                """, conn);
            cmd.Parameters.AddWithValue("pid", participantId);
            cmd.Parameters.AddWithValue("sid", sessionId);
            cmd.Parameters.AddWithValue("mode", reviewMode.ToString());
            cmd.Parameters.AddWithValue("decision", decision.ToString());
            cmd.Parameters.AddWithValue("comment", comment);
            await cmd.ExecuteNonQueryAsync(ct);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to save review decision for participant {ParticipantId}, session {SessionId}", participantId, sessionId);
        }
    }

    /// <inheritdoc />
    public async Task SaveChatMessageAsync(
        string participantId,
        int sessionId,
        string role,
        string content,
        CancellationToken ct,
        ChatMessageMeta? meta = null)
    {
        try
        {
            await using var conn = await _dataSource.Value.OpenConnectionAsync(ct);
            await using var cmd = new NpgsqlCommand(
                """
                INSERT INTO "ChatMessage" ("ParticipantId", "SessionId", "Role", "Content", "Model", "PromptVersion", "LatencyMs")
                VALUES (@pid, @sid, @role, @content, @model, @prompt, @latency)
                """, conn);
            cmd.Parameters.AddWithValue("pid", participantId);
            cmd.Parameters.AddWithValue("sid", sessionId);
            cmd.Parameters.AddWithValue("role", role);
            cmd.Parameters.AddWithValue("content", content);
            cmd.Parameters.AddWithValue("model", (object?)meta?.Model ?? DBNull.Value);
            cmd.Parameters.AddWithValue("prompt", (object?)meta?.PromptVersion ?? DBNull.Value);
            cmd.Parameters.AddWithValue("latency", (object?)meta?.LatencyMs ?? DBNull.Value);
            await cmd.ExecuteNonQueryAsync(ct);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to save chat message for participant {ParticipantId}, session {SessionId}", participantId, sessionId);
        }
    }

    /// <inheritdoc />
    public async Task SaveHybridSectionEventAsync(
        string participantId,
        int sessionId,
        string sectionId,
        string sectionTitle,
        HybridSectionAction action,
        int? durationSeconds,
        CancellationToken ct)
    {
        try
        {
            await using var conn = await _dataSource.Value.OpenConnectionAsync(ct);
            await using var cmd = new NpgsqlCommand(
                """
                INSERT INTO "HybridSectionEngagement"
                    ("ParticipantId", "SessionId", "SectionId", "SectionTitle", "Action", "DurationSeconds")
                VALUES (@pid, @sid, @secid, @sectitle, @action, @duration)
                """, conn);
            cmd.Parameters.AddWithValue("pid", participantId);
            cmd.Parameters.AddWithValue("sid", sessionId);
            cmd.Parameters.AddWithValue("secid", sectionId);
            cmd.Parameters.AddWithValue("sectitle", sectionTitle);
            cmd.Parameters.AddWithValue("action", action.ToString());
            cmd.Parameters.AddWithValue("duration", (object?)durationSeconds ?? DBNull.Value);
            await cmd.ExecuteNonQueryAsync(ct);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to save hybrid section event for participant {ParticipantId}, session {SessionId}, section {SectionId}", participantId, sessionId, sectionId);
        }
    }

    /// <inheritdoc />
    public async Task SaveActivityLogAsync(
        string? logId,
        string participantId,
        int sessionId,
        ReviewMode mode,
        CancellationToken ct)
    {
        // Activity logging never actually failed to start now (ActivityLogService.CreateLog is
        // always enabled), but logId can still be null for the handful of call sites that run
        // before a log exists (defensive, matches every other best-effort guard in this file).
        var rawCsv = _activityLog.GetContent(logId);
        if (rawCsv is null)
        {
            _logger.LogWarning(
                "Activity log {LogId} has no content; nothing persisted for participant {ParticipantId}, session {SessionId}",
                logId, participantId, sessionId);
            return;
        }

        try
        {
            // Data rows only — the header row doesn't count, and a trailing newline shouldn't
            // inflate the total.
            var rowCount = Math.Max(
                0,
                rawCsv.Split('\n', StringSplitOptions.RemoveEmptyEntries).Length - 1);

            var originalFilename = $"{SanitizeForFilename(participantId)}_{mode}_{DateTime.UtcNow:yyyyMMdd_HHmmss}.csv";

            // Same R2-or-DB split as every upload type in admin-dashboard-andrejkatin's server/storage/r2.mjs
            // (this is the real research instrument the user asked to keep working once hosted —
            // Postgres alone already survives hosting fine, R2 is the extra durable copy they asked
            // for specifically). "RawCsv" stays populated when R2 isn't configured — a developer
            // machine with no R2 credentials behaves exactly as before this feature existed.
            string? storageKey = null;
            string? dbRawCsv = rawCsv;
            if (_blobStorage.IsConfigured)
            {
                try
                {
                    storageKey = await _blobStorage.PutTextAsync(
                        IBlobStorageService.BuildKey("activity-logs", participantId, originalFilename),
                        rawCsv, "text/csv", ct);
                    dbRawCsv = null;
                }
                catch (Exception ex)
                {
                    // R2 upload failed — fall back to storing the CSV in Postgres itself rather than
                    // losing the research data entirely for this session.
                    _logger.LogError(ex, "R2 upload failed for activity log, participant {ParticipantId}, session {SessionId}; falling back to DB storage", participantId, sessionId);
                    storageKey = null;
                    dbRawCsv = rawCsv;
                }
            }

            await using var conn = await _dataSource.Value.OpenConnectionAsync(ct);
            await using var cmd = new NpgsqlCommand(
                """
                INSERT INTO "ActivityLog"
                    ("ParticipantId", "SessionId", "ReviewMode", "OriginalFilename", "RawCsv", "RowCount", "StorageKey")
                VALUES (@pid, @sid, @mode, @filename, @csv, @rows, @storageKey)
                ON CONFLICT ("ParticipantGuid", "SessionId") DO UPDATE SET
                    "ReviewMode"       = EXCLUDED."ReviewMode",
                    "OriginalFilename" = EXCLUDED."OriginalFilename",
                    "RawCsv"           = EXCLUDED."RawCsv",
                    "RowCount"         = EXCLUDED."RowCount",
                    "StorageKey"       = EXCLUDED."StorageKey",
                    "SavedAt"          = NOW()
                """, conn);
            cmd.Parameters.AddWithValue("pid", participantId);
            cmd.Parameters.AddWithValue("sid", sessionId);
            cmd.Parameters.AddWithValue("mode", mode.ToString());
            cmd.Parameters.AddWithValue("filename", originalFilename);
            cmd.Parameters.AddWithValue("csv", (object?)dbRawCsv ?? DBNull.Value);
            cmd.Parameters.AddWithValue("rows", rowCount);
            cmd.Parameters.AddWithValue("storageKey", (object?)storageKey ?? DBNull.Value);
            await cmd.ExecuteNonQueryAsync(ct);

            _logger.LogInformation(
                "Saved activity log ({RowCount} rows, storage={Storage}) for participant {ParticipantId}, session {SessionId}",
                rowCount, storageKey is null ? "postgres" : "r2", participantId, sessionId);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to save activity log for participant {ParticipantId}, session {SessionId}", participantId, sessionId);
        }
    }

    /// <summary>Keeps a participant id safe to use as part of a filename/object key.</summary>
    private static string SanitizeForFilename(string participantId)
    {
        var safe = new string(participantId.Where(c => char.IsLetterOrDigit(c) || c is '-' or '_').ToArray());
        return safe.Length == 0 ? "unknown" : safe;
    }

    /// <summary>
    /// Converts a postgres:// URI (Neon format, or a local Postgres URL for "developer mode" —
    /// see docs/local-dev-database.md in admin-dashboard-andrejkatin, the DB this app shares with
    /// the rest of the platform) into an Npgsql keyword connection string. Neon requires TLS,
    /// so SSL Mode=Require is used for it; a loopback host (the local Postgres Docker container)
    /// has no TLS configured at all, so SSL is disabled for it instead — same
    /// uri.IsLoopback-based distinction this codebase's CORS config already uses elsewhere.
    /// </summary>
    internal static string ToConnectionString(string url)
    {
        var uri = new Uri(url);
        var userInfo = uri.UserInfo.Split(':', 2);

        var builder = new NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.IsDefaultPort ? 5432 : uri.Port,
            Database = uri.AbsolutePath.TrimStart('/'),
            Username = Uri.UnescapeDataString(userInfo[0]),
            Password = userInfo.Length > 1 ? Uri.UnescapeDataString(userInfo[1]) : string.Empty,
            SslMode = uri.IsLoopback ? SslMode.Disable : SslMode.Require
        };
        return builder.ConnectionString;
    }

    /// <inheritdoc />
    public async ValueTask DisposeAsync()
    {
        if (_dataSource.IsValueCreated)
            await _dataSource.Value.DisposeAsync();
    }
}
