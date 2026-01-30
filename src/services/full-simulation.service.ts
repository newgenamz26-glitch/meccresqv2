import { Injectable, inject } from '@angular/core';
import { StateService, ConfirmationPopupData } from './state.service';
import { ApiService } from './api.service';
import { NotificationService } from './notification.service';
import { AudioService } from './audio.service';
import { SimulationService } from './simulation.service';
import { Program } from '../models';

@Injectable({
  providedIn: 'root',
})
export class FullSimulationService {
  private stateSvc = inject(StateService);
  private apiSvc = inject(ApiService);
  private notificationSvc = inject(NotificationService);
  private audioSvc = inject(AudioService);
  private simulationSvc = inject(SimulationService);

  private waitForConfirmation(title: string, message: string): Promise<void> {
    return new Promise(resolve => {
        this.stateSvc.confirmationPopup.set({
            title,
            message,
            onConfirm: () => {
                this.stateSvc.confirmationPopup.set(null);
                this.audioSvc.playSound('action');
                resolve();
            }
        });
    });
  }

  private async wait(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async start(): Promise<void> {
    if (this.stateSvc.isFullSimulationRunning()) return;

    this.stateSvc.isFullSimulationRunning.set(true);
    this.stateSvc.isSimulationMode.set(true);
    let newProgram: Program | null = null;

    try {
      // 1. Announce start and log in
      this.notificationSvc.show('info', 'Simulasi Penuh Dimulakan', 'Sistem akan memandu anda melalui aliran kerja aplikasi.', 4000);
      this.audioSvc.playSound('info');
      this.stateSvc.isLoggedIn.set(true);
      this.notificationSvc.show('login', 'Log Masuk Automatik', 'Pengguna MECC telah berjaya log masuk.');
      
      // 2. Create a new program
      await this.waitForConfirmation('Langkah 1: Cipta Program', 'Seterusnya, sistem akan mencipta satu program simulasi baru secara automatik.');
      const today = new Date();
      const newProgramPayload = {
          name: `Simulasi Auto: ${today.toLocaleTimeString('ms-MY')}`,
          date: today.toISOString().split('T')[0],
          time: today.toTimeString().split(' ')[0].substring(0, 5),
          location: 'Ibu Pejabat AMAL'
      };
      const result = await this.apiSvc.saveProgram(newProgramPayload);
      if (!result.success || !result.newProgram) throw new Error('Gagal mencipta program simulasi.');
      newProgram = result.newProgram;
      this.notificationSvc.show('info', 'Program Baru Dicipta', `Program "${newProgram.namaprogram}" telah direkodkan.`);
      
      // 3. Navigate to Program Tab and Activate
      await this.waitForConfirmation('Langkah 2: Aktifkan Program', 'Sistem akan membuka tab "Program" dan mengaktifkan program yang baru dicipta.');
      this.stateSvc.navigationRequest.set('program');
      await this.wait(1500); // Wait for tab switch
      const activationResult = await this.apiSvc.setProgramStatus(newProgram.id, 'Aktif');
      if (!activationResult.success) throw new Error('Gagal mengaktifkan program simulasi.');
      // FIX: Argument of type '"success"' is not assignable to parameter of type 'NotificationType'.
      this.notificationSvc.show('case', 'Program Diaktifkan', `Program "${newProgram.namaprogram}" kini aktif.`);
      this.stateSvc.activeProgram.set({ ...newProgram, status: 'Aktif' });
      
      // 4. Navigate to Dashboard and run live simulation
      await this.waitForConfirmation('Langkah 3: Pemantauan Dashboard', 'Sekarang, sistem akan membuka Dashboard untuk memulakan pemantauan masa nyata. Data kehadiran dan kes akan dijana secara automatik.');
      this.stateSvc.navigationRequest.set('dashboard');
      await this.wait(1500); // Wait for tab switch
      this.notificationSvc.show('info', 'Simulasi Tugasan Bermula', 'Data sedang dijana...', 5000);
      await this.simulationSvc.startSimulation(newProgram.id);
      
      // 5. End live simulation and mark program as Selesai
      await this.waitForConfirmation('Langkah 4: Tamatkan Program', 'Simulasi data langsung telah selesai. Seterusnya, sistem akan menandakan program ini sebagai "Selesai".');
      const completionResult = await this.apiSvc.setProgramStatus(newProgram.id, 'Selesai');
      if (!completionResult.success) throw new Error('Gagal menandakan program sebagai selesai.');
      this.notificationSvc.show('info', 'Program Selesai', `Program "${newProgram.namaprogram}" telah ditamatkan.`);
      this.stateSvc.activeProgram.set(null); // Clear active program
      this.simulationSvc.stopSimulation(); // Ensure all timers are cleared

      // 6. Navigate to Report tab and generate report
      await this.waitForConfirmation('Langkah 5: Jana Laporan', 'Akhir sekali, sistem akan membuka tab "Laporan" dan menjana laporan akhir untuk program ini.');
      this.stateSvc.navigationRequest.set('report');
      await this.wait(1500); // Wait for tab switch
      this.stateSvc.reportGenerationRequest.set(newProgram.id);
      // FIX: Argument of type '"success"' is not assignable to parameter of type 'NotificationType'.
      this.notificationSvc.show('case', 'Simulasi Penuh Selesai!', 'Terima kasih kerana mengikuti demonstrasi ini.', 10000);

    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Ralat tidak dijangka berlaku.';
      this.notificationSvc.show('error', 'Simulasi Penuh Gagal', msg);
      this.audioSvc.playSound('error');
    } finally {
      this.stateSvc.isFullSimulationRunning.set(false);
      this.stateSvc.confirmationPopup.set(null); // Ensure popup is closed on error/finish
    }
  }
}