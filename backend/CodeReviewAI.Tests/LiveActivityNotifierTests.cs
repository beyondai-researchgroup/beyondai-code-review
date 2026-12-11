using CodeReviewAI.Api.Services;
using Xunit;

namespace CodeReviewAI.Tests;

/// <summary>What the researcher's live EEG page may learn about the participant's activity: a neutral kind, never the text of a message.</summary>
public class LiveActivityNotifierTests
{
    [Theory]
    [InlineData("FileSelected", "src/Wallet.cs", "FILE", "src/Wallet.cs")]
    [InlineData("FileSelected", "(deselected)", "FILE_CLOSE", null)]
    [InlineData("SectionExpand", "Standardi i smernice", "SECTION_OPEN", "Standardi i smernice")]
    [InlineData("SectionCollapse", "Arhitektura", "SECTION_CLOSE", "Arhitektura")]
    [InlineData("ChatMessageSent", "ovo je pitanje koje ne sme da se pošalje", "CHAT_SENT", null)]
    [InlineData("ChatMessageReceived", "odgovor AI", "CHAT_REPLY", null)]
    [InlineData("DescriptionToggled", "opened", "DESCRIPTION_OPEN", null)]
    [InlineData("DescriptionToggled", "closed", "DESCRIPTION_CLOSE", null)]
    [InlineData("FinishModalOpened", null, "DECISION_OPEN", null)]
    [InlineData("KeyPress", "a in chat/textarea", "CHAT_WRITING", null)]
    public void Map_gives_a_neutral_kind_and_never_the_message_text(string eventType, string? detail, string kind, string? shown)
    {
        var mapped = LiveActivityNotifier.Map(eventType, detail);

        Assert.NotNull(mapped);
        Assert.Equal(kind, mapped!.Value.Kind);
        Assert.Equal(shown, mapped.Value.Detail);
    }

    [Theory]
    [InlineData("Click", "button: Pošalji")]
    [InlineData("PanelResized", "chat: collapsed")]
    [InlineData("KeyPress", "Enter in body")]
    [InlineData("TabClosed", null)]
    public void Map_ignores_events_without_information(string eventType, string? detail)
    {
        Assert.Null(LiveActivityNotifier.Map(eventType, detail));
    }
}
