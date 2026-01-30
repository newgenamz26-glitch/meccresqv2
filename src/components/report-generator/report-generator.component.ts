import { Component, ChangeDetectionStrategy, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { StateService } from '../../services/state.service';
import { ApiService } from '../../services/api.service';
import { NotificationService } from '../../services/notification.service';
import { Program, CaseReport, Attendance, Checkpoint, Ambulance } from '../../models';
import { LoadingIndicatorComponent } from '../loading-indicator/loading-indicator.component';
import { toObservable } from '@angular/core/rxjs-interop';

interface ReportData {
  program: Program;
  cases: CaseReport[];
  attendance: Attendance[];
  checkpoints: Checkpoint[];
  ambulances: Ambulance[];
  generatedAt: string;
}

interface GuideStep {
  title: string;
  content: string;
  icon: string;
}

@Component({
  selector: 'app-report-generator',
  imports: [CommonModule, LoadingIndicatorComponent],
  templateUrl: './report-generator.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportGeneratorComponent implements OnInit {
  private apiSvc = inject(ApiService);
  private notificationSvc = inject(NotificationService);
  stateSvc = inject(StateService);

  programs = signal<Program[]>([]);
  selectedProgramId = signal<string>('');
  
  isLoadingPrograms = signal(true);
  isLoadingReport = signal(false);
  isGeneratingPdf = signal(false);

  reportData = signal<ReportData | null>(null);
  
  // Guide state
  isGuideVisible = signal(false);
  isGeneratingGuidePdf = signal(false);
  currentGuideStepIndex = signal(0);
  readonly guideSteps: GuideStep[] = [
    { title: 'Langkah 1: Pilih Program', icon: '1️⃣', content: 'Pilih program yang telah selesai daripada senarai untuk memulakan proses penjanaan laporan.' },
    { title: 'Langkah 2: Jana Data', icon: '2️⃣', content: 'Sistem akan mengumpul semua data berkaitan secara automatik, termasuk laporan kes, kehadiran, dan aset operasi.' },
    { title: 'Langkah 3: Jana & Muat Turun PDF', icon: '3️⃣', content: 'Klik butang "Jana Laporan PDF" untuk mencipta dan memuat turun dokumen laporan akhir yang sedia untuk diarkib.' },
  ];
  currentGuideStep = computed(() => this.guideSteps[this.currentGuideStepIndex()]);
  
  constructor() {
    // Effect to auto-trigger report generation when requested from full-simulation
    toObservable(this.stateSvc.reportGenerationRequest).subscribe((programId) => {
        if (programId) {
            this.selectedProgramId.set(programId);
            this.generateReport();
            // Consume the request
            this.stateSvc.reportGenerationRequest.set(null);
        }
    });
  }

  ngOnInit(): void {
    this.fetchPrograms();
  }

  async fetchPrograms(): Promise<void> {
    this.isLoadingPrograms.set(true);
    try {
      const data = await this.apiSvc.getPrograms();
      this.programs.set(data.sort((a, b) => {
          const dateA = a.tarikh ? new Date(a.tarikh).getTime() : 0;
          const dateB = b.tarikh ? new Date(b.tarikh).getTime() : 0;
          return dateB - dateA;
      }));
    } catch (e) {
      this.notificationSvc.show('error', 'Gagal Memuatkan', 'Tidak dapat memuat turun senarai program.');
    } finally {
      this.isLoadingPrograms.set(false);
    }
  }

  onProgramSelect(event: Event): void {
    const programId = (event.target as HTMLSelectElement).value;
    this.selectedProgramId.set(programId);
    if (programId) {
      this.generateReport();
    } else {
      this.reportData.set(null);
    }
  }

  async generateReport(): Promise<void> {
    const programId = this.selectedProgramId();
    if (!programId) return;

    this.isLoadingReport.set(true);
    this.reportData.set(null);

    try {
      const program = this.programs().find(p => p.id === programId);
      if (!program) throw new Error('Program tidak ditemui.');

      const [cases, attendance, details] = await Promise.all([
        this.apiSvc.getCaseReports(programId),
        this.apiSvc.getAttendance(programId),
        this.apiSvc.getProgramDetails(programId),
      ]);

      const checkpoints = details.filter(d => d.jenis === 'Cekpoint');
      const ambulances = details.filter(d => d.jenis === 'Ambulan');
      
      this.reportData.set({
        program,
        cases: cases.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()),
        attendance,
        checkpoints,
        ambulances,
        generatedAt: new Date().toISOString(),
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Ralat tidak diketahui.';
      this.notificationSvc.show('error', 'Gagal Jana Laporan', msg);
    } finally {
      this.isLoadingReport.set(false);
    }
  }

  async downloadPdf(): Promise<void> {
    const reportContent = document.getElementById('report-content');
    const program = this.reportData()?.program;
    if (!reportContent || !program) {
      this.notificationSvc.show('error', 'Gagal Jana PDF', 'Kandungan laporan tidak ditemui.');
      return;
    }
    
    this.isGeneratingPdf.set(true);
    
    try {
        const canvas = await html2canvas(reportContent, { scale: 2, useCORS: true });
        const imgData = canvas.toDataURL('image/png');
        const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

        const pdfWidth = pdf.internal.pageSize.getWidth();
        const imgWidth = pdfWidth; // Use full width
        const imgHeight = (canvas.height * imgWidth) / canvas.width;
        
        const pdfHeight = pdf.internal.pageSize.getHeight();
        let heightLeft = imgHeight;
        let position = 0;

        pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
        heightLeft -= pdfHeight;

        while (heightLeft > 0) {
            position = heightLeft - imgHeight;
            pdf.addPage();
            pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
            heightLeft -= pdfHeight;
        }
        
        const fileName = `Laporan-${program.namaprogram.replace(/\s/g, '_')}-${program.id}.pdf`;
        pdf.save(fileName);
        this.notificationSvc.show('case', 'PDF Dijana', `Fail ${fileName} sedang dimuat turun.`);

    } catch (error) {
        console.error("Error generating PDF:", error);
        this.notificationSvc.show('error', 'Ralat PDF', 'Gagal menjana fail PDF laporan.');
    } finally {
        this.isGeneratingPdf.set(false);
    }
  }
  
  // Guide methods
  toggleGuide(): void { this.isGuideVisible.update(v => !v); }
  nextGuideStep(): void {
    if (this.currentGuideStepIndex() < this.guideSteps.length - 1) {
      this.currentGuideStepIndex.update(i => i + 1);
    } else { this.isGuideVisible.set(false); }
  }
  previousGuideStep(): void { if (this.currentGuideStepIndex() > 0) this.currentGuideStepIndex.update(i => i - 1); }
  
  async downloadGuideAsPdf(): Promise<void> { /* Not implemented for brevity */ }
  
  // Formatting helpers
  getFormattedDate(dateString?: string): string {
    if (!dateString) return 'N/A';
    try {
      return new Date(dateString).toLocaleDateString('ms-MY', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch (e) { return dateString; }
  }

  getFormattedTime(timeString?: string): string {
    if (!timeString) return 'N/A';
    if (timeString.includes('T')) {
        try {
            const date = new Date(timeString);
            return isNaN(date.getTime()) ? timeString : date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
        } catch (e) { return timeString; }
    }
    return timeString;
  }
  
  getFormattedDateTime(dateString: string | null): string {
    if (!dateString) return "N/A";
    try {
      const date = new Date(dateString);
      return isNaN(date.getTime()) ? "N/A" : date.toLocaleString('ms-MY', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true });
    } catch(e) { return "N/A"; }
  }
}
