using CodeReviewAI.Api.Models;
using CodeReviewAI.Api.Services;
using Microsoft.Extensions.Logging.Abstractions;

namespace CodeReviewAI.Tests;

public class BaselineActivityTests
{
    private static readonly DateTime T0 = new(2026, 12, 10, 13, 0, 0, DateTimeKind.Utc);

    private static BaselinePhaseRow Phase(string name, int from, int to, int? typed = null) =>
        new(name, T0.AddSeconds(from), T0.AddSeconds(to), typed);

    [Fact]
    public void Build_gives_one_named_row_per_part_in_time_order()
    {
        var rows = BaselineActivity.Build(T0, T0.AddSeconds(20), T0.AddSeconds(30), T0.AddSeconds(300),
        [
            Phase("EYES_CLOSED", 30, 90), Phase("EYES_OPEN", 90, 150), Phase("REST", 150, 180),
            Phase("READING", 180, 240), Phase("TYPING", 240, 300, 187)
        ]);

        Assert.Equal(
            ["SignalCheck", "BaselineTotal", "BaselineEyesClosed", "BaselineEyesOpen", "BaselineRest", "BaselineReading", "BaselineTyping"],
            rows.Select(r => r.EventType));
        Assert.Equal("typedChars=187", rows[^1].Detail);
        Assert.Equal((T0.AddSeconds(150), T0.AddSeconds(180)), (rows[4].StartedAt, rows[4].EndedAt));
    }

    [Fact]
    public void Build_leaves_out_what_did_not_happen()
    {
        Assert.Empty(BaselineActivity.Build(null, null, null, null, []));
        // The introduction: a signal check and no baseline.
        var intro = BaselineActivity.Build(T0, T0.AddSeconds(20), null, null, []);
        Assert.Equal("SignalCheck", Assert.Single(intro).EventType);
        // A phase that never ended is not a row.
        Assert.Empty(BaselineActivity.Build(null, null, T0, null, [new BaselinePhaseRow("EYES_CLOSED", T0, null, null)]));
    }

    [Fact]
    public void CreateLog_writes_the_setup_rows_before_SessionStarted()
    {
        var service = new ActivityLogService(NullLogger<ActivityLogService>.Instance);
        var logId = service.CreateLog("s", "p01", 3, ReviewMode.Report,
            [new SetupActivity("BaselineRest", null, T0, T0.AddSeconds(30))]);

        var lines = service.GetContent(logId)!.Split('\n', StringSplitOptions.RemoveEmptyEntries);

        Assert.Equal(3, lines.Length);
        Assert.Equal("2026-12-10T13:00:00.0000000Z,2026-12-10T13:00:30.0000000Z,p01,3,Report,BaselineRest,", lines[1]);
        Assert.Contains("SessionStarted", lines[2]);
    }
}
