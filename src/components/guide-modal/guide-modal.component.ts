import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { StateService } from '../../services/state.service';
import { NotificationService } from '../../services/notification.service';

@Component({
  selector: 'app-guide-modal',
  imports: [CommonModule],
  templateUrl: './guide-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GuideModalComponent {
  stateSvc = inject(StateService);
  private notificationSvc = inject(NotificationService);

  closeGuide(): void {
    this.stateSvc.isBackendGuideVisible.set(false);
  }

  async shareGuide(): Promise<void> {
    const guideUrl = `${window.location.origin}${window.location.pathname}?guide=backend-setup`;
    const shareText = 'Panduan: Memindahkan Backend MECC AMAL ke Akaun Google Anda Sendiri.';
    
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Panduan Pemasangan Backend MECC AMAL',
          text: shareText,
          url: guideUrl,
        });
      } catch (error) {
        console.log('Share operation was cancelled or failed.', error);
      }
    } else {
      // Fallback for browsers that don't support navigator.share
      try {
        await navigator.clipboard.writeText(guideUrl);
        this.notificationSvc.show('info', 'Pautan Disalin', 'Pautan ke panduan ini telah disalin ke papan klip anda.');
      } catch (err) {
        this.notificationSvc.show('error', 'Kongsi Tidak Disokong', 'Pelayar anda tidak menyokong fungsi kongsi. Sila salin pautan secara manual.');
      }
    }
  }
}
