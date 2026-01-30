
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, of, throwError, catchError, map } from 'rxjs';
import { StateService } from './state.service';
import { Attendance, Program, SheetsValidationResponse, CaseReport } from '../models';
import { LocalStorageService } from './local-storage.service';
import { SimulationService } from './simulation.service';

interface BackendConfig {
  actions: string[];
  sheetNames: Record<string, string>;
  spreadsheetId?: string;
}

@Injectable({
  providedIn: 'root',
})
export class ApiService {
  private http: HttpClient = inject(HttpClient);
  private stateSvc = inject(StateService);
  private localStorageSvc = inject(LocalStorageService);
  private simulationSvc = inject(SimulationService);

  primeSuggestionCache(): void {
    console.log('primeSuggestionCache is currently a no-op.');
  }

  async ping(): Promise<boolean> {
    if (this.stateSvc.isSimulationMode()) return true;
    const url = this.stateSvc.gasUrl();
    if (!url) return false;

    return firstValueFrom(
      this.http.get<any>(`${url}?type=ping`).pipe(
        map(() => true),
        catchError(() => of(false))
      )
    );
  }

  getAttendance(programId?: string): Promise<Attendance[]> {
    if (this.stateSvc.isSimulationMode()) return this.simulationSvc.getAttendance();
    const url = this.stateSvc.gasUrl();
    
    const activeProgram = this.stateSvc.activeProgram();
    const idToFetch = programId || activeProgram?.id;

    if (!url || !idToFetch) {
      return Promise.resolve([]);
    }

    const endpoint = `${url}?type=getDashboard&programId=${idToFetch}`;

    return firstValueFrom(
      this.http.get<{success: boolean, data: any}>(endpoint).pipe(
        map(response => {
            if (response && response.success && Array.isArray(response.data)) {
                return response.data as Attendance[];
            }
            const errorMessage = (response && response.data) ? String(response.data) : 'Invalid data format from server.';
            throw new Error(errorMessage);
        }),
        catchError((error: HttpErrorResponse) => {
            const serverMessage = error.error?.data || error.error?.error;
            const errorMessage = serverMessage ? String(serverMessage) : (error.message || 'Gagal berhubung dengan Cloud.');
            return throwError(() => new Error(errorMessage));
        })
      )
    );
  }

  getPrograms(): Promise<Program[]> {
    if (this.stateSvc.isSimulationMode()) return this.simulationSvc.getPrograms();
    const url = this.stateSvc.gasUrl();
    if (!url) return Promise.resolve([]);
    return firstValueFrom(
      this.http.get<any>(`${url}?type=getPrograms`).pipe(
        map(response => {
            if (response && response.success && Array.isArray(response.data)) {
                return response.data as Program[];
            }
            if (response && !response.success && typeof response.data === 'string' && response.data.includes('SERVER NOT CONFIGURED')) {
                throw new Error('SERVER_NOT_CONFIGURED');
            }
            const errorMessage = (response && response.data) ? String(response.data) : 'Invalid data format from server.';
            throw new Error(errorMessage);
        }),
        catchError((error: HttpErrorResponse) => {
            if (error.message.includes('SERVER_NOT_CONFIGURED')) {
                return throwError(() => new Error('SERVER_NOT_CONFIGURED'));
            }
            const serverMessage = error.error?.data || error.error?.error;
            const errorMessage = serverMessage ? String(serverMessage) : (error.message || 'Gagal berhubung dengan Cloud.');
            return throwError(() => new Error(errorMessage));
        })
      )
    );
  }
  
  getLatestProgram(): Promise<Program | null> {
    if (this.stateSvc.isSimulationMode()) return Promise.resolve(null);
    const url = this.stateSvc.gasUrl();
    if (!url) return Promise.resolve(null);

    return firstValueFrom(
      this.http.get<any>(`${url}?type=getLatestProgram`).pipe(
        map(response => {
          if (response && response.success && response.data) {
            return response.data as Program;
          }
          if (response && !response.success) {
            console.info('getLatestProgram:', response.data);
            return null;
          }
          throw new Error('Format respons tidak sah dari server.');
        }),
        catchError((error: HttpErrorResponse) => {
          const serverMessage = error.error?.data || error.error?.error;
          const errorMessage = serverMessage ? String(serverMessage) : (error.message || 'Gagal berhubung dengan Cloud.');
          return throwError(() => new Error(errorMessage));
        })
      )
    );
  }

  getNewProgramId(): Promise<string> {
    if (this.stateSvc.isSimulationMode()) return Promise.resolve(`SIM-${Date.now()}`);
    const url = this.stateSvc.gasUrl();
    if (!url) return Promise.reject(new Error('URL Cloud tidak ditetapkan.'));

    return firstValueFrom(
      this.http.get<any>(`${url}?type=getNewProgramId`).pipe(
        map(response => {
          if (response && response.success && typeof response.data === 'string') {
            return response.data;
          }
          const errorMessage = (response && response.data) ? String(response.data) : 'Format respons tidak sah dari server untuk ID baru.';
          throw new Error(errorMessage);
        }),
        catchError((error: HttpErrorResponse) => {
          const serverMessage = error.error?.data || error.error?.error;
          const errorMessage = serverMessage ? String(serverMessage) : (error.message || 'Gagal mendapatkan ID program baru dari Cloud.');
          return throwError(() => new Error(errorMessage));
        })
      )
    );
  }

  async saveProgram(payload: any): Promise<{success: boolean, newProgram?: Program, message?: string}> {
      if (this.stateSvc.isSimulationMode()) {
        return this.simulationSvc.createProgram(payload);
      }
      const url = this.stateSvc.gasUrl();
      if (!url) return { success: false, message: 'URL Cloud tidak ditetapkan.' };
      
      const body = JSON.stringify({ action: 'saveProgram', payload });
      const options = { headers: { 'Content-Type': 'text/plain;charset=utf-8' } };

      return firstValueFrom(
        this.http.post<{ success: boolean, data: any }>(url, body, options).pipe(
          map(result => {
            if (result.success && result.data && result.data.newProgram) {
                return { success: true, newProgram: result.data.newProgram };
            }
            const rawError = result.data || 'Operasi simpan gagal tanpa mesej ralat spesifik.';
            const errorMessage = typeof rawError === 'object' && rawError !== null ? JSON.stringify(rawError) : String(rawError);
            return { success: false, message: errorMessage };
          }),
          catchError((error: HttpErrorResponse) => {
            const serverMessage = error.error?.data || error.error?.error;
            const errorMessage = serverMessage ? String(serverMessage) : (error.message || 'Ralat tidak diketahui semasa menyimpan.');
            return of({ success: false, message: errorMessage });
          })
        )
      );
  }

  async updateProgram(programId: string, updates: Partial<Program>): Promise<{success: boolean, message?: string}> {
    if (this.stateSvc.isSimulationMode()) return { success: true, message: 'Fungsi dilumpuhkan dalam Mode Simulasi.' };
    const url = this.stateSvc.gasUrl();
    if (!url) return { success: false, message: 'URL Cloud tidak ditetapkan.' };
    
    const payload = { id: programId, ...updates };
    const body = JSON.stringify({ action: 'updateProgram', payload });
    const options = { headers: { 'Content-Type': 'text/plain;charset=utf-8' } };

    return firstValueFrom(
      this.http.post<{ success: boolean, data: any }>(url, body, options).pipe(
        map(result => {
          if (result.success) {
            return { success: true, message: result.data.message };
          }
          const rawError = result.data || 'Operasi kemas kini gagal.';
          const errorMessage = typeof rawError === 'object' && rawError !== null ? JSON.stringify(rawError) : String(rawError);
          return { success: false, message: errorMessage };
        }),
        catchError((error: HttpErrorResponse) => {
          const serverMessage = error.error?.data || error.error?.error;
          const errorMessage = serverMessage ? String(serverMessage) : (error.message || 'Ralat tidak diketahui semasa mengemas kini.');
          return of({ success: false, message: errorMessage });
        })
      )
    );
  }

  async setProgramStatus(programId: string, status: string): Promise<{success: boolean, message?: string}> {
    if (this.stateSvc.isSimulationMode()) {
        return this.simulationSvc.setProgramStatus(programId, status);
    }
    const url = this.stateSvc.gasUrl();
    if (!url) return { success: false, message: 'URL Cloud tidak ditetapkan.' };
    
    const payload = { programId, status };
    const body = JSON.stringify({ action: 'setProgramStatus', payload });
    const options = { headers: { 'Content-Type': 'text/plain;charset=utf-8' } };

    return firstValueFrom(
      this.http.post<{ success: boolean, data: any }>(url, body, options).pipe(
        map(result => {
          if (result.success) {
            return { success: true, message: result.data.message };
          }
          const errorMessage = result.data || 'Operasi kemas kini status gagal.';
          return { success: false, message: String(errorMessage) };
        }),
        catchError((error: HttpErrorResponse) => {
          const serverMessage = error.error?.data || error.error?.error;
          const errorMessage = serverMessage ? String(serverMessage) : (error.message || 'Ralat tidak diketahui semasa mengemas kini status.');
          return of({ success: false, message: errorMessage });
        })
      )
    );
  }

  validateSheets(): Promise<SheetsValidationResponse> {
    if (this.stateSvc.isSimulationMode()) {
      const mockResult: SheetsValidationResponse = {
        programs: { isValid: true, message: 'Simulasi Aktif' },
        attendance: { isValid: true, message: 'Simulasi Aktif' },
        caseReports: { isValid: true, message: 'Simulasi Aktif' },
        programDetails: { isValid: true, message: 'Simulasi Aktif' },
      };
      return Promise.resolve(mockResult);
    }
    const url = this.stateSvc.gasUrl();
    if (!url) return Promise.reject(new Error('URL Cloud tidak ditetapkan.'));

    return firstValueFrom(
      this.http.get<{success: boolean, data: SheetsValidationResponse}>(`${url}?type=validateSheets`).pipe(
        map(response => {
          if (response && response.success && response.data) {
            return response.data;
          }
  
          const errorMessage = (response && response.data) ? String(response.data) : 'Format respons tidak sah dari server untuk validasi.';
          throw new Error(errorMessage);
        }),
        catchError((error: HttpErrorResponse) => {
          const serverMessage = error.error?.data || error.error?.error;
          const errorMessage = serverMessage ? String(serverMessage) : (error.message || 'Gagal menyemak struktur sheet.');
          return throwError(() => new Error(errorMessage));
        })
      )
    );
  }

  getConfig(): Promise<BackendConfig> {
    if (this.stateSvc.isSimulationMode()) return Promise.resolve({ actions: [], sheetNames: {} });
    const url = this.stateSvc.gasUrl();
    if (!url) return Promise.reject(new Error('URL Cloud tidak ditetapkan.'));

    return firstValueFrom(
      this.http.get<any>(`${url}?type=getConfig`).pipe(
        map(response => {
          if (response && response.success && response.data && Array.isArray(response.data.actions)) {
            return response.data as BackendConfig;
          }
          if (response && !response.success && typeof response.data === 'string') {
            if (response.data.includes('SERVER NOT CONFIGURED')) {
              throw new Error('SERVER_NOT_CONFIGURED');
            }
            if (response.data.includes('Action GET tidak dikenali')) {
              throw new Error('Fungsi `getConfig` tidak ditemui. Sila deploy versi skrip Google Apps terkini.');
            }
          }
          const errorMessage = (response && response.data) ? String(response.data) : 'Konfigurasi backend tidak sah atau versi lama.';
          throw new Error(errorMessage);
        }),
        catchError((error: HttpErrorResponse) => {
          if (error.message.includes('SERVER_NOT_CONFIGURED')) {
            return throwError(() => new Error('SERVER_NOT_CONFIGURED'));
          }
          const serverMessage = error.error?.data || error.error?.error;
          const errorMessage = serverMessage ? String(serverMessage) : (error.message || 'Gagal mendapatkan konfigurasi backend.');
          return throwError(() => new Error(errorMessage));
        })
      )
    );
  }

  getCaseReports(programId: string): Promise<CaseReport[]> {
    if (this.stateSvc.isSimulationMode()) return this.simulationSvc.getCaseReports();
    const url = this.stateSvc.gasUrl();
    if (!url) return Promise.resolve([]);
    return firstValueFrom(
      this.http.get<{success: boolean, data: any}>(`${url}?type=getCaseReports&programId=${programId}`).pipe(
        map(response => {
            if (response && response.success && Array.isArray(response.data)) {
                return response.data as CaseReport[];
            }
            const errorMessage = (response && response.data) ? String(response.data) : 'Format data laporan kes tidak sah.';
            throw new Error(errorMessage);
        }),
        catchError((error: HttpErrorResponse) => {
            const serverMessage = error.error?.data || error.error?.error;
            const errorMessage = serverMessage ? String(serverMessage) : (error.message || 'Gagal memuat turun laporan kes.');
            return throwError(() => new Error(errorMessage));
        })
      )
    );
  }
  
  async updateCaseStatus(caseId: string, status: 'Selesai'): Promise<{success: boolean, message?: string}> {
      if (this.stateSvc.isSimulationMode()) return { success: true, message: 'Fungsi dilumpuhkan dalam Mode Simulasi.' };
      const url = this.stateSvc.gasUrl();
      if (!url) return { success: false, message: 'URL Cloud tidak ditetapkan.' };
      
      const payload = { id: caseId, status };
      const body = JSON.stringify({ action: 'updateCaseStatus', payload });
      const options = { headers: { 'Content-Type': 'text/plain;charset=utf-8' } };
  
      return firstValueFrom(
        this.http.post<{ success: boolean, data: any }>(url, body, options).pipe(
          map(result => {
            if (result.success) {
              return { success: true, message: result.data.message };
            }
            const errorMessage = result.data || 'Operasi kemas kini kes gagal.';
            return { success: false, message: String(errorMessage) };
          }),
          catchError((error: HttpErrorResponse) => {
            const serverMessage = error.error?.data || error.error?.error;
            const errorMessage = serverMessage ? String(serverMessage) : (error.message || 'Ralat tidak diketahui semasa mengemas kini kes.');
            return of({ success: false, message: errorMessage });
          })
        )
      );
    }

  getProgramDetails(programId: string): Promise<any[]> {
    if (this.stateSvc.isSimulationMode()) return this.simulationSvc.getProgramDetails(programId);
    const url = this.stateSvc.gasUrl();
    if (!url) return Promise.resolve([]);
    return firstValueFrom(
      this.http.get<{success: boolean, data: any}>(`${url}?type=getProgramDetails&programId=${programId}`).pipe(
        map(response => {
            if (response && response.success && Array.isArray(response.data)) {
                return response.data;
            }
            const errorMessage = (response && response.data) ? String(response.data) : 'Format data tidak sah.';
            throw new Error(errorMessage);
        }),
        catchError((error: HttpErrorResponse) => {
            const serverMessage = error.error?.data || error.error?.error;
            const errorMessage = serverMessage ? String(serverMessage) : (error.message || 'Gagal memuat turun data.');
            return throwError(() => new Error(errorMessage));
        })
      )
    );
  }

  async saveProgramDetail(payload: any): Promise<{success: boolean, message?: string, data?: any}> {
    if (this.stateSvc.isSimulationMode()) {
        return this.simulationSvc.saveProgramDetail(payload);
    }
    const url = this.stateSvc.gasUrl();
    if (!url) return { success: false, message: 'URL Cloud tidak ditetapkan.' };

    const body = JSON.stringify({ action: 'saveProgramDetail', payload });
    const options = { headers: { 'Content-Type': 'text/plain;charset=utf-8' } };

    return firstValueFrom(
      this.http.post<{ success: boolean, data: any }>(url, body, options).pipe(
        map(result => {
          if (result.success) {
            return { success: true, data: result.data };
          }
          const errorMessage = result.data || `Operasi simpan gagal.`;
          return { success: false, message: String(errorMessage) };
        }),
        catchError((error: HttpErrorResponse) => {
          const serverMessage = error.error?.data || error.error?.error;
          const errorMessage = serverMessage ? String(serverMessage) : `Ralat tidak diketahui.`;
          return of({ success: false, message: errorMessage });
        })
      )
    );
  }

  async updateProgramDetail(payload: any): Promise<{success: boolean, message?: string, data?: any}> {
    if (this.stateSvc.isSimulationMode()) {
        return this.simulationSvc.updateProgramDetail(payload);
    }
    const url = this.stateSvc.gasUrl();
    if (!url) return { success: false, message: 'URL Cloud tidak ditetapkan.' };

    const body = JSON.stringify({ action: 'kemaskiniProgramDetail', payload });
    const options = { headers: { 'Content-Type': 'text/plain;charset=utf-8' } };

    return firstValueFrom(
      this.http.post<{ success: boolean, data: any }>(url, body, options).pipe(
        map(result => {
          if (result.success) {
            return { success: true, data: result.data };
          }
          const errorMessage = result.data || `Operasi kemas kini gagal.`;
          return { success: false, message: String(errorMessage) };
        }),
        catchError((error: HttpErrorResponse) => {
          const serverMessage = error.error?.data || error.error?.error;
          const errorMessage = serverMessage ? String(serverMessage) : `Ralat tidak diketahui.`;
          return of({ success: false, message: errorMessage });
        })
      )
    );
  }

  async saveFeatureListToDocs(title: string, content: string): Promise<{success: boolean, message?: string, url?: string}> {
    if (this.stateSvc.isSimulationMode()) {
      return { success: false, message: 'Fungsi ini tidak tersedia dalam Mod Simulasi.' };
    }
    const url = this.stateSvc.gasUrl();
    if (!url) return { success: false, message: 'URL Cloud tidak ditetapkan.' };

    const body = JSON.stringify({ action: 'saveFeatureListToDocs', payload: { title, content } });
    const options = { headers: { 'Content-Type': 'text/plain;charset=utf-8' } };

    return firstValueFrom(
      this.http.post<{ success: boolean, data: any }>(url, body, options).pipe(
        map(result => {
          if (result.success) {
            return { success: true, url: result.data.url };
          }
          const errorMessage = result.data || `Operasi saveFeatureListToDocs gagal.`;
          return { success: false, message: String(errorMessage) };
        }),
        catchError((error: HttpErrorResponse) => {
          const serverMessage = error.error?.data || error.error?.error;
          const errorMessage = serverMessage ? String(serverMessage) : `Ralat tidak diketahui semasa saveFeatureListToDocs.`;
          return of({ success: false, message: errorMessage });
        })
      )
    );
  }

  async addSampleDataToCloud(): Promise<{success: boolean, message?: string}> {
    if (this.stateSvc.isSimulationMode()) {
      return { success: false, message: 'Fungsi ini tidak tersedia dalam Mod Simulasi.' };
    }
    const url = this.stateSvc.gasUrl();
    if (!url) return { success: false, message: 'URL Cloud tidak ditetapkan.' };

    const body = JSON.stringify({ action: 'addSampleData', payload: {} });
    const options = { headers: { 'Content-Type': 'text/plain;charset=utf-8' } };

    return firstValueFrom(
      this.http.post<{ success: boolean, data: any }>(url, body, options).pipe(
        map(result => {
          if (result.success) {
            return { success: true, message: result.data.message };
          }
          const errorMessage = result.data || `Operasi gagal.`;
          return { success: false, message: String(errorMessage) };
        }),
        catchError((error: HttpErrorResponse) => {
          const serverMessage = error.error?.data || error.error?.error;
          const errorMessage = serverMessage ? String(serverMessage) : `Ralat tidak diketahui.`;
          return of({ success: false, message: errorMessage });
        })
      )
    );
  }

  async sendFeedback(payload: { feedbackType: string, rating: number, message: string, contactInfo?: string }): Promise<{success: boolean, message?: string}> {
    if (this.stateSvc.isSimulationMode()) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        return { success: true, message: 'Maklum balas simulasi diterima.' };
    }

    const url = this.stateSvc.gasUrl();
    if (!url) return { success: false, message: 'URL Cloud tidak ditetapkan.' };

    const body = JSON.stringify({ action: 'sendFeedback', payload });
    const options = { headers: { 'Content-Type': 'text/plain;charset=utf-8' } };

    return firstValueFrom(
      this.http.post<{ success: boolean, data: any }>(url, body, options).pipe(
        map(result => {
          if (result.success) {
            return { success: true, message: result.data.message };
          }
          const errorMessage = result.data || `Operasi gagal.`;
          return { success: false, message: String(errorMessage) };
        }),
        catchError((error: HttpErrorResponse) => {
          const serverMessage = error.error?.data || error.error?.error;
          const errorMessage = serverMessage ? String(serverMessage) : `Ralat tidak diketahui.`;
          return of({ success: false, message: errorMessage });
        })
      )
    );
  }

  async loginResponder(name: string, role: string): Promise<{success: boolean, message?: string}> {
    if (this.stateSvc.isSimulationMode()) {
        return this.simulationSvc.loginResponder(name, role);
    }
    return Promise.resolve({ success: false, message: 'Fungsi ini hanya untuk mod simulasi.' });
  }
}
