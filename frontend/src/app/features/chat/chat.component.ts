import {
  Component,
  input,
  signal,
  computed,
  ViewChild,
  ElementRef,
  AfterViewChecked,
  OnInit,
  OnDestroy,
  inject,
  Output,
  EventEmitter
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MarkdownModule } from 'ngx-markdown';
import type { Subscription } from 'rxjs';
import { SessionService } from '../../core/services/session.service';
import { I18nService } from '../../core/services/i18n.service';
import { ChatMessage } from '../../core/models/chat-message.model';
import { QuotedCode } from '../diff-viewer/diff-viewer.component';

const EXTENSION_TO_LANGUAGE: Record<string, string> = {
  cs: 'csharp', ts: 'typescript', html: 'html', scss: 'scss', css: 'css',
  json: 'json', js: 'javascript', sql: 'sql', sol: 'solidity', md: 'markdown'
};

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [FormsModule, MarkdownModule],
  templateUrl: './chat.component.html',
  styleUrl: './chat.component.scss'
})
export class ChatComponent implements OnInit, AfterViewChecked, OnDestroy {
  readonly sessionId = input.required<string>();

  /**
   * Hybrid mode only — the AI's replies can include a `[label](#section-N)` link pointing back
   * into the documentation pane. The backend only ever produces such links for Hybrid sessions,
   * so this is a harmless no-op for AI/Report mode's own chat instance (no such link ever appears
   * there); no mode flag is needed on this component.
   */
  @Output() sectionLinkClicked = new EventEmitter<string>();

  /** Mirrors the backend's MaxChatMessageLength — messages longer than this are rejected with 400. */
  readonly maxMessageLength = 8000;

  /**
   * Intro's guided-tour "ask one question" step only — caps how many messages the participant may
   * send in this chat instance (backend enforces the same cap for session 1 — see ChatStream's own
   * guard). Null (default) means no cap, unchanged behavior for the real AI/Report chat.
   */
  readonly maxMessages = input<number | null>(null);
  readonly userMessageCount = computed(() => this.messages().filter(m => m.role === 'user').length);
  readonly limitReached = computed(() => {
    const max = this.maxMessages();
    return max !== null && this.userMessageCount() >= max;
  });

  private readonly sessionService = inject(SessionService);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly messages = signal<ChatMessage[]>([]);
  readonly inputText = signal('');
  readonly streaming = signal(false);
  readonly suggestions = signal<string[]>([]);
  readonly loadingSuggestions = signal(false);

  // Length guard matters for programmatic inserts (quote-to-chat) — the textarea's
  // maxlength attribute only constrains typing, not values set from code.
  readonly sendDisabled = computed(() =>
    this.streaming() ||
    this.limitReached() ||
    this.inputText().trim().length === 0 ||
    this.inputText().length > this.maxMessageLength
  );

  @ViewChild('messagesArea') private messagesArea?: ElementRef<HTMLDivElement>;
  @ViewChild('messageInput') private messageInput?: ElementRef<HTMLTextAreaElement>;

  private shouldScrollToBottom = false;
  /**
   * Follow the reply while it is being written. Switched off as soon as the participant scrolls up (to read the start of a long reply),
   * and back on only when they come back near the bottom or send a new message; the stream never pulls them down against their will.
   */
  private autoScroll = true;
  private static readonly NEAR_BOTTOM_PX = 80;

  /** The running reply, so "Stop" can cut it off (unsubscribing aborts the request). */
  private streamSub: Subscription | null = null;

  ngOnInit(): void {
    this.suggestions.set(this.t().chips.slice(0, 2));
  }

  ngAfterViewChecked(): void {
    if (this.shouldScrollToBottom && this.autoScroll) {
      const area = this.messagesArea?.nativeElement;
      // Set directly instead of a smooth scroll: a smooth scroll is restarted by every streamed chunk and fights the participant's own scrolling.
      if (area) area.scrollTop = area.scrollHeight;
    }
    this.shouldScrollToBottom = false;
  }

  ngOnDestroy(): void {
    // A chat that is closed (Hybrid mode) must not keep streaming into nothing.
    this.streamSub?.unsubscribe();
    this.streamSub = null;
  }

  /** Called on every scroll of the messages area: following the reply continues only while the participant is at the bottom. */
  onMessagesScroll(): void {
    const area = this.messagesArea?.nativeElement;
    if (!area) return;
    this.autoScroll = area.scrollHeight - area.scrollTop - area.clientHeight < ChatComponent.NEAR_BOTTOM_PX;
  }

  /** The wheel turned upwards: stop following at once, without waiting for the scroll event. */
  onMessagesWheel(event: WheelEvent): void {
    if (event.deltaY < 0) this.autoScroll = false;
  }

  /** Intercepts clicks on a documentation-section link ([label](#section-N)) in a rendered AI
   *  reply — prevents the dead in-page anchor jump and emits the section id instead, so the
   *  parent can expand/scroll to it in the (separately rendered) documentation pane. */
  onMessagesAreaClick(event: MouseEvent): void {
    const anchor = (event.target as HTMLElement).closest('a');
    const href = anchor?.getAttribute('href') ?? '';
    const match = href.match(/^#(section-\d+)$/);
    if (match) {
      event.preventDefault();
      this.sectionLinkClicked.emit(match[1]);
    }
  }

  insertQuote(quoted: QuotedCode): void {
    const lang = EXTENSION_TO_LANGUAGE[quoted.fileName.split('.').pop()?.toLowerCase() ?? ''] ?? '';
    const header = quoted.startLine === quoted.endLine
      ? `${quoted.fileName}:${quoted.startLine}`
      : `${quoted.fileName}:${quoted.startLine}-${quoted.endLine}`;
    const block = `\`${header}\`\n\`\`\`${lang}\n${quoted.code}\n\`\`\`\n`;

    this.inputText.update(current => current ? `${current}\n${block}` : block);
    this.messageInput?.nativeElement.focus();
  }

  sendChip(chip: string): void {
    if (this.streaming() || this.limitReached()) return;
    this.inputText.set(chip);
    this.send();
  }

  send(): void {
    if (this.sendDisabled()) return;
    const text = this.inputText().trim();

    const userMsg: ChatMessage = { role: 'user', content: text, timestamp: new Date() };
    this.messages.update(msgs => [...msgs, userMsg]);
    this.inputText.set('');
    this.autoScroll = true;
    this.shouldScrollToBottom = true;

    const aiMsg: ChatMessage = { role: 'assistant', content: '', timestamp: new Date() };
    this.messages.update(msgs => [...msgs, aiMsg]);

    this.streaming.set(true);

    this.streamSub = this.sessionService.streamChat(this.sessionId(), text).subscribe({
      next: chunk => {
        this.messages.update(msgs => {
          const copy = [...msgs];
          const last = copy[copy.length - 1];
          copy[copy.length - 1] = { ...last, content: last.content + chunk };
          return copy;
        });
        this.shouldScrollToBottom = true;
      },
      error: () => {
        this.streaming.set(false);
        this.streamSub = null;
        this.messages.update(msgs => {
          const copy = [...msgs];
          const last = copy[copy.length - 1];
          copy[copy.length - 1] = {
            ...last,
            content: last.content || this.t().aiError
          };
          return copy;
        });
      },
      complete: () => {
        this.streaming.set(false);
        this.streamSub = null;
        this.shouldScrollToBottom = true;
        this.refreshSuggestions();
      }
    });
  }

  /**
   * "Stop": cuts the running reply off so the participant can write a new message. Unsubscribing aborts the request; the backend keeps
   * what was already written (marked as stopped) or, when nothing arrived yet, drops the question again, so the same happens here.
   */
  stop(): void {
    if (!this.streaming() || !this.streamSub) return;
    this.streamSub.unsubscribe();
    this.streamSub = null;
    this.streaming.set(false);
    this.shouldScrollToBottom = false;

    const msgs = this.messages();
    const last = msgs[msgs.length - 1];
    if (last?.role === 'assistant' && !last.content) {
      // Nothing was written yet: remove the empty bubble and the question, and put the text back for editing.
      const question = msgs[msgs.length - 2];
      this.messages.set(msgs.slice(0, question?.role === 'user' ? -2 : -1));
      if (question?.role === 'user' && !this.inputText()) this.inputText.set(question.content);
    } else if (last?.role === 'assistant') {
      this.messages.update(m => {
        const copy = [...m];
        copy[copy.length - 1] = { ...last, content: `${last.content}\n\n${this.t().chatStopped}` };
        return copy;
      });
    }
    setTimeout(() => this.messageInput?.nativeElement.focus());
  }

  onEnter(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.send();
    }
  }

  private refreshSuggestions(): void {
    if (this.loadingSuggestions()) return;
    this.loadingSuggestions.set(true);
    this.sessionService.getSuggestions(this.sessionId()).subscribe({
      next: items => {
        if (items.length > 0) this.suggestions.set(items.slice(0, 2));
      },
      complete: () => this.loadingSuggestions.set(false),
      error: () => this.loadingSuggestions.set(false)
    });
  }
}
