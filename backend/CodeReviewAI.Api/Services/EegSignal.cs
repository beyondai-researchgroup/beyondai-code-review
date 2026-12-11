using System.Net.Http.Json;

namespace CodeReviewAI.Api.Services;

/// <summary>Signal quality per electrode: <c>Channels</c> are 0 to 4 (4 = best), <c>Levels</c> good/fair/poor, <c>Overall</c> 0 to 100, <c>AgeMs</c> how old the last reading is.</summary>
public sealed record SignalQuality(Dictionary<string, double?>? Channels, Dictionary<string, string?>? Levels, double? Overall, double? AgeMs);

/// <summary>What the participant's signal check page shows: is the headset linked, and the two quality diagrams (contact and EEG quality).</summary>
public sealed record EegSignalSnapshot(bool Available, bool Connected, SignalQuality? Contact, SignalQuality? EegQuality);

/// <summary>
/// Reads the live electrode quality from the admin dashboard (it hosts the link to the EEG recorder on the laboratory laptop). The participant
/// has no access to that link: this backend asks for them, with the shared engine secret, and passes on only the quality figures
/// (never a participant id or a raw reading). Same opt-in as <see cref="IEegGuard"/>: without <c>AdminDashboard:EngineSecret</c> nothing is available.
/// </summary>
public interface IEegSignal
{
    Task<EegSignalSnapshot> GetAsync(CancellationToken ct);
}

internal sealed class EegSignal : IEegSignal
{
    private static readonly System.Text.Json.JsonSerializerOptions Json = new() { PropertyNameCaseInsensitive = true };

    private readonly HttpClient _http;
    private readonly string _baseUrl;
    private readonly string? _secret;
    private readonly ILogger<EegSignal> _logger;

    public EegSignal(HttpClient http, IConfiguration configuration, ILogger<EegSignal> logger)
    {
        _http = http;
        _logger = logger;
        _baseUrl = configuration["AdminDashboard:BaseUrl"]?.TrimEnd('/') ?? "http://localhost:4312";
        _secret = configuration["AdminDashboard:EngineSecret"];
        _http.Timeout = TimeSpan.FromSeconds(3);
    }

    public async Task<EegSignalSnapshot> GetAsync(CancellationToken ct)
    {
        if (string.IsNullOrEmpty(_secret)) return new EegSignalSnapshot(false, false, null, null);
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, $"{_baseUrl}/api/protocol-engine/eeg-signal");
            request.Headers.Add("X-Engine-Secret", _secret);
            using var response = await _http.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning("EEG signal answered {Status}", (int)response.StatusCode);
                return new EegSignalSnapshot(true, false, null, null);
            }
            var answer = await response.Content.ReadFromJsonAsync<EegSignalSnapshot>(Json, ct);
            return answer ?? new EegSignalSnapshot(true, false, null, null);
        }
        catch (Exception ex)
        {
            _logger.LogWarning("EEG signal could not be read: {Message}", ex.Message);
            return new EegSignalSnapshot(true, false, null, null);
        }
    }
}
