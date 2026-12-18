import {
  Component,
  ElementRef,
  HostListener,
  OnInit,
  ViewChild,
  computed,
  inject,
  input,
  output,
  signal
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SessionService } from '../../core/services/session.service';
import { I18nService } from '../../core/services/i18n.service';
import { ReviewDecision, ReviewDecisionType } from '../../core/models/review-decision.model';

@Component({
  selector: 'app-finish-review-modal',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './finish-review-modal.component.html',
  styleUrl: './finish-review-modal.component.scss'
})
export class FinishReviewModalComponent implements OnInit {
  readonly sessionId = input.required<string>();
  /** When false, the modal can only leave via a real decision submit — no X button, Escape, or backdrop click. */
  readonly closable = input<boolean>(true);

  /** Text typed earlier and kept by the host: closing the form by mistake (X, Escape, backdrop) must not lose it. */
  readonly initialComment = input<string>('');

  readonly closed = output<void>();
  readonly decisionSubmitted = output<ReviewDecision>();
  /** Every edit of the comment, so the host can keep the draft while this form is closed. */
  readonly commentChange = output<string>();

  private readonly sessionService = inject(SessionService);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly ReviewDecisionType = ReviewDecisionType;

  /** Mirrors the backend's MaxDecisionCommentLength — longer comments are rejected with 400. */
  readonly maxCommentLength = 2000;

  readonly comment = signal('');
  readonly submitting = signal(false);
  readonly submittingDecision = signal<ReviewDecisionType | null>(null);
  readonly errorMessage = signal<string | null>(null);

  readonly canSubmit = computed(() => this.comment().trim().length > 0 && !this.submitting());

  @ViewChild('textarea') private textareaRef!: ElementRef<HTMLTextAreaElement>;
  @ViewChild('dialog') private dialogRef!: ElementRef<HTMLElement>;

  /** How far the participant has moved the dialog from its centred place (the dialog is moved, never resized). */
  readonly offset = signal({ x: 0, y: 0 });
  private drag: { pointerX: number; pointerY: number; baseX: number; baseY: number; left: number; top: number; width: number } | null = null;
  /** A drag that ends over the dark backdrop must not count as a click on it (that would close the dialog). */
  private justDragged = false;
  /** How much of the dialog has to stay on the screen so it can always be grabbed again. */
  private static readonly KEEP_VISIBLE = 80;

  ngOnInit(): void {
    this.comment.set(this.initialComment());
    setTimeout(() => this.textareaRef?.nativeElement.focus(), 50);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.submitting()) this.close();
  }

  close(): void {
    if (!this.closable()) return;
    this.closed.emit();
  }

  onBackdropClick(): void {
    if (this.justDragged) return;
    this.close();
  }

  /** The title bar is the handle: pressing it (not the close button) starts moving the dialog with the mouse or a finger. */
  dragStart(e: PointerEvent): void {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.modal-close')) return;
    const rect = this.dialogRef.nativeElement.getBoundingClientRect();
    const o = this.offset();
    this.drag = { pointerX: e.clientX, pointerY: e.clientY, baseX: o.x, baseY: o.y, left: rect.left - o.x, top: rect.top - o.y, width: rect.width };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  dragMove(e: PointerEvent): void {
    const d = this.drag;
    if (!d) return;
    this.offset.set(this.clamp(d.baseX + e.clientX - d.pointerX, d.baseY + e.clientY - d.pointerY, d));
  }

  dragEnd(e: PointerEvent): void {
    if (!this.drag) return;
    const moved = Math.abs(e.clientX - this.drag.pointerX) > 3 || Math.abs(e.clientY - this.drag.pointerY) > 3;
    this.drag = null;
    if (moved) {
      this.justDragged = true;
      setTimeout(() => (this.justDragged = false), 0);
    }
    const handle = e.currentTarget as HTMLElement;
    if (handle.hasPointerCapture?.(e.pointerId)) handle.releasePointerCapture(e.pointerId);
  }

  /** After the window changes size the dialog is brought back to where it can still be grabbed. */
  @HostListener('window:resize')
  onResize(): void {
    const el = this.dialogRef?.nativeElement;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const o = this.offset();
    this.offset.set(this.clamp(o.x, o.y, { left: rect.left - o.x, top: rect.top - o.y, width: rect.width }));
  }

  private clamp(x: number, y: number, base: { left: number; top: number; width: number }): { x: number; y: number } {
    const keep = FinishReviewModalComponent.KEEP_VISIBLE;
    const minX = keep - base.width - base.left;
    const maxX = window.innerWidth - keep - base.left;
    const minY = -base.top;
    const maxY = window.innerHeight - 48 - base.top;
    return { x: Math.min(Math.max(x, minX), maxX), y: Math.min(Math.max(y, minY), maxY) };
  }

  submit(decision: ReviewDecisionType): void {
    const trimmed = this.comment().trim();
    if (!trimmed || this.submitting()) return;

    this.submitting.set(true);
    this.submittingDecision.set(decision);
    this.errorMessage.set(null);

    this.sessionService
      .submitDecision(this.sessionId(), { decision, comment: trimmed })
      .subscribe({
        next: result => this.decisionSubmitted.emit(result),
        error: () => {
          this.errorMessage.set(this.t().decisionError);
          this.submitting.set(false);
          this.submittingDecision.set(null);
        }
      });
  }
}
