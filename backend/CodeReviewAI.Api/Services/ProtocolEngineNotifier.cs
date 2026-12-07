using System.Net.Http.Json;

namespace CodeReviewAI.Api.Services;

/// <summary>
/// Tells the admin dashboard's protocol engine that a participant has made progress, so it can complete the step and go on (the same call the
/// other participant apps make). Opt-in: with no <c>AdminDashboard:EngineSecret</c> configured nothing is sent. Best-effort: failures are logged,
/// never thrown, because the engine also reconciles on its daily sweep and when a researcher opens the participant page.
/// </summary>
public interface IProtocolEngineNotifier
{
    Task AdvanceAsync(Guid participantGuid, CancellationToken ct);
}

internal sealed class ProtocolEngineNotifier : IProtocolEngineNotifier
{
    private readonly HttpClient _http;
    private readonly string _baseUrl;
    private readonly string? _secret;
    private readonly ILogger<ProtocolEngineNotifier> _logger;

    public ProtocolEngineNotifier(HttpClient http, IConfiguration configuration, ILogger<ProtocolEngineNotifier> logger)
    {
        _http = http;
        _logger = logger;
        _baseUrl = configuration["AdminDashboard:BaseUrl"]?.TrimEnd('/') ?? "http://localhost:4312";
        _secret = configuration["AdminDashboard:EngineSecret"];
        _http.Timeout = TimeSpan.FromSeconds(5);
    }

    public async Task AdvanceAsync(Guid participantGuid, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(_secret)) return;
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, $"{_baseUrl}/api/protocol-engine/advance")
            {
                Content = JsonContent.Create(new { participantGuid })
            };
            request.Headers.Add("X-Engine-Secret", _secret);
            using var response = await _http.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode)
                _logger.LogWarning("Protocol engine advance answered {Status}", (int)response.StatusCode);
        }
        catch (Exception ex)
        {
            _logger.LogWarning("Protocol engine could not be notified: {Message}", ex.Message);
        }
    }
}
