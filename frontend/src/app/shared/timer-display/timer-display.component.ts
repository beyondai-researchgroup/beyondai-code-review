import { Component, EventEmitter, Input, OnDestroy, OnInit, Output, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/services/i18n.service';

/**
 * Participant timer: a mm:ss countdown starting from `minutes` (set once, never restarted).
 * It turns red for the last minute (as before). Emits `expired` exactly once when it reaches zero; the host decides what that means.
 *
 * `continueAfterZero` (Research.TimerCodeReviewContinues): the participant is not interrupted. At zero the timer stays red, gets a stronger
 * look and keeps counting into the minus ("-0:05", "-1:12" ...). It still emits `expired` once, so the host can log the moment.
 * Without it (the default) the timer stops at zero, exactly as before.
 */
@Component({
  selector: 'app-timer-display',
  standalone: true,
  template: `
    <div class="timer-display" [class.timer-display--warning]="remainingSeconds() <= 60" [class.timer-display--overtime]="continueAfterZero && remainingSeconds() <= 0" role="timer">
      <span class="timer-display__label">{{ t().studyTimerLabel }}</span>
      <span class="timer-display__time">{{ formatted() }}</span>
    </div>
  `,
  styles: [
    `
      .timer-display {
        display: inline-flex;
        align-items: baseline;
        gap: 14px;
        padding: 6px 28px;
        border-radius: var(--radius-input, 10px);
        background: var(--color-surface-alt, #f2f2f2);
        border: 2px solid var(--color-border, #ddd);
        font-variant-numeric: tabular-nums;
        color: var(--color-text, inherit);
      }
      .timer-display__label {
        font-size: 13px;
        font-weight: 600;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        opacity: 0.75;
      }
      .timer-display__time {
        font-size: 32px;
        line-height: 1.1;
        font-weight: 700;
        min-width: 3.4ch;
        text-align: center;
      }
      .timer-display--warning {
        color: var(--color-error, #c0392b);
        border-color: var(--color-error, #c0392b);
        animation: timer-pulse 1.6s ease-in-out infinite;
      }
      .timer-display--overtime {
        background: var(--color-error, #c0392b);
        border-color: var(--color-error, #c0392b);
        color: #fff;
        animation: none;
      }
      @keyframes timer-pulse {
        0%, 100% { box-shadow: 0 0 0 0 rgba(192, 57, 43, 0); }
        50% { box-shadow: 0 0 0 6px rgba(192, 57, 43, 0.18); }
      }
      @media (prefers-reduced-motion: reduce) {
        .timer-display--warning { animation: none; }
      }
    `,
  ],
})
export class TimerDisplayComponent implements OnInit, OnDestroy {
  @Input({ required: true }) minutes!: number;
  /** Keep counting below zero instead of stopping (and without the host having to end anything). */
  @Input() continueAfterZero = false;
  @Output() expired = new EventEmitter<void>();

  readonly t = inject(I18nService).t;
  readonly remainingSeconds = signal(0);
  readonly formatted = computed(() => {
    const s = this.remainingSeconds();
    const abs = Math.abs(s);
    const m = Math.floor(abs / 60);
    const sec = abs % 60;
    return `${s < 0 ? '-' : ''}${m}:${sec.toString().padStart(2, '0')}`;
  });

  private intervalId: ReturnType<typeof setInterval> | null = null;
  private hasExpired = false;

  ngOnInit(): void {
    this.remainingSeconds.set(Math.max(0, Math.round(this.minutes * 60)));
    this.intervalId = setInterval(() => this.tick(), 1000);
  }

  private tick(): void {
    const next = this.remainingSeconds() - 1;
    if (next <= 0 && !this.continueAfterZero) {
      this.remainingSeconds.set(0);
      this.stopInterval();
      if (!this.hasExpired) {
        this.hasExpired = true;
        this.expired.emit();
      }
      return;
    }
    this.remainingSeconds.set(next);
    if (next <= 0 && !this.hasExpired) {
      // Continuing mode: announce the moment the time ran out once, then keep counting into the minus.
      this.hasExpired = true;
      this.expired.emit();
    }
  }

  private stopInterval(): void {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  ngOnDestroy(): void {
    this.stopInterval();
  }
}
