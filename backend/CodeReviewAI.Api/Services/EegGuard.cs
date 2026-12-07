using System.Net.Http.Json;

namespace CodeReviewAI.Api.Services;

/// <summary>Whether the participant's research needs the EEG device, and whether the recorder reports it connected.</summary>
public sealed record EegState(bool Required, bool Connected);

/// <summary>
/// Asks the admin dashboard (which hosts the live link to the EEG recorder on the laboratory laptop) whether the EEG device is connected,
/// so the baseline of a research that uses EEG cannot start without it. Opt-in: with no <c>AdminDashboard:EngineSecret</c> configured
/// nothing is required (the deployed app, classic studies). When the research needs EEG and the answer cannot be obtained the baseline is
/// refused: a recording nobody could confirm is worse than a short delay.
/// </summary>
public interface IEegGuard
{
    Task<EegState> CheckAsync(string participantId, CancellationToken ct);
}

internal sealed class EegGuard : IEegGuard
{
    private readonly HttpClient _http;
    private readonly string? _baseUrl;
    private readonly string? _secret;
    private readonly ILogger<EegGuard> _logger;

    public EegGuard(HttpClient http, IConfiguration configuration, ILogger<EegGuard> logger)
    {
        _http = http;
        _logger = logger;
        _baseUrl = configuration["AdminDashboard:BaseUrl"]?.TrimEnd('/') ?? "http://localhost:4312";
        _secret = configuration["AdminDashboard:EngineSecret"];
        _http.Timeout = TimeSpan.FromSeconds(3);
    }

    private sealed record Answer(bool Required, bool Connected);

    public async Task<EegState> CheckAsync(string participantId, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(_secret)) return new EegState(false, true);
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, $"{_baseUrl}/api/protocol-engine/eeg-status?participantId={Uri.EscapeDataString(participantId)}");
            request.Headers.Add("X-Engine-Secret", _secret);
            using var response = await _http.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning("EEG status answered {Status}", (int)response.StatusCode);
                return new EegState(true, false);
            }
            var answer = await response.Content.ReadFromJsonAsync<Answer>(new System.Text.Json.JsonSerializerOptions { PropertyNameCaseInsensitive = true }, ct);
            return answer is null ? new EegState(true, false) : new EegState(answer.Required, answer.Connected);
        }
        catch (Exception ex)
        {
            _logger.LogWarning("EEG status could not be read: {Message}", ex.Message);
            return new EegState(true, false);
        }
    }
}
