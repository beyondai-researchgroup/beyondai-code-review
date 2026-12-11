using System.Collections.Concurrent;
using System.Globalization;
using System.Net.Http.Json;
using System.Threading.Channels;
using CodeReviewAI.Api.Models;

namespace CodeReviewAI.Api.Services;

/// <summary>
/// Passes the participant's last meaningful on-screen activity to the admin portal's "EEG uživo" page, so the researcher can relate a change
/// of an index to what the participant was doing. Local-lab only and opt-in: nothing is sent without <c>AdminDashboard:EngineSecret</c>.
/// Never blocks and never throws (a bounded queue drops the oldest item; failures are only logged). Only a neutral kind and, for a file or
/// a documentation section, its name are sent: never the text of a message the participant wrote.
/// </summary>
public interface ILiveActivityNotifier
{
    /// <summary>Offers one activity-log event; it is mapped to a neutral kind, or ignored when it carries no information (clicks, resizes).</summary>
    void Publish(string participantId, int studySessionId, ReviewMode mode, string eventType, string? detail, DateTime at);
}

/// <summary>One activity as the admin portal receives it.</summary>
public sealed record LiveActivity(string ParticipantId, int SessionId, string Mode, string Kind, string? Detail, DateTime At);

internal sealed class LiveActivityNotifier : BackgroundService, ILiveActivityNotifier
{
    /// <summary>Key presses in the chat box are collapsed into at most one "writing" report in this time.</summary>
    internal static readonly TimeSpan WritingGap = TimeSpan.FromSeconds(2);

    private readonly Channel<LiveActivity> _queue = Channel.CreateBounded<LiveActivity>(
        new BoundedChannelOptions(64) { FullMode = BoundedChannelFullMode.DropOldest, SingleReader = true });
    private readonly ConcurrentDictionary<string, DateTime> _lastWriting = new();
    private readonly IHttpClientFactory _http;
    private readonly string _baseUrl;
    private readonly string? _secret;
    private readonly ILogger<LiveActivityNotifier> _logger;

    public LiveActivityNotifier(IHttpClientFactory http, IConfiguration configuration, ILogger<LiveActivityNotifier> logger)
    {
        _http = http;
        _logger = logger;
        _baseUrl = configuration["AdminDashboard:BaseUrl"]?.TrimEnd('/') ?? "http://localhost:4312";
        _secret = configuration["AdminDashboard:EngineSecret"];
    }

    public void Publish(string participantId, int studySessionId, ReviewMode mode, string eventType, string? detail, DateTime at)
    {
        if (string.IsNullOrEmpty(_secret) || string.IsNullOrEmpty(participantId)) return;
        var mapped = Map(eventType, detail);
        if (mapped is null) return;
        var (kind, shownDetail) = mapped.Value;
        if (kind == "CHAT_WRITING")
        {
            var key = participantId + ":" + studySessionId.ToString(CultureInfo.InvariantCulture);
            if (_lastWriting.TryGetValue(key, out var last) && at - last < WritingGap) return;
            _lastWriting[key] = at;
        }
        _queue.Writer.TryWrite(new LiveActivity(participantId, studySessionId, mode.ToString(), kind, shownDetail, at));
    }

    /// <summary>Neutral kind (and the name of a file or section) for an activity-log event, or null when it is not worth showing.</summary>
    internal static (string Kind, string? Detail)? Map(string eventType, string? detail)
    {
        var text = detail?.Trim();
        return eventType switch
        {
            "SessionStarted" => ("SESSION_START", null),
            "SessionEnded" => ("SESSION_END", null),
            "FileSelected" => string.Equals(text, "(deselected)", StringComparison.OrdinalIgnoreCase) ? ("FILE_CLOSE", null) : ("FILE", Trim(text)),
            "SectionExpand" => ("SECTION_OPEN", Trim(text)),
            "SectionCollapse" => ("SECTION_CLOSE", Trim(text)),
            "ChatMessageSent" => ("CHAT_SENT", null),
            "ChatMessageReceived" => ("CHAT_REPLY", null),
            "ChatStopped" => ("CHAT_STOPPED", null),
            "HybridChatOpened" => ("CHAT_OPEN", null),
            "HybridChatClosed" => ("CHAT_CLOSE", null),
            "DescriptionToggled" => text is not null && text.Contains("opened", StringComparison.OrdinalIgnoreCase) ? ("DESCRIPTION_OPEN", null) : ("DESCRIPTION_CLOSE", null),
            "FinishModalOpened" => ("DECISION_OPEN", null),
            "FinishModalClosed" => ("DECISION_CLOSE", null),
            "KeyPress" when text is not null && text.Contains("in chat/textarea", StringComparison.OrdinalIgnoreCase) => ("CHAT_WRITING", null),
            _ => null
        };
    }

    private static string? Trim(string? s) => string.IsNullOrEmpty(s) ? null : s.Length > 120 ? s[..120] : s;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (string.IsNullOrEmpty(_secret)) return;
        var client = _http.CreateClient("live-activity");
        client.Timeout = TimeSpan.FromSeconds(3);
        try
        {
            await foreach (var item in _queue.Reader.ReadAllAsync(stoppingToken))
            {
                try
                {
                    using var request = new HttpRequestMessage(HttpMethod.Post, $"{_baseUrl}/api/protocol-engine/live-activity")
                    {
                        Content = JsonContent.Create(new { participantId = item.ParticipantId, sessionId = item.SessionId, mode = item.Mode, kind = item.Kind, detail = item.Detail, at = item.At })
                    };
                    request.Headers.Add("X-Engine-Secret", _secret);
                    using var response = await client.SendAsync(request, stoppingToken);
                    if (!response.IsSuccessStatusCode) _logger.LogDebug("Live activity answered {Status}", (int)response.StatusCode);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { throw; }
                catch (Exception ex)
                {
                    _logger.LogDebug("Live activity could not be sent: {Message}", ex.Message);
                }
            }
        }
        catch (OperationCanceledException) { /* shutting down */ }
    }
}
