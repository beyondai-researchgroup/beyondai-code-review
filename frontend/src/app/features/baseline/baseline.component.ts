import { Component, OnDestroy, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18nService } from '../../core/services/i18n.service';
import { BaselinePhaseName, BaselineStatusResponse, SessionService } from '../../core/services/session.service';

/** How long each phase lasts and how often the countdown is redrawn. */
const DEFAULT_PHASE_SECONDS = 60;
const TICK_MS = 250;

type Stage = 'loading' | 'intro' | 'ready' | 'running' | 'finishing' | 'done' | 'error';

/**
 * Guided baseline recorded before each laboratory review session (EEG): five phases in a fixed order (eyes closed, eyes
 * open, a pause of half a minute, silent reading, typing a text; the others last a minute). The backend writes the phase markers into the EEG recording and checks the order and
 * the length of every phase, so this component only guides the participant. A page reload resumes the running phase from the time the
 * backend recorded for its start.
 */
@Component({
  selector: 'app-baseline',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './baseline.component.html',
  styleUrl: './baseline.component.scss'
})
export class BaselineComponent implements OnInit, OnDestroy {
  /** Who the baseline is for, and the personal-link token they logged in with (null for a test participant). */
  readonly participantId = input.required<string>();
  readonly linkToken = input<string | null>(null);
  /** Fired when the whole baseline is recorded and the participant presses "continue". */
  readonly completed = output<void>();

  private readonly sessions = inject(SessionService);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly stage = signal<Stage>('loading');
  readonly order = signal<BaselinePhaseName[]>(['EYES_CLOSED', 'EYES_OPEN', 'REST', 'READING', 'TYPING']);
  /** Index (in `order`) of the phase that is running or comes next. */
  readonly index = signal(0);
  /** Length of a normal phase and of every phase by name; the backend says (60 s, the pause 30 s, shorter only for a demonstration). */
  readonly defaultSeconds = signal(DEFAULT_PHASE_SECONDS);
  readonly durations = signal<Partial<Record<BaselinePhaseName, number>>>({});
  readonly secondsLeft = signal(DEFAULT_PHASE_SECONDS);
  readonly typed = signal('');
  readonly busy = signal(false);
  /** The research uses the EEG device and it is not connected: the baseline cannot start (checked again every few seconds). */
  readonly eegMissing = signal(false);
  private eegPoll: ReturnType<typeof setInterval> | null = null;

  readonly phase = computed(() => this.order()[this.index()]);
  /** Length of the phase that is running or comes next. */
  readonly phaseSeconds = computed(() => this.secondsOf(this.phase()));
  readonly copy = computed(() => this.t().baseline);
  /** 1 for the first laboratory review session, 2 for the second: each setup has its own reading and typing text (same topic). */
  readonly textVariant = signal<1 | 2>(1);
  readonly readingText = computed(() => (this.textVariant() === 2 ? this.copy().readingText2 : this.copy().readingText));
  readonly typingText = computed(() => (this.textVariant() === 2 ? this.copy().typingText2 : this.copy().typingText));
  readonly phaseCopy = computed(() => this.copy().phases[this.phase()]);
  /** Fraction of the phase that has passed (drives the ring). */
  readonly progress = computed(() => 1 - this.secondsLeft() / this.phaseSeconds());
  readonly ringOffset = computed(() => 2 * Math.PI * 54 * (1 - this.progress()));
  readonly dots = computed(() => this.order().map((p, i) => ({ phase: p, state: i < this.index() ? 'done' : i === this.index() ? 'current' : 'todo' })));
  /** The whole baseline as minutes:seconds ("4:30"), for the introduction text. */
  readonly totalText = computed(() => {
    const total = this.order().reduce((sum, p) => sum + this.secondsOf(p), 0);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  });
  readonly introText = computed(() => this.copy().intro.replace('{duration}', this.totalText()));
  readonly phaseLabel = computed(() => this.copy().phaseOf.replace('{n}', String(this.index() + 1)).replace('{total}', String(this.order().length)));
  readonly secondsLabel = computed(() => this.copy().secondsLeft.replace('{s}', String(Math.ceil(this.secondsLeft()))));

  /** The introduction lists every activity with its length ("Oči zatvorene (60 s)"). */
  durationLabel(phase: BaselinePhaseName): string {
    return `${Math.round(this.secondsOf(phase))} s`;
  }

  /** How long the given phase lasts: what the backend sent, else the old rule (the pause is half a minute, never longer than a normal phase). */
  private secondsOf(phase: BaselinePhaseName | undefined): number {
    if (!phase) return this.defaultSeconds();
    return this.durations()[phase] ?? (phase === 'REST' ? Math.min(30, this.defaultSeconds()) : this.defaultSeconds());
  }

  private startedAtMs = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private audio: AudioContext | null = null;

  ngOnInit(): void {
    this.load();
  }

  /** While the device is missing the status is asked again, so the start button unlocks by itself once it connects. */
  private syncEegPoll(): void {
    if (this.eegMissing() && !this.eegPoll) {
      this.eegPoll = setInterval(() => {
        this.sessions.baselineStatus(this.participantId(), this.linkToken()).subscribe({
          next: (s) => {
            this.eegMissing.set(!!s.eeg?.required && !s.eeg.connected);
            this.syncEegPoll();
          },
          error: () => { /* the next tick asks again */ }
        });
      }, 3000);
    } else if (!this.eegMissing() && this.eegPoll) {
      clearInterval(this.eegPoll);
      this.eegPoll = null;
    }
  }

  ngOnDestroy(): void {
    if (this.eegPoll) clearInterval(this.eegPoll);
    this.stopTimer();
    void this.audio?.close();
  }

  /** Reads where the baseline stands and shows the right screen: intro, the next phase, a running phase, or done. */
  load(): void {
    this.stage.set('loading');
    this.sessions.baselineStatus(this.participantId(), this.linkToken()).subscribe({
      next: (s) => this.applyStatus(s),
      error: () => this.stage.set('error')
    });
  }

  private applyStatus(s: BaselineStatusResponse): void {
    this.order.set(s.order);
    this.textVariant.set(s.textVariant === 2 ? 2 : 1);
    if (s.durationSeconds > 0) this.defaultSeconds.set(s.durationSeconds);
    this.durations.set(s.durations ?? {});
    this.eegMissing.set(!!s.eeg?.required && !s.eeg.connected);
    this.syncEegPoll();
    if (s.done) {
      this.stage.set('done');
      return;
    }
    const next = s.order.findIndex((p) => !s.phases.find((x) => x.phase === p)?.endedAt);
    if (next === -1) {
      this.finish();
      return;
    }
    this.index.set(next);
    this.typed.set('');
    const running = s.phases.find((x) => x.phase === s.order[next]);
    if (running && !running.endedAt) {
      // A reload while a phase was running: carry on from the start the backend recorded.
      this.startedAtMs = Date.parse(running.startedAt);
      this.stage.set('running');
      this.runTimer();
      return;
    }
    this.stage.set(next === 0 && s.phases.length === 0 ? 'intro' : 'ready');
  }

  /** "Start the measurement" / "Start" / "Next activity": all start the phase that is up next. */
  begin(): void {
    if (this.busy() || this.eegMissing()) return;
    this.ensureAudio();
    this.busy.set(true);
    this.sessions.baselinePhase(this.participantId(), this.linkToken(), this.phase(), 'start').subscribe({
      next: () => {
        this.busy.set(false);
        this.startedAtMs = Date.now();
        this.secondsLeft.set(this.phaseSeconds());
        this.typed.set('');
        this.stage.set('running');
        this.runTimer();
      },
      error: (err) => {
        this.busy.set(false);
        // The device dropped out between the page loading and the click: stay on the screen that waits for it instead of an error.
        if ((err?.error as { error?: string } | null)?.error === 'EEG_NOT_CONNECTED') {
          this.eegMissing.set(true);
          this.syncEegPoll();
          return;
        }
        this.stage.set('error');
      }
    });
  }

  private runTimer(): void {
    this.stopTimer();
    const tick = () => {
      const left = this.phaseSeconds() - (Date.now() - this.startedAtMs) / 1000;
      this.secondsLeft.set(Math.max(0, left));
      if (left <= 0) {
        this.stopTimer();
        this.endPhase();
      }
    };
    tick();
    this.timer = setInterval(tick, TICK_MS);
  }

  private stopTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** The phase is over: sound the signal, tell the backend (it checks the length), then move on. Retries once if its clock was a hair behind. */
  private endPhase(attempt = 0): void {
    this.stage.set('finishing');
    // ONE signal, always the same: it ends this activity and starts the next one (it has to be clear with closed eyes, so it is not too short).
    this.beep(800, 350);
    const typedChars = this.phase() === 'TYPING' ? this.typed().length : null;
    this.sessions.baselinePhase(this.participantId(), this.linkToken(), this.phase(), 'end', typedChars).subscribe({
      next: () => {
        if (this.index() >= this.order().length - 1) {
          this.finish();
        } else {
          this.index.update((i) => i + 1);
          this.typed.set('');
          // The next activity starts by itself: the signal that just sounded is its start.
          this.begin();
        }
      },
      error: (err) => {
        const code = (err?.error as { error?: string } | null)?.error;
        if (code === 'TOO_EARLY' && attempt < 3) {
          setTimeout(() => this.endPhase(attempt + 1), 1500);
        } else {
          this.stage.set('error');
        }
      }
    });
  }

  private finish(): void {
    this.stage.set('finishing');
    this.sessions.baselineComplete(this.participantId(), this.linkToken()).subscribe({
      next: () => {
        this.stage.set('done');
        // Nothing to click: the participant goes on to the screen that waits for the researcher.
        this.completed.emit();
      },
      error: () => this.stage.set('error')
    });
  }

  proceed(): void {
    this.completed.emit();
  }

  // The signal at the end of a phase must work with closed eyes. The audio context is created inside a click, as browsers require.
  private ensureAudio(): void {
    if (!this.audio) {
      try {
        this.audio = new AudioContext();
      } catch {
        this.audio = null;
      }
    }
    void this.audio?.resume();
  }

  private beep(freq: number, ms: number): void {
    const ctx = this.audio;
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.value = 0.25;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + ms / 1000);
    } catch {
      /* no sound: the countdown on screen still works */
    }
  }
}
