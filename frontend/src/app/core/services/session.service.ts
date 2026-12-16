import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { PrSummaryResponse } from '../models/pr-summary.model';
import { ReviewMode } from '../models/review-mode.model';
import { ReviewDecision, SubmitDecisionRequest } from '../models/review-decision.model';
import { I18nService } from './i18n.service';

interface SessionCreatedResponse {
  sessionId: string;
}

/** Reference-review queue: the next PR to review and how far the participant has come. */
export interface StudyQueueInfo {
  mode: 'AI' | 'REPORT' | 'HYBRID';
  /** 1-based position of the PR that is next. */
  index: number;
  total: number;
  done: number;
  /** This PR was opened before and not finished (the browser was closed): the participant continues it. */
  interrupted: boolean;
}

export interface StudyLoginResponse {
  allFinished: boolean;
  consentRequired?: boolean;
  /** True when the next session is this participant's first experimental session and the
   *  researcher hasn't marked the baseline (EEG) measurement done yet in the Admin Dashboard —
   *  nothing for the participant to do but wait. */
  baselineRequired?: boolean;
  /** Only present on a link-login response — Login's own caller already knows the id (they typed
   *  it); LinkLogin's caller only ever held an opaque token, never the participant id itself. */
  participantId?: string;
  sessionId?: number;
  sessionName?: string;
  /** Locked once at the Consent app (Participant.Language) — applied instead of a picker here. */
  language?: 'sr' | 'en';
  /** Per-app participant timer (2026-09-11) — null when disabled. StartReviewResponse's own copy
   *  is the one actually applied (see study-login.component.ts); this is just shape parity. */
  timerMinutes?: number | null;
  /** The timer does not stop the participant at zero: it keeps counting into the minus (Research.TimerCodeReviewContinues). */
  timerContinues?: boolean;
  /** Whether this participant is a fixed, repeatable-use test participant — false/absent for
   *  every real participant, who only ever reached this response via a personal link. */
  isTestParticipant?: boolean;
  /** false = the researcher hides the BeyondAI logo / name from participants of this research. */
  showBranding?: boolean;
  /** Laboratory design: the researcher has not opened the next session yet. `unlockAt` (ISO) is when the
   *  minimum gap after the previous session ends, only present while that is still ahead. */
  waitingForResearcher?: boolean;
  unlockAt?: string | null;
  /** Laboratory design: the session is open but the headset signal still has to be checked (before the baseline). */
  signalCheckPending?: boolean;
  /** Laboratory design: the session is open but its guided baseline (5 phases) has to be recorded first. */
  baselinePending?: boolean;
  /** Laboratory design: the baseline is done but the researcher has not let the participant start the review yet. */
  reviewPending?: boolean;
  labSession?: boolean;
  /** Reference-review queue (one person reviews several PRs, each started by themselves). */
  queue?: StudyQueueInfo | null;
}

/** Quality per electrode: channels 0 to 4 (4 best), levels good/fair/poor, overall 0 to 100, ageMs = how old the last reading is. */
export interface SignalQualityDto {
  channels: Record<string, number | null> | null;
  levels: Record<string, string | null> | null;
  overall: number | null;
  ageMs: number | null;
}

/** Answer of the signal-check status call (done = this session's check is already finished). */
export interface SignalStatusResponse {
  done: boolean;
  connected?: boolean;
  contact?: SignalQualityDto | null;
  eegQuality?: SignalQualityDto | null;
}

export type BaselinePhaseName = 'EYES_OPEN' | 'EYES_CLOSED' | 'REST' | 'READING' | 'TYPING';

/** The guided baseline of the current laboratory session, as the backend reports it. */
export interface BaselineStatusResponse {
  participantId: string;
  sessionId: number;
  sessionName: string;
  order: BaselinePhaseName[];
  /** Length of a normal phase; the pause is shorter, see `durations`. */
  durationSeconds: number;
  /** Length of every phase by name (seconds). Older backends do not send it. */
  durations?: Partial<Record<BaselinePhaseName, number>>;
  /** 1 = first laboratory review session, 2 = second (they have different reading and typing texts). Older backends do not send it. */
  textVariant?: 1 | 2;
  done: boolean;
  phases: { phase: BaselinePhaseName; startedAt: string; endedAt: string | null; typedChars: number | null }[];
  /** Present on the status answer: does the research need the EEG device and is it connected now? */
  eeg?: { required: boolean; connected: boolean };
}

export interface StartReviewResponse {
  sessionId: string;
  summary: PrSummaryResponse;
  /** Per-app participant timer (2026-09-11) — null when disabled. */
  timerMinutes?: number | null;
  /** The timer does not stop the participant at zero: it keeps counting into the minus (Research.TimerCodeReviewContinues). */
  timerContinues?: boolean;
}

interface LoadPrRequest {
  gitHubToken: string;
  owner: string;
  repo: string;
  prNumber: number;
  reviewMode: ReviewMode;
  lang: string;
}

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly http = inject(HttpClient);
  private readonly i18n = inject(I18nService);
  private readonly apiUrl = `${environment.apiUrl}/session`;

  /** Creates a new review session and returns its ID. */
  createSession(): Observable<string> {
    return this.http
      .post<SessionCreatedResponse>(`${this.apiUrl}`, {})
      .pipe(map(res => res.sessionId));
  }

  /** Loads a GitHub PR into an existing session. */
  loadPr(
    sessionId: string,
    token: string,
    owner: string,
    repo: string,
    prNumber: number,
    reviewMode: ReviewMode = ReviewMode.Ai
  ): Observable<PrSummaryResponse> {
    const body: LoadPrRequest = { gitHubToken: token, owner, repo, prNumber, reviewMode, lang: this.i18n.lang() };
    return this.http.post<PrSummaryResponse>(
      `${this.apiUrl}/${sessionId}/load-pr`,
      body
    );
  }

  /**
   * Streams an AI report for a Report-mode session via SSE.
   * Emits text chunks as they arrive; completes when [DONE] is received.
   */
  generateReport(sessionId: string, regenerate = false): Observable<string> {
    return new Observable<string>(subscriber => {
      const controller = new AbortController();
      const params = new URLSearchParams();
      if (regenerate) params.set('regenerate', 'true');
      params.set('lang', this.i18n.lang());
      const url = `${this.apiUrl}/${sessionId}/report/generate?${params}`;

      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
        signal: controller.signal
      })
        .then(async response => {
          if (!response.ok) {
            const errorText = await response.text();
            subscriber.error(new Error(`HTTP ${response.status}: ${errorText}`));
            return;
          }

          const reader = response.body!.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;

              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split('\n');
              buffer = lines.pop() ?? '';

              for (const line of lines) {
                const trimmed = line.trim();
                if (trimmed === 'data: [DONE]') {
                  subscriber.complete();
                  return;
                }
                if (trimmed.startsWith('data: ')) {
                  const json = trimmed.slice('data: '.length);
                  try {
                    const event = JSON.parse(json) as { text?: string };
                    if (event.text) subscriber.next(event.text);
                  } catch { }
                }
              }
            }
          } catch (err) {
            if ((err as Error).name !== 'AbortError') subscriber.error(err);
          }

          subscriber.complete();
        })
        .catch(err => {
          if ((err as Error).name !== 'AbortError') subscriber.error(err);
        });

      return () => controller.abort();
    });
  }

  /**
   * Switches an Intro-session's mode in place (AI ↔ Report) so the guided tour can show both
   * live on the same demo PR. The backend rejects this for real AI/Report study sessions.
   */
  switchMode(sessionId: string, mode: ReviewMode): Observable<{ mode: ReviewMode }> {
    return this.http.post<{ mode: ReviewMode }>(
      `${this.apiUrl}/${sessionId}/mode`,
      { mode }
    );
  }

  /** Submits the human reviewer's own decision and comment for the current session. */
  submitDecision(sessionId: string, payload: SubmitDecisionRequest): Observable<ReviewDecision> {
    return this.http.post<ReviewDecision>(
      `${this.apiUrl}/${sessionId}/decision`,
      payload
    );
  }

  /** Asks Claude for 4 contextual follow-up question suggestions based on session history. */
  getSuggestions(sessionId: string): Observable<string[]> {
    const params = new URLSearchParams({ lang: this.i18n.lang() });
    return this.http
      .post<{ suggestions: string[] }>(`${this.apiUrl}/${sessionId}/chat/suggestions?${params}`, {})
      .pipe(map(r => r.suggestions));
  }

  /** Returns the PR summary for an already-loaded session. */
  getPrSummary(sessionId: string): Observable<PrSummaryResponse> {
    return this.http.get<PrSummaryResponse>(
      `${this.apiUrl}/${sessionId}/pr-summary`
    );
  }

  /**
   * Streams AI response chunks using the Fetch API + ReadableStream.
   * HttpClient is intentionally avoided here — it buffers SSE responses.
   */
  streamChat(sessionId: string, message: string): Observable<string> {
    return new Observable<string>(subscriber => {
      const controller = new AbortController();
      const url = `${this.apiUrl}/${sessionId}/chat/stream`;

      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, lang: this.i18n.lang() }),
        signal: controller.signal
      })
        .then(async response => {
          if (!response.ok) {
            const errorText = await response.text();
            subscriber.error(new Error(`HTTP ${response.status}: ${errorText}`));
            return;
          }

          const reader = response.body!.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;

              buffer += decoder.decode(value, { stream: true });

              // Split on newlines; keep any incomplete trailing line in the buffer.
              const lines = buffer.split('\n');
              buffer = lines.pop() ?? '';

              for (const line of lines) {
                const trimmed = line.trim();
                if (trimmed === 'data: [DONE]') {
                  subscriber.complete();
                  return;
                }
                if (trimmed.startsWith('data: ')) {
                  const json = trimmed.slice('data: '.length);
                  try {
                    const event = JSON.parse(json) as { text?: string };
                    if (event.text) {
                      subscriber.next(event.text);
                    }
                  } catch {
                    // Malformed SSE line — skip.
                  }
                }
              }
            }
          } catch (err) {
            if ((err as Error).name !== 'AbortError') {
              subscriber.error(err);
            }
          }

          subscriber.complete();
        })
        .catch(err => {
          if ((err as Error).name !== 'AbortError') {
            subscriber.error(err);
          }
        });

      // Teardown: abort the fetch when the Observable is unsubscribed.
      return () => controller.abort();
    });
  }

  /** Returns the unified diff patch for a single file in the loaded PR. */
  getFilePatch(sessionId: string, fileName: string): Observable<string | null> {
    const params = new URLSearchParams({ fileName });
    return this.http
      .get<{ patch: string | null }>(`${this.apiUrl}/${sessionId}/file-patch?${params}`)
      .pipe(map(res => res.patch));
  }

  /**
   * Fetches the repository file tree and key file contents and stores them in the session.
   * Requires the PR to be loaded first (token/owner/repo are reused from that call).
   */
  loadRepoContext(sessionId: string): Observable<{ loaded: boolean; charCount: number }> {
    return this.http.post<{ loaded: boolean; charCount: number }>(
      `${this.apiUrl}/${sessionId}/load-repo-context`,
      {}
    );
  }

  /** Deletes a session immediately. */
  deleteSession(sessionId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${sessionId}`);
  }

  /**
   * Records one expand/collapse event for a Hybrid-mode documentation accordion section.
   * Best-effort, fire-and-forget — never blocks the participant. Uses a raw `fetch` with
   * `keepalive: true` (not HttpClient, which has no such option) so the call survives a
   * `beforeunload`/hard-navigation moment, e.g. flushing a still-open section right as the
   * decision-submit handoff redirects away from this app.
   */
  recordHybridSectionEvent(
    sessionId: string,
    payload: { sectionId: string; sectionTitle: string; action: 'Expand' | 'Collapse'; durationSeconds?: number }
  ): void {
    this.trackEvent(fetch(`${this.apiUrl}/${sessionId}/hybrid/section-event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true
    }).catch(() => { /* best-effort, never blocks the participant */ }));
  }

  /**
   * Records one participant activity entry (a click, a resize, a search, ...) to the session's
   * activity-log CSV file (local-dev-only; a silent no-op backend-side when disabled). Best-effort,
   * fire-and-forget — same `fetch` + `keepalive: true` pattern as `recordHybridSectionEvent` above,
   * since some callers (e.g. a `beforeunload` flush) need the call to survive a hard navigation.
   */
  recordActivity(
    sessionId: string,
    event: { eventType: string; detail?: string | null; startedAt?: Date; endedAt?: Date | null }
  ): void {
    this.trackEvent(fetch(`${this.apiUrl}/${sessionId}/activity-log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventType: event.eventType,
        detail: event.detail ?? null,
        startedAt: (event.startedAt ?? new Date()).toISOString(),
        endedAt: event.endedAt ? event.endedAt.toISOString() : null
      }),
      keepalive: true
    }).catch(() => { /* best-effort, never blocks the participant */ }));
  }

  /**
   * Reference-review queue: tells the backend the PR is now on screen, so the time to the decision is measured from this moment.
   * Same fire-and-forget pattern as the activity log; no-op backend-side for any other session.
   */
  reviewOpened(sessionId: string): void {
    this.trackEvent(fetch(`${this.apiUrl}/${sessionId}/review-opened`, { method: 'POST', keepalive: true })
      .catch(() => { /* best-effort, never blocks the participant */ }));
  }

  /** Event requests (activity log, Hybrid section events) still on their way to the backend. */
  private readonly pendingEvents = new Set<Promise<unknown>>();

  private trackEvent(request: Promise<unknown>): void {
    this.pendingEvents.add(request);
    request.finally(() => this.pendingEvents.delete(request));
  }

  /**
   * Resolves once every event request sent so far has settled, or after `timeoutMs`. Call it before
   * deleting a session: the backend saves the activity log and section events at deletion, so an
   * event that arrives afterwards is lost (404).
   */
  whenEventsSent(timeoutMs = 3000): Promise<void> {
    const all = Promise.allSettled([...this.pendingEvents]).then(() => undefined);
    return Promise.race([all, new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))]);
  }

  // ── Study flow ────────────────────────────────────────────────────────────

  /** Validates the participant and returns their next unfinished study session. Test participants
   *  only — every other participant logs in via {@link studyLinkLogin} instead. */
  studyLogin(participantId: string): Observable<StudyLoginResponse> {
    return this.http.post<StudyLoginResponse>(
      `${environment.apiUrl}/study/login`,
      { participantId }
    );
  }

  /** Resolves a personal-link token and logs in exactly like {@link studyLogin} — the only entry
   *  point for every non-test participant. */
  studyLinkLogin(token: string): Observable<StudyLoginResponse> {
    return this.http.post<StudyLoginResponse>(
      `${environment.apiUrl}/study/link-login`,
      { token }
    );
  }

  /** Live headset signal for the check page shown before the baseline (contact quality and EEG quality per electrode). */
  signalStatus(participantId: string, linkToken: string | null): Observable<SignalStatusResponse> {
    return this.http.post<SignalStatusResponse>(`${environment.apiUrl}/study/signal/status`, { participantId, linkToken });
  }

  /** The researcher judged the signal stable (clicked "Continue" on the participant's screen): the baseline may start. */
  signalComplete(participantId: string, linkToken: string | null): Observable<{ done: boolean }> {
    return this.http.post<{ done: boolean }>(`${environment.apiUrl}/study/signal/complete`, { participantId, linkToken });
  }

  /** Where the guided baseline of the participant's current laboratory session stands. */
  baselineStatus(participantId: string, linkToken: string | null): Observable<BaselineStatusResponse> {
    return this.http.post<BaselineStatusResponse>(`${environment.apiUrl}/study/baseline/status`, { participantId, linkToken });
  }

  /** Starts or ends one baseline phase (the backend also writes the EEG marker). `typedChars` goes with the end of the typing phase. */
  baselinePhase(
    participantId: string,
    linkToken: string | null,
    phase: BaselinePhaseName,
    action: 'start' | 'end',
    typedChars: number | null = null
  ): Observable<BaselineStatusResponse> {
    return this.http.post<BaselineStatusResponse>(
      `${environment.apiUrl}/study/baseline/phase`,
      { participantId, linkToken, phase, action, typedChars }
    );
  }

  /** Marks the baseline finished after all five phases ended. */
  baselineComplete(participantId: string, linkToken: string | null): Observable<BaselineStatusResponse> {
    return this.http.post<BaselineStatusResponse>(`${environment.apiUrl}/study/baseline/complete`, { participantId, linkToken });
  }

  /** Creates a review session preloaded with the configured demo PR in the given mode. `linkToken`
   *  is required (and re-validated server-side) for every non-test participant; omit for a test
   *  participant, who has no personal link. */
  studyStartReview(
    participantId: string,
    reviewMode: ReviewMode,
    lang: string,
    linkToken: string | null = null
  ): Observable<StartReviewResponse> {
    return this.http.post<StartReviewResponse>(
      `${environment.apiUrl}/study/start-review`,
      { participantId, reviewMode, lang, linkToken }
    );
  }
}
