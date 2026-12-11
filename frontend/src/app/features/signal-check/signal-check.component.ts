import { Component, OnDestroy, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { I18nService } from '../../core/services/i18n.service';
import { SessionService, SignalQualityDto, SignalStatusResponse } from '../../core/services/session.service';

type Level = 'good' | 'fair' | 'poor' | 'unknown';
const CHANNELS = ['AF3', 'AF4', 'T7', 'T8', 'Pz'] as const;
type Channel = (typeof CHANNELS)[number];

/** A reading older than this is not current any more: the diagram shows "unknown" and the page says there is no signal. */
const STALE_MS = 5000;
const POLL_MS = 1000;

/** Where the five Insight electrodes sit on the head (seen from above, nose up) in the 220 x 250 drawing. */
const POSITIONS: Record<Channel, { x: number; y: number }> = {
  AF3: { x: 80, y: 66 },
  AF4: { x: 140, y: 66 },
  T7: { x: 34, y: 132 },
  T8: { x: 186, y: 132 },
  Pz: { x: 110, y: 204 },
};

/** Colour from the 0..4 value alone, only for a server that sent no settled level. */
function levelOfValue(q: number | null | undefined): Level {
  if (q == null) return 'unknown';
  if (q >= 3.5) return 'good';
  if (q >= 2) return 'fair';
  return 'poor';
}

/**
 * Headset signal check shown on the participant's screen before the instrument setup: two live head diagrams (contact quality and EEG
 * quality per electrode) and a "Continue" button that the researcher presses once the signal is stable. Nothing else about the
 * recording is shown. The state of each electrode is a colour and a word, never colour alone.
 */
@Component({
  selector: 'app-signal-check',
  standalone: true,
  templateUrl: './signal-check.component.html',
  styleUrl: './signal-check.component.scss'
})
export class SignalCheckComponent implements OnInit, OnDestroy {
  readonly participantId = input.required<string>();
  readonly linkToken = input<string | null>(null);
  /** Fired after the backend has stored that the check is finished. */
  readonly completed = output<void>();

  private readonly sessions = inject(SessionService);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;
  readonly copy = computed(() => this.t().signalCheck);

  readonly status = signal<SignalStatusResponse | null>(null);
  readonly failed = signal(false);
  readonly busy = signal(false);
  private timer: ReturnType<typeof setInterval> | null = null;
  private polling = false;

  readonly connected = computed(() => this.status()?.connected !== false);
  readonly contactFresh = computed(() => this.isFresh(this.status()?.contact));
  readonly eegFresh = computed(() => this.isFresh(this.status()?.eegQuality));
  /** Nothing current from either stream while the device is linked: the headset is off or not on the head. */
  readonly noSignal = computed(() => this.status() != null && this.connected() && !this.contactFresh() && !this.eegFresh());

  readonly contact = computed(() => this.diagram(this.status()?.contact, this.contactFresh()));
  readonly eeg = computed(() => this.diagram(this.status()?.eegQuality, this.eegFresh()));

  readonly cards = computed(() => [
    { id: 'contact', title: this.copy().contactTitle, hint: this.copy().contactHint, d: this.contact() },
    { id: 'eeg', title: this.copy().eegTitle, hint: this.copy().eegHint, d: this.eeg() }
  ]);

  ngOnInit(): void {
    this.poll();
    this.timer = setInterval(() => this.poll(), POLL_MS);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  levelWord(level: Level): string {
    return this.copy()[level];
  }

  proceed(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.sessions.signalComplete(this.participantId(), this.linkToken()).subscribe({
      next: () => {
        this.busy.set(false);
        this.completed.emit();
      },
      error: () => {
        this.busy.set(false);
        this.failed.set(true);
      }
    });
  }

  private poll(): void {
    if (this.polling) return;
    this.polling = true;
    this.sessions.signalStatus(this.participantId(), this.linkToken()).subscribe({
      next: res => {
        this.polling = false;
        this.failed.set(false);
        this.status.set(res);
        // Another tab or the researcher already finished the check: go on straight away.
        if (res.done) this.completed.emit();
      },
      error: () => {
        this.polling = false;
        this.failed.set(true);
      }
    });
  }

  private isFresh(q: SignalQualityDto | null | undefined): boolean {
    return !!q && q.ageMs != null && q.ageMs <= STALE_MS;
  }

  private diagram(q: SignalQualityDto | null | undefined, fresh: boolean) {
    const electrodes = CHANNELS.map(name => {
      const level: Level = !q || !fresh
        ? 'unknown'
        : ((q.levels?.[name] as Level | null | undefined) ?? levelOfValue(q.channels?.[name]));
      return { name, ...POSITIONS[name], level };
    });
    const overall = q && fresh && q.overall != null ? Math.round(q.overall) : null;
    return { electrodes, overall };
  }
}
