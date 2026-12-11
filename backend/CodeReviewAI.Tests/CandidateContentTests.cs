using CodeReviewAI.Api.Models;
using CodeReviewAI.Api.Services;

namespace CodeReviewAI.Tests;

/// <summary>
/// The candidate PRs #5 to #14 get an extended documentation and reference excerpts for the chat assistant; every other PR
/// (the pilot's PRs 1 to 4 above all) must be served exactly as before.
/// </summary>
public class CandidateContentTests
{
    private const string Owner = "beyondai-researchgroup";

    private static PrContext MakePr() =>
        new("Title", "Description", "alice", "master", "f/task", [new PrFile("a.cs", "modified", 1, 0, "@@ -1 +1 @@\n+x")], ["c"], DateTime.UtcNow);

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    [InlineData(4)]
    [InlineData(15)]
    [InlineData(null)]
    public void Documentation_ForOtherPrs_IsExactlyTheOriginal(int? pr)
    {
        foreach (var lang in new[] { "sr", "en" })
            Assert.Equal(StaticReportContent.Get(lang), StaticReportContent.Get(lang, Owner, pr));
    }

    [Fact]
    public void Documentation_ForOtherOwner_IsExactlyTheOriginal()
    {
        Assert.Equal(StaticReportContent.Get("sr"), StaticReportContent.Get("sr", "someone-else", 7));
    }

    [Theory]
    [InlineData("sr")]
    [InlineData("en")]
    public void Documentation_ForCandidates_IsTheSameForEveryPr_WithoutTwoSections_AndWithStandardsAtTheEnd(string lang)
    {
        var original = StaticReportContent.Get(lang);
        var originalSections = ReportSectionSplitter.Split(original);
        Assert.Equal(18, originalSections.Count);

        var first = StaticReportContent.Get(lang, Owner, 5);
        for (var pr = 5; pr <= 14; pr++)
        {
            var extended = StaticReportContent.Get(lang, Owner, pr);
            Assert.NotEqual(original, extended);
            // The same document for every candidate: the help must not depend on which PR is open.
            Assert.Equal(first, extended);

            var sections = ReportSectionSplitter.Split(extended);
            // Testing strategy and roadmap are gone, one standards section is added at the end.
            Assert.Equal(17, sections.Count);
            var titles = sections.Select(s => s.Title).ToList();
            Assert.DoesNotContain(titles, t => t is "Strategija testiranja" or "Testing Strategy" or "Plan daljeg razvoja" or "Roadmap");
            Assert.Contains(titles[^1], new[] { "Standardi i smernice", "Standards and Guidelines" });
            // Everything before the removed sections keeps its position and id, so engagement data stays comparable.
            Assert.Equal(originalSections.Take(13).Select(s => (s.Id, s.Title)), sections.Take(13).Select(s => (s.Id, s.Title)));
            Assert.Equal(originalSections.Skip(14).Take(3).Select(s => s.Title), sections.Skip(13).Take(3).Select(s => s.Title));

            Assert.Contains("RFC 6962", extended);
            Assert.Contains("OWASP", extended);
            Assert.Contains("FIPS 180-4", extended);
            Assert.Contains("`sub`", extended);
            Assert.Contains("DbContext", extended);
            // The standards are listed once, in their own section, not repeated inside the security section.
            Assert.DoesNotContain("Referentni standardi i smernice", extended);
            Assert.DoesNotContain("Reference Standards and Guidelines", extended);
        }
    }

    [Fact]
    public void ReferenceContent_OnlyForCandidates()
    {
        foreach (var pr in new int?[] { 1, 2, 3, 4, 15, null })
            Assert.Null(StaticReferenceContent.Get(Owner, pr));
        Assert.Null(StaticReferenceContent.Get("someone-else", 9));

        for (var pr = 5; pr <= 14; pr++)
            Assert.False(string.IsNullOrWhiteSpace(StaticReferenceContent.Get(Owner, pr)));
    }

    private readonly ContextManagerService _svc = new();

    private static bool HasDocsBlock(List<ApiMessage> messages) =>
        messages.Any(m => m.Role == "user" && m.Content.StartsWith("## Referentni standard", StringComparison.Ordinal));

    [Fact]
    public void ConcreteQuestion_PullsReferenceExcerpt_ForCandidate()
    {
        var reference = StaticReferenceContent.Get(Owner, 9);
        var messages = _svc.BuildMessages(MakePr(), [], "Da li je dupliranje u skladu sa RFC 6962?", docsContent: null, referenceContent: reference);
        Assert.True(HasDocsBlock(messages));
        Assert.Contains(messages, m => m.Content.Contains("CVE-2012-2459"));
    }

    [Theory]
    [InlineData("Da li je ovaj PR dobar?")]
    [InlineData("Šta misliš o ovoj izmeni?")]
    [InlineData("Ima li problema u ovom kodu?")]
    [InlineData("Do you recommend approving this?")]
    public void GeneralQuestion_DoesNotPullReferenceExcerpt(string question)
    {
        var reference = StaticReferenceContent.Get(Owner, 9);
        var messages = _svc.BuildMessages(MakePr(), [], question, docsContent: "FIPS text", referenceContent: reference);
        Assert.False(HasDocsBlock(messages));
    }

    [Fact]
    public void OtherPrs_KeepTheOriginalTriggerWordsAndBlock()
    {
        // No reference excerpt: a question that names RFC or OWASP does not pull the repository docs, a NIST question still does.
        var withoutTrigger = _svc.BuildMessages(MakePr(), [], "Da li je ovo u skladu sa RFC 9110?", docsContent: "FIPS text");
        Assert.False(HasDocsBlock(withoutTrigger));

        var withNist = _svc.BuildMessages(MakePr(), [], "Da li je ovo u skladu sa NIST standardom?", docsContent: "FIPS text");
        Assert.True(HasDocsBlock(withNist));
        Assert.Contains(withNist, m => m.Content == "## Referentni standard/specifikacija\n\nFIPS text" || m.Content.Replace("\r\n", "\n") == "## Referentni standard/specifikacija\n\nFIPS text");
    }

    [Fact]
    public void ReferenceExcerpt_IsAddedAfterRepositoryDocs()
    {
        var reference = StaticReferenceContent.Get(Owner, 10);
        var messages = _svc.BuildMessages(MakePr(), [], "Da li je ovo u skladu sa NIST standardom?", docsContent: "FIPS text", referenceContent: reference);
        var block = messages.First(m => m.Content.StartsWith("## Referentni standard", StringComparison.Ordinal)).Content;
        Assert.True(block.IndexOf("FIPS text", StringComparison.Ordinal) < block.IndexOf("SP 800-131A", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("sr")]
    [InlineData("en")]
    public void SystemPrompt_WithoutCandidate_IsUnchanged_AndCandidateExtendsItOnly(string lang)
    {
        var plain = ClaudeService.GetSystemPrompt(lang);
        Assert.Equal(plain, ClaudeService.GetSystemPrompt(lang, false));
        var candidate = ClaudeService.GetSystemPrompt(lang, true);
        Assert.StartsWith(plain, candidate);
        Assert.True(candidate.Length > plain.Length);
        Assert.NotEqual(ClaudeService.GetSystemPromptVersion(lang), ClaudeService.GetSystemPromptVersion(lang, true));
        Assert.Equal(ClaudeService.GetSystemPromptVersion(lang), ClaudeService.GetSystemPromptVersion(lang, false));
    }
}
