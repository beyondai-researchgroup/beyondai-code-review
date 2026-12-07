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
        Assert.True(BaselinePhases.MinSecondsToEnd < BaselinePhases.DurationSeconds);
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
