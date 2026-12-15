import { Component, OnDestroy, computed, inject, output, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { environment } from '../../../environments/environment';
import { SessionService, StudyLoginResponse, StudyQueueInfo } from '../../core/services/session.service';
import { StudyStateService } from '../../core/services/study-state.service';
import { BrandingService } from '../../core/services/branding.service';
import { I18nService } from '../../core/services/i18n.service';
import { ThemeService } from '../../core/services/theme.service';
import { ReviewMode } from '../../core/models/review-mode.model';
import { PrLoadedEvent } from '../pr-loader/pr-loader.component';
import { BaselineComponent } from '../baseline/baseline.component';
import { DeviceFitComponent } from '../device-fit/device-fit.component';
import { SignalCheckComponent } from '../signal-check/signal-check.component';

/**
 * Study-flow login page: the participant enters only their Participant ID. Language is no
 * longer picked here (Phase D) — it's locked once at the separate Consent app and propagated
 * via Participant.Language, applied automatically from the login response. Consent itself is a
 * hard prerequisite too: a participant who hasn't completed it yet is shown a link to the
 * Consent app instead of the mode-choice screen. The next unfinished session (Intro → AI →
 * Report) is looked up in the shared study database; the PR under review is preconfigured on
 * the backend, so no GitHub data is requested here. The original PR-loader page is kept in the
 * codebase but no longer used.
 */
@Component({
  selector: 'app-study-login',
  standalone: true,
  imports: [FormsModule, BaselineComponent, DeviceFitComponent, SignalCheckComponent],
  templateUrl: './study-login.component.html',
  styleUrl: './study-login.component.scss'
})
export class StudyLoginComponent implements OnDestroy {
  readonly prLoaded = output<PrLoadedEvent>();

  private readonly sessionService = inject(SessionService);
  private readonly studyState = inject(StudyStateService);
  readonly branding = inject(BrandingService);
  readonly i18n = inject(I18nService);
  private readonly themeService = inject(ThemeService);
  readonly t = this.i18n.t;

  readonly ReviewMode = ReviewMode;

  readonly participantId = signal('');
  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly allDone = signal(false);
  readonly consentRequired = signal(false);
  readonly baselineRequired = signal(false);
  /** Laboratory design: waiting for the researcher to open the session / the guided baseline has to be recorded first. */
  readonly waitingForResearcher = signal(false);
  readonly unlockAt = signal<string | null>(null);
  readonly baselinePending = signal(false);
  /** Laboratory design: the headset signal check (two head diagrams) comes before the baseline. */
  readonly signalCheckPending = signal(false);
  /** The fitting guide that comes before the signal check has been read (remembered per session, so a reload does not show it again). */
  readonly deviceFitDone = signal(false);
  /** Laboratory design: the baseline is done and the participant waits until the researcher lets them start the review. */
  readonly reviewPending = signal(false);
  private releasePoll: ReturnType<typeof setInterval> | null = null;
  /** While the researcher has not opened the session yet, the personal link is asked again every few seconds. */
  private waitPoll: ReturnType<typeof setInterval> | null = null;
  readonly sessionName = signal<string | null>(null);
  /** "Possible after HH:MM" line of the waiting screen, only while the minimum gap is still ahead. */
  readonly unlockText = computed(() => {
    const at = this.unlockAt();
    if (!at) return null;
    const time = new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return this.t().studyWaitingUnlock.replace('{time}', time);
  });
  /** The participant the baseline is recorded for (the one resolved at login) and the link they logged in with. */
  get baselineParticipantId(): string { return this.resolvedParticipantId ?? ''; }
  get baselineLinkToken(): string | null { return this.linkToken; }
  readonly consentAppUrl = environment.consentAppUrl;

  /** True while a `?link=` token from the URL is being auto-resolved on load — the bare-id form
   *  (test-participants-only) stays hidden the whole time, including on a resolution failure
   *  (an invalid/expired link never falls back to letting someone type an id instead). */
  readonly resolvingLink = signal(false);
  /** The participant came in through a personal link: they have no participant id, so the id form is never shown, only a spinner while the page loads. */
  readonly linkMode = signal(false);
  readonly linkInvalid = signal(false);

  /** Reference-review queue: the next PR and how far the participant has come. While set, the participant starts each PR with a button. */
  readonly queueInfo = signal<StudyQueueInfo | null>(null);
  readonly queueDots = computed(() => Array.from({ length: this.queueInfo()?.total ?? 0 }, (_, i) => i + 1));
  readonly queueProgressText = computed(() => {
    const q = this.queueInfo();
    return q ? this.t().queueProgress.replace('{index}', String(q.index)).replace('{total}', String(q.total)) : '';
  });
  readonly queueRemainingText = computed(() => {
    const q = this.queueInfo();
    return q ? this.t().queueRemaining.replace('{done}', String(q.done)).replace('{total}', String(q.total)) : '';
  });

  /**
   * Intro sessions no longer let the participant pick a mode — the guided tour now shows both
   * modes live regardless, so there's nothing left for them to choose. Every Intro run starts
   * in this fixed mode, always in the same order, for consistency across participants.
   */
  private static readonly INTRO_START_MODE = ReviewMode.Ai;

  private dbSessionId: number | null = null;
  private resolvedParticipantId: string | null = null;
  private linkToken: string | null = null;
  private isTestParticipant = false;
  private labSession = false;

  readonly logoSrc = computed(() =>
    this.themeService.theme() === 'light'
      ? 'assets/beyondai-favicon-light.svg'
      : 'assets/beyondai-favicon.svg'
  );

  constructor() {
    // No Angular Router in this app (see main.ts) — read the personal-link token straight off
    // the URL. Present → this is a real participant, auto-login via the token, bare-id form
    // never shown. Absent → the bare-id form renders as before, for test participants only.
    const params = new URLSearchParams(window.location.search);
    const token = params.get('link');
    if (token) {
      this.linkMode.set(true);
      // Strip the token from the visible URL/history immediately — same reasoning as an OAuth
      // callback: a token that lingers in the address bar is one that can end up bookmarked,
      // shared in a screenshot, or left in browser history.
      window.history.replaceState({}, '', window.location.pathname);
      this.loginViaLink(token);
    }
  }

  onIdInput(): void {
    this.errorMessage.set(null);
    this.allDone.set(false);
    this.consentRequired.set(false);
    this.baselineRequired.set(false);
    this.waitingForResearcher.set(false);
    this.reviewPending.set(false);
  }

  login(): void {
    const id = this.participantId().trim();
    if (!id) {
      this.errorMessage.set(this.t().studyParticipantRequired);
      return;
    }
    if (this.loading()) return;

    this.loading.set(true);
    this.errorMessage.set(null);
    this.allDone.set(false);
    this.consentRequired.set(false);
    this.baselineRequired.set(false);

    this.sessionService.studyLogin(id).subscribe({
      next: res => this.handleLoginResponse(res, id, null),
      error: err => {
        this.loading.set(false);
        this.errorMessage.set(this.extractError(err));
      }
    });
  }

  private loginViaLink(token: string): void {
    this.resolvingLink.set(true);
    this.linkInvalid.set(false);

    this.sessionService.studyLinkLogin(token).subscribe({
      next: res => this.handleLoginResponse(res, res.participantId ?? '', token),
      error: () => {
        this.resolvingLink.set(false);
        this.linkInvalid.set(true);
      }
    });
  }

  private handleLoginResponse(res: StudyLoginResponse, id: string, linkToken: string | null): void {
    // Whether this research shows the BeyondAI logo / name (carried by every login answer).
    if (res.showBranding !== undefined) this.branding.set(res.showBranding !== false);
    if (res.consentRequired) {
      this.loading.set(false);
      this.resolvingLink.set(false);
      this.consentRequired.set(true);
      return;
    }
    if (res.baselineRequired) {
      this.loading.set(false);
      this.resolvingLink.set(false);
      this.baselineRequired.set(true);
      return;
    }
    // Laboratory design: the researcher opens each session; until then the participant only sees a "please wait" message.
    if (res.waitingForResearcher) {
      if (res.language) this.i18n.set(res.language);
      this.loading.set(false);
      this.resolvingLink.set(false);
      this.waitingForResearcher.set(true);
      this.unlockAt.set(res.unlockAt ?? null);
      if (linkToken && !this.waitPoll) {
        this.waitPoll = setInterval(() => {
          this.sessionService.studyLinkLogin(linkToken).subscribe({
            next: r => {
              if (r.waitingForResearcher) {
                this.unlockAt.set(r.unlockAt ?? null);
                return;
              }
              this.stopWaitPoll();
              this.waitingForResearcher.set(false);
              this.handleLoginResponse(r, r.participantId ?? '', linkToken);
            },
            error: () => { /* a hiccup while waiting: the next tick asks again */ }
          });
        }, 3000);
      }
      return;
    }
    if (res.allFinished) {
      this.loading.set(false);
      this.resolvingLink.set(false);
      this.allDone.set(true);
      return;
    }
    // Locked once at the Consent app — applied here instead of letting the participant
    // pick a language on this screen.
    if (res.language) this.i18n.set(res.language);

    this.resolvedParticipantId = id;
    this.linkToken = linkToken;
    this.isTestParticipant = res.isTestParticipant ?? false;
    this.labSession = res.labSession === true;
    this.dbSessionId = res.sessionId ?? null;
    this.sessionName.set(res.sessionName ?? null);

    // Reference-review queue: no baseline, no researcher gate. The participant sees which PR is next and starts it themselves.
    if (res.queue) {
      this.loading.set(false);
      this.resolvingLink.set(false);
      this.queueInfo.set(res.queue);
      return;
    }

    // Laboratory design: the headset signal is checked first (the researcher presses "Continue" on this screen when it is stable).
    if (res.signalCheckPending) {
      this.loading.set(false);
      this.resolvingLink.set(false);
      this.deviceFitDone.set(sessionStorage.getItem(this.deviceFitKey()) === '1');
      this.signalCheckPending.set(true);
      return;
    }
    // Laboratory design: the guided baseline (5 phases, markers into the EEG recording) comes before the review.
    if (res.baselinePending) {
      this.loading.set(false);
      this.resolvingLink.set(false);
      this.baselinePending.set(true);
      return;
    }
    // Laboratory design: baseline done, but the review only starts when the researcher lets the participant begin.
    if (res.reviewPending) {
      this.loading.set(false);
      this.resolvingLink.set(false);
      this.reviewPending.set(true);
      if (!this.releasePoll) this.releasePoll = setInterval(() => this.recheckRelease(), 3000);
      return;
    }
    this.stopReleasePoll();
    this.reviewPending.set(false);
    this.openReview();
  }

  private deviceFitKey(): string {
    return `device-fit:${this.baselineParticipantId}:${this.dbSessionId ?? ''}`;
  }

  /** The participant has fitted the device: the signal check follows. */
  onDeviceFitContinued(): void {
    sessionStorage.setItem(this.deviceFitKey(), '1');
    this.deviceFitDone.set(true);
  }

  /** The signal check is finished: the login state now says whether the baseline comes next. */
  onSignalCompleted(): void {
    this.signalCheckPending.set(false);
    this.recheckRelease();
  }

  /** The baseline is recorded: go on to the review of the session. */
  onBaselineCompleted(): void {
    this.baselinePending.set(false);
    // The review does not start by itself: ask the backend again, it says whether the researcher has let the participant begin.
    this.recheckRelease();
  }

  /** Asks the login state again (the same call the page started with). Used right after the baseline and while waiting for the researcher. */
  private recheckRelease(): void {
    const id = this.resolvedParticipantId;
    if (!id) return;
    const call = this.linkToken ? this.sessionService.studyLinkLogin(this.linkToken) : this.sessionService.studyLogin(id);
    call.subscribe({
      next: res => this.handleLoginResponse(res, id, this.linkToken),
      error: () => { /* a hiccup while waiting: the next tick asks again */ }
    });
  }

  private stopWaitPoll(): void {
    if (this.waitPoll) clearInterval(this.waitPoll);
    this.waitPoll = null;
  }

  private stopReleasePoll(): void {
    if (this.releasePoll) clearInterval(this.releasePoll);
    this.releasePoll = null;
  }

  ngOnDestroy(): void {
    this.stopWaitPoll();
    this.stopReleasePoll();
  }

  /** Starts the queue's next PR in the mode the database fixed for it. */
  startQueueReview(): void {
    const q = this.queueInfo();
    if (!q || this.loading()) return;
    this.startReview(q.mode === 'REPORT' ? ReviewMode.Report : q.mode === 'HYBRID' ? ReviewMode.Hybrid : ReviewMode.Ai);
  }

  private openReview(): void {
    const sessionName = this.sessionName();
    if (sessionName === 'AI') {
      this.startReview(ReviewMode.Ai);
    } else if (sessionName === 'Hybrid') {
      this.startReview(ReviewMode.Hybrid);
    } else if (sessionName === 'Report') {
      this.startReview(ReviewMode.Report);
    } else {
      // Intro session: always starts the same way, no mode choice — the guided tour
      // shows both modes live regardless of which one the session starts in.
      // The laboratory study compares the documentation and the AI mode, so its introduction starts with the documentation.
      this.startReview(this.labSession ? ReviewMode.Report : StudyLoginComponent.INTRO_START_MODE);
    }
  }

  private startReview(mode: ReviewMode): void {
    const id = this.resolvedParticipantId!;
    this.loading.set(true);
    this.errorMessage.set(null);

    this.sessionService.studyStartReview(id, mode, this.i18n.lang(), this.linkToken).subscribe({
      next: res => {
        this.studyState.set({
          participantId: id,
          sessionId: this.dbSessionId!,
          sessionName: this.sessionName() ?? '',
          lang: this.i18n.lang(),
          timerMinutes: res.timerMinutes ?? null,
          timerContinues: res.timerContinues ?? false,
          isTestParticipant: this.isTestParticipant,
          linkToken: this.linkToken,
          labSession: this.labSession,
          queue: this.queueInfo() !== null
        });
        this.loading.set(false);
        this.resolvingLink.set(false);
        this.prLoaded.emit({ sessionId: res.sessionId, summary: res.summary, reviewMode: mode });
      },
      error: err => {
        this.loading.set(false);
        this.resolvingLink.set(false);
        this.errorMessage.set(this.extractError(err));
      }
    });
  }

  private extractError(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 404) return this.t().studyParticipantNotFound;
      if (err.status === 403 && (err.error as { error?: string } | null)?.error === 'PERSONAL_LINK_REQUIRED') {
        return this.t().studyPersonalLinkRequired;
      }
      const body = err.error as { detail?: string } | null;
      if (body?.detail) return body.detail;
    }
    return this.t().genericError;
  }
}
