using CodeReviewAI.Api.Services;

namespace CodeReviewAI.Tests;

/// <summary>The guided baseline of the laboratory design: five fixed phases, and the prompt fingerprint stored with every AI reply.</summary>
public class BaselinePhasesTests
{
    [Fact]
    public void Order_IsTheFivePhasesOfTheProtocol()
    {
        Assert.Equal(["EYES_CLOSED", "EYES_OPEN", "REST", "READING", "TYPING"], BaselinePhases.Order);
        Assert.Equal(60, BaselinePhases.DurationSeconds);
        Assert.True(BaselinePhases.MinSecondsToEnd("EYES_OPEN") < BaselinePhases.DurationSeconds);
    }

    [Fact]
    public void Rest_LastsHalfAMinute_SoTheBaselineTakesFourAndAHalfMinutes()
    {
        BaselinePhases.Configure(null, null);
        Assert.Equal(30, BaselinePhases.DurationFor("REST"));
        Assert.Equal(60, BaselinePhases.DurationFor("READING"));
        Assert.Equal(270, BaselinePhases.Order.Sum(BaselinePhases.DurationFor));
        Assert.Equal(25, BaselinePhases.MinSecondsToEnd("REST"));
        Assert.Equal(55, BaselinePhases.MinSecondsToEnd("TYPING"));
        Assert.Equal(30, BaselinePhases.Durations["REST"]);
    }

    [Fact]
    public void Configure_ShortDemoPhasesAlsoCapTheRest()
    {
        BaselinePhases.Configure(10, null);
        Assert.Equal(10, BaselinePhases.DurationFor("REST"));
        BaselinePhases.Configure(10, 20);
        Assert.Equal(20, BaselinePhases.DurationFor("REST"));
        BaselinePhases.Configure(null, null);
    }

    [Theory]
    [InlineData("EYES_OPEN", true)]
    [InlineData("TYPING", true)]
    [InlineData("eyes_open", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void IsValid_AcceptsOnlyKnownPhases(string? phase, bool expected) =>
        Assert.Equal(expected, BaselinePhases.IsValid(phase));

    [Fact]
    public void PromptVersion_IsStablePerLanguageAndDiffersBetweenLanguages()
    {
        var sr = ClaudeService.GetSystemPromptVersion("sr");
        Assert.Equal(12, sr.Length);
        Assert.Equal(sr, ClaudeService.GetSystemPromptVersion("sr"));
        Assert.NotEqual(sr, ClaudeService.GetSystemPromptVersion("en"));
    }
}
