import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { StateService } from '../../services/state.service';

@Component({
  selector: 'app-confirmation-popup',
  imports: [CommonModule],
  templateUrl: './confirmation-popup.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmationPopupComponent {
  stateSvc = inject(StateService);

  onConfirm(): void {
    const popup = this.stateSvc.confirmationPopup();
    if (popup) {
      popup.onConfirm();
    }
  }
}
