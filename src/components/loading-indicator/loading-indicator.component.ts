import { Component, ChangeDetectionStrategy, input, signal, computed, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-loading-indicator',
  imports: [CommonModule],
  template: `
    <div 
      class="flex flex-col items-center justify-center gap-2"
      [class.py-8]="size() === 'large'"
      [class.py-4]="size() === 'small'"
    >
      <div 
        [class.w-48]="size() === 'large'"
        [class.w-32]="size() === 'small'"
      > <!-- "short" and centered by parent 'items-center' -->
        <div class="flex justify-between items-center mb-1">
          @if (message()) {
            <p 
              class="font-semibold text-slate-500"
              [class.text-sm]="size() === 'large'"
              [class.text-xs]="size() === 'small'"
            >{{ message() }}</p>
          }
          <span 
            class="font-bold text-sky-600 tabular-nums"
            [class.text-sm]="size() === 'large'"
            [class.text-xs]="size() === 'small'"
          >
              {{ flooredPercentage() }}%
          </span>
        </div>
        <div 
          class="w-full bg-sky-100 rounded-full"
          [class.h-2.5]="size() === 'large'"
          [class.h-2]="size() === 'small'"
        >
            <div 
              class="bg-gradient-to-r from-sky-400 to-blue-500 rounded-full"
              [class.h-2.5]="size() === 'large'"
              [class.h-2]="size() === 'small'"
              [style.width.%]="percentage()"
              style="transition: width 0.1s linear;"
            ></div>
        </div>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoadingIndicatorComponent implements OnInit, OnDestroy {
  message = input<string>('Memproses data...');
  size = input<'large' | 'small'>('large');
  /** Estimated duration in milliseconds for the progress to reach 100%. */
  estimatedDuration = input<number>(4000);
  
  percentage = signal(0);
  flooredPercentage = computed(() => Math.floor(this.percentage() || 0));
  private startTime!: number;
  private animationFrameId?: number;

  ngOnInit(): void {
    this.startTime = Date.now();
    this.tick();
  }

  ngOnDestroy(): void {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
    }
  }

  private tick(): void {
    const elapsedTime = Date.now() - this.startTime;
    const progress = Math.min(100, (elapsedTime / this.estimatedDuration()) * 100);
    this.percentage.set(progress);

    if (progress < 100) {
      this.animationFrameId = requestAnimationFrame(() => this.tick());
    }
  }
}