import { Component, computed, inject, output } from '@angular/core';
import { I18nService } from '../../core/services/i18n.service';

/**
 * How to fit the Emotiv Insight, shown on the participant's screen right before the signal check (at the start of the laboratory day and
 * before the second session). Four drawings with their steps and a "Continue" button the participant presses once the device is on.
 * The drawings are SVG files in two languages (<c>assets/device-fit</c>); everything else is ordinary text, so it follows the theme and language.
 */
@Component({
  selector: 'app-device-fit',
  standalone: true,
  templateUrl: './device-fit.component.html',
  styleUrl: './device-fit.component.scss'
})
export class DeviceFitComponent {
  /** The participant has fitted the device and pressed "Continue". */
  readonly continued = output<void>();

  private readonly i18n = inject(I18nService);
  readonly copy = computed(() => this.i18n.t().deviceFit);

  readonly steps = computed(() => {
    const lang = this.i18n.lang();
    return this.copy().steps.map((s, i) => ({ n: i + 1, title: s.title, body: s.body, img: `assets/device-fit/step${i + 1}-${lang}.svg` }));
  });
}
