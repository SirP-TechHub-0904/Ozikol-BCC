import { Injectable } from '@angular/core';
import { Observable, BehaviorSubject } from 'rxjs';
import { tap, map } from 'rxjs/operators';
import { ApiService } from './api.service';

export interface ClientSite {
  id: string;
  siteCode: string;
  siteName: string;
  address: string;
  city: string;
  postalCode: string;
  latitude?: number;
  longitude?: number;
  geofenceRadiusMeters: number;
  emergencyContactName?: string;
  emergencyContactEmail?: string;
  emergencyContactPhone?: string;
  siteAssignmentInstructions?: string;
  requiredSiaLicenceType?: string;
  activeShiftsCount: number;
  totalShiftsCount?: number;
  isActive?: boolean;
  clientOrganizationId?: string;
  clientOrganizationName?: string;
}

export interface ShiftAssignmentDto {
  id?: string;
  shiftId?: string;
  userId: string;
  staffProfileId?: string;
  staffFullName: string;
  dutyPosition?: string;
  dutyRole?: string;
  isLeadOfficer?: boolean;
  status?: string;
  isConfirmedByGuard?: boolean;
  confirmedAtUtc?: string;
  assignedAtUtc?: string;
  isClaimed?: boolean;
  claimApproved?: boolean;
  notes?: string;
}

export interface Shift {
  id: string;
  shiftCode: string;
  clientSiteId: string;
  siteName: string;
  siteAddress: string;
  postName: string;
  jobRoleId?: string;
  jobRoleTitle?: string;
  facilityName?: string;
  address?: string;
  postCode?: string;
  eventTag?: string;
  assignedUserId?: string;
  assignedUserName?: string;
  requiredStaffCount?: number;
  assignedCount?: number;
  openSlotsRemaining?: number;
  isFull?: boolean;
  assignments?: ShiftAssignmentDto[];
  startsAtUtc: string;
  endsAtUtc: string;
  isOvernight: boolean;
  breakMinutes: number;
  plannedDurationHours: number;
  hourlyPayRate?: number;
  hourlyChargeRate?: number;
  requiredWorkspaceStationId?: string;
  requiredWorkspaceStationName?: string;
  status: string;
  isConfirmedByGuard: boolean;
  assignmentMode?: 'Offer' | 'Mandatory' | string;
  requireClaimApproval?: boolean;
  confirmedAtUtc?: string;
  acceptanceDeadlineUtc?: string;
  acceptanceCountdownMinutes?: number;
  notes?: string;
  siteAssignmentInstructions?: string;
  emergencyContactPhone?: string;
  isClockedIn: boolean;
  isClockedOut: boolean;
  clockInUtc?: string;
  clockOutUtc?: string;
  actualDurationHours?: number;
  fineAttached?: boolean;
  fineAmount?: number;
  fineReason?: string;
  fineAuthorizedBy?: string;
  fineStatus?: string;
  reportSubmissionUtc?: string;
  reportContent?: string;
  attendanceRecord?: any;
}

export interface LiveDutyMonitorItem {
  shiftId: string;
  shiftCode: string;
  siteName: string;
  postName: string;
  guardName: string;
  guardId?: string;
  startsAtUtc: string;
  endsAtUtc: string;
  isOvernight: boolean;
  shiftStatus: string;
  clockInUtc?: string;
  isGeofenceVerified: boolean;
  distanceFromSiteMeters?: number;
  isFlagged: boolean;
  flagReason?: string;
  lastWelfareCheckAtUtc?: string;
  isMissedClockIn: boolean;
}

export interface ClockInPayload {
  shiftId: string;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  method?: string;
  biometricVerified?: boolean;
  biometricType?: string;
  photoUrl?: string;
  note?: string;
}

export interface ClockInResult {
  attendanceId: string;
  clockInUtc: string;
  isGeofenceVerified: boolean;
  distanceFromSiteMeters: number;
  isFlagged: boolean;
  flagReason?: string;
  requiredStationUnlocked: boolean;
  biometricVerified?: boolean;
  photoUrl?: string;
  note?: string;
}

export interface ClockOutPayload {
  shiftId: string;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  method?: string;
  photoUrl?: string;
  note?: string;
}

export interface ClockOutResult {
  attendanceId: string;
  clockOutUtc: string;
  totalDurationHours: number;
  billableHours: number;
  overtimeHours: number;
}

export interface StationAccessValidation {
  isAuthorized: boolean;
  requiresClockIn: boolean;
  shiftId?: string;
  shiftCode?: string;
  message: string;
}

/**
 * Service managing Workforce, 24/7 Rota, Geofenced Attendance and Workstation Gatekeeping
 * for bcp-staff-rota and bcp-attendance-tracking.
 * Uses ApiService to ensure automated tenant headers (X-Tenant-Key), JWT authorization,
 * and reliable URL resolution.
 */
@Injectable({
  providedIn: 'root'
})
export class WorkforceService {
  private readonly _openShiftsCount = new BehaviorSubject<number>(0);
  public readonly openShiftsCount$ = this._openShiftsCount.asObservable();

  private readonly _pendingShiftsCount = new BehaviorSubject<number>(0);
  public readonly pendingShiftsCount$ = this._pendingShiftsCount.asObservable();

  private readonly _staffMessagesCount = new BehaviorSubject<number>(0);
  public readonly staffMessagesCount$ = this._staffMessagesCount.asObservable();

  public get currentOpenShiftsCount(): number {
    return this._openShiftsCount.value;
  }

  public get currentStaffMessagesCount(): number {
    return this._staffMessagesCount.value;
  }

  public setOpenShiftsCount(count: number): void {
    this._openShiftsCount.next(Math.max(0, count));
  }

  public setPendingShiftsCount(count: number): void {
    this._pendingShiftsCount.next(Math.max(0, count));
  }

  public refreshPendingShiftsCount(): void {
    this.apiService.get<any>('workforce/shifts/my').subscribe({
      next: (res: any) => {
        if (res?.isSuccess && Array.isArray(res.data)) {
          const pending = res.data.filter((s: any) =>
            !s.isConfirmedByGuard &&
            s.assignmentMode !== 'Mandatory' &&
            s.status !== 'ClaimPending' &&
            s.status !== 'PendingClaim'
          ).length;
          this._pendingShiftsCount.next(pending);
        }
      },
      error: () => {}
    });
  }

  public setStaffMessagesCount(count: number): void {
    this._staffMessagesCount.next(Math.max(0, count));
  }

  public refreshOpenShiftsCount(): void {
    this.apiService.get<any>('workforce/shifts/open').subscribe({
      next: (res: any) => {
        if (res?.isSuccess && Array.isArray(res.data)) {
          this._openShiftsCount.next(res.data.length);
        }
      },
      error: () => {}
    });
  }

  public refreshStaffMessagesCount(): void {
    this.getAllMessages().subscribe({
      next: (res: any) => {
        if (res?.isSuccess && Array.isArray(res.data)) {
          const openCount = res.data.filter((t: any) => t.status === 'Open').length;
          this._staffMessagesCount.next(openCount);
        }
      },
      error: () => {}
    });
  }

  constructor(private readonly apiService: ApiService) {}

  // --- SITES ---
  getSites(includeArchived = false): Observable<any> {
    return this.apiService.get<any>(`workforce/sites${includeArchived ? '?includeArchived=true' : ''}`);
  }

  getSiteById(id: string): Observable<any> {
    return this.apiService.get<any>(`workforce/sites/${id}`);
  }

  getSiteActivity(siteId: string): Observable<any> {
    return this.apiService.get<any>(`workforce/sites/${siteId}/activity`);
  }

  archiveSite(siteId: string, archive = true): Observable<any> {
    return this.apiService.post<any>(`workforce/sites/${siteId}/archive?archive=${archive}`, {});
  }

  deleteSite(siteId: string): Observable<any> {
    return this.apiService.delete<any>(`workforce/sites/${siteId}`);
  }

  getShiftReport(shiftId: string): Observable<any> {
    return this.apiService.get<any>(`workforce/shifts/${shiftId}/report`);
  }

  submitShiftReport(shiftId: string, payload: any): Observable<any> {
    return this.apiService.post<any>(`workforce/shifts/${shiftId}/report`, payload);
  }

  getStaffDutyHistory(userId: string): Observable<any> {
    return this.apiService.get<any>(`workforce/members/${userId}/duty-history`);
  }

  upsertSite(site: Partial<ClientSite>): Observable<any> {
    return this.apiService.post<any>('workforce/sites', site);
  }


  /**
   * Normalizes an ISO date string to include the UTC indicator ('Z') if omitted,
   * preventing JavaScript's new Date() and Angular DatePipe from misinterpreting UTC values as local time.
   */
  private normalizeUtcIso(dateStr?: string | null): string {
    if (!dateStr || typeof dateStr !== 'string') return dateStr || '';
    const trimmed = dateStr.trim();
    if (!trimmed) return trimmed;
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(trimmed)) {
      return trimmed + 'Z';
    }
    return trimmed;
  }

  /**
   * Deep normalizes all date/time fields in a shift object to ensure unambiguous UTC representation.
   */
  private normalizeShiftDates<T>(item: T): T {
    if (!item || typeof item !== 'object') return item;
    const s = item as any;
    if (s.startsAtUtc) s.startsAtUtc = this.normalizeUtcIso(s.startsAtUtc);
    if (s.endsAtUtc) s.endsAtUtc = this.normalizeUtcIso(s.endsAtUtc);
    if (s.confirmedAtUtc) s.confirmedAtUtc = this.normalizeUtcIso(s.confirmedAtUtc);
    if (s.acceptanceDeadlineUtc) s.acceptanceDeadlineUtc = this.normalizeUtcIso(s.acceptanceDeadlineUtc);
    if (s.reportSubmissionUtc) s.reportSubmissionUtc = this.normalizeUtcIso(s.reportSubmissionUtc);
    if (s.clockInUtc) s.clockInUtc = this.normalizeUtcIso(s.clockInUtc);
    if (s.clockOutUtc) s.clockOutUtc = this.normalizeUtcIso(s.clockOutUtc);
    if (Array.isArray(s.assignments)) {
      s.assignments.forEach((a: any) => {
        if (a.confirmedAtUtc) a.confirmedAtUtc = this.normalizeUtcIso(a.confirmedAtUtc);
        if (a.assignedAtUtc) a.assignedAtUtc = this.normalizeUtcIso(a.assignedAtUtc);
      });
    }
    return item;
  }

  /**
   * Recursively normalizes shift dates across responses containing single shifts, lists, or paginated envelopes.
   */
  private normalizeShiftResponse<T>(res: T): T {
    if (!res) return res;
    const r = res as any;
    if (Array.isArray(r)) {
      r.forEach(item => this.normalizeShiftDates(item));
    } else if (r.data) {
      if (Array.isArray(r.data)) {
        r.data.forEach((item: any) => this.normalizeShiftDates(item));
      } else if (typeof r.data === 'object') {
        this.normalizeShiftDates(r.data);
      }
    } else if (typeof r === 'object') {
      this.normalizeShiftDates(r);
    }
    return res;
  }

  getShifts(filters?: { startDate?: string; endDate?: string; siteId?: string; userId?: string; status?: string }): Observable<any> {
    return this.apiService.get<any>('workforce/shifts', filters).pipe(
      map(res => this.normalizeShiftResponse(res))
    );
  }

  getMyShifts(): Observable<any> {
    return this.apiService.get<any>('workforce/shifts/my').pipe(
      map(res => this.normalizeShiftResponse(res))
    );
  }

  getShift(shiftId: string): Observable<any> {
    return this.apiService.get<any>(`workforce/shifts/${shiftId}`).pipe(
      map(res => this.normalizeShiftResponse(res))
    );
  }

  createShift(shift: any): Observable<any> {
    return this.apiService.post<any>('workforce/shifts', shift);
  }

  updateShift(shiftId: string, shift: any): Observable<any> {
    return this.apiService.put<any>(`workforce/shifts/${shiftId}`, shift);
  }

  deleteShift(shiftId: string): Observable<any> {
    return this.apiService.delete<any>(`workforce/shifts/${shiftId}`);
  }

  batchCreateShifts(payload: any): Observable<any> {
    return this.apiService.post<any>('workforce/shifts/batch-schedule', payload);
  }

  confirmShift(shiftId: string): Observable<any> {
    return this.apiService.post<any>(`workforce/shifts/${shiftId}/confirm`, {});
  }

  /** Staff declines an offered (non-mandatory) shift; it returns to the open pool. */
  declineShift(shiftId: string): Observable<any> {
    return this.apiService.post<any>(`workforce/shifts/${shiftId}/decline`, {});
  }

  /** Admin revokes an assigned shift that has not yet been accepted. */
  revokeShift(shiftId: string): Observable<any> {
    return this.apiService.post<any>(`workforce/shifts/${shiftId}/revoke`, {});
  }

  /** Admin reviews a pending claim on an open shift (approve or reject). */
  reviewShiftClaim(shiftId: string, payload: { approve: boolean; reviewNote?: string }): Observable<any> {
    return this.apiService.post<any>(`workforce/shifts/${shiftId}/review-claim`, payload);
  }

  // --- OPEN SHIFTS & CLAIMS ---
  getOpenShifts(): Observable<any> {
    return this.apiService.get<any>('workforce/shifts/open').pipe(
      map(res => this.normalizeShiftResponse(res)),
      tap((res: any) => {
        if (res?.isSuccess && Array.isArray(res.data)) {
          this._openShiftsCount.next(res.data.length);
        }
      })
    );
  }

  claimShiftDirect(shiftId: string): Observable<any> {
    return this.apiService.post<any>(`workforce/shifts/${shiftId}/claim`, {}).pipe(
      tap((res: any) => {
        if (res?.isSuccess) {
          const next = Math.max(0, this._openShiftsCount.value - 1);
          this._openShiftsCount.next(next);
        }
      })
    );
  }

  // --- TIMESHEETS ---
  getMyTimesheets(params?: any): Observable<any> {
    return this.apiService.get<any>('workforce/shifts/timesheets', params);
  }

  // --- OPEN SHIFTS & BROADCAST ---
  broadcastOpenShift(shiftId: string): Observable<any> {
    return this.apiService.post<any>(`workforce/shifts/${shiftId}/broadcast`, {});
  }

  // --- SWAPS ---
  requestSwap(swap: any): Observable<any> {
    return this.apiService.post<any>('workforce/swaps', swap);
  }

  claimOpenShift(swapId: string): Observable<any> {
    return this.apiService.post<any>(`workforce/swaps/${swapId}/claim`, {});
  }

  cancelSwap(swapId: string): Observable<any> {
    return this.apiService.post<any>(`workforce/swaps/${swapId}/cancel`, {});
  }

  getWorkspaceSwaps(): Observable<any> {
    return this.apiService.get<any>('workforce/swaps');
  }

  reviewSwap(swapId: string, review: { isApproved: boolean; rejectionReason?: string }): Observable<any> {
    return this.apiService.post<any>(`workforce/swaps/${swapId}/review`, review);
  }

  // --- LEAVE ---
  requestLeave(leave: any): Observable<any> {
    return this.apiService.post<any>('workforce/leave', leave);
  }

  getMyLeaveRequests(): Observable<any> {
    return this.apiService.get<any>('workforce/leave/my');
  }

  getSupervisorLeaveRequests(status?: string): Observable<any> {
    const params: any = {};
    if (status) params.status = status;
    return this.apiService.get<any>('workforce/leave/requests', params);
  }

  reviewLeaveRequest(leaveId: string, review: { isApproved: boolean; rejectionReason?: string }): Observable<any> {
    return this.apiService.post<any>(`workforce/leave/requests/${leaveId}/review`, review);
  }

  // --- ATTENDANCE & GEOFENCE ---
  clockIn(payload: ClockInPayload): Observable<any> {
    return this.apiService.post<any>('workforce/attendance/clock-in', payload);
  }

  clockOut(payload: ClockOutPayload): Observable<any> {
    return this.apiService.post<any>('workforce/attendance/clock-out', payload);
  }

  confirmWelfareCheck(shiftId: string): Observable<any> {
    return this.apiService.post<any>('workforce/attendance/welfare-check', { shiftId });
  }

  /**
   * Requests an on-site extra-time extension (in minutes) on the current officer's shift assignment.
   */
  extendShift(payload: { shiftId: string; extraMinutes: number; note: string; latitude?: number; longitude?: number }): Observable<any> {
    return this.apiService.post<any>('workforce/attendance/extend-shift', payload);
  }

  /**
   * Approves (with optional minute adjustment) or declines a specific staff member's extra-time extension on a shift.
   */
  reviewAssignmentOvertime(shiftId: string, assignmentId: string, payload: { approve: boolean; approvedMinutes?: number }): Observable<any> {
    return this.apiService.post<any>(`workforce/shifts/${shiftId}/assignments/${assignmentId}/review-overtime`, payload);
  }

  getLiveDutyMonitor(): Observable<any> {
    return this.apiService.get<any>('workforce/attendance/live-monitor');
  }

  notifyActiveDutyStaff(payload: {
    targetUserId?: string | null;
    shiftId?: string | null;
    title: string;
    message: string;
    sendPush: boolean;
    sendEmail: boolean;
    sendWhatsApp: boolean;
    sendSms: boolean;
  }): Observable<any> {
    return this.apiService.post<any>('workforce/attendance/notify-active', payload);
  }

  getSupervisorTimesheets(status?: string): Observable<any> {
    const params: any = {};
    if (status) params.status = status;
    return this.apiService.get<any>('workforce/attendance/timesheets', params);
  }

  approveTimesheet(attendanceId: string, payload: { adjustedBillableHours?: number; supervisorNotes?: string }): Observable<any> {
    return this.apiService.post<any>(`workforce/attendance/timesheets/${attendanceId}/approve`, payload);
  }

  /**
   * Fetches per-staff shift history rows for Admin Shift History or Member Profile views.
   */
  getShiftHistory(filters?: { from?: string; to?: string; userId?: string; siteId?: string; approvalStatus?: string }): Observable<any> {
    const params: any = {};
    if (filters?.from) params.from = filters.from;
    if (filters?.to) params.to = filters.to;
    if (filters?.userId) params.userId = filters.userId;
    if (filters?.siteId) params.siteId = filters.siteId;
    if (filters?.approvalStatus && filters.approvalStatus !== 'All') params.approvalStatus = filters.approvalStatus;
    return this.apiService.get<any>('workforce/attendance/shift-history', params).pipe(
      map((res: any) => {
        if (res?.data && Array.isArray(res.data)) {
          res.data = res.data.map((r: any) => this.normalizeShiftHistoryDates(r));
        }
        return res;
      })
    );
  }

  /**
   * Fetches the authenticated staff member's own shift history and timesheet records.
   */
  getMyShiftHistory(filters?: { from?: string; to?: string; approvalStatus?: string }): Observable<any> {
    const params: any = {};
    if (filters?.from) params.from = filters.from;
    if (filters?.to) params.to = filters.to;
    if (filters?.approvalStatus && filters.approvalStatus !== 'All') params.approvalStatus = filters.approvalStatus;
    return this.apiService.get<any>('workforce/attendance/my-shift-history', params).pipe(
      map((res: any) => {
        if (res?.data && Array.isArray(res.data)) {
          res.data = res.data.map((r: any) => this.normalizeShiftHistoryDates(r));
        }
        return res;
      })
    );
  }

  /**
   * Approves, denies, or overrides approved hours on any worked shift record.
   */
  approveOrAdjustShift(payload: {
    shiftId: string;
    userId?: string;
    decision: 'Approved' | 'Denied' | 'Pending';
    approvedHours?: number | null;
    supervisorNotes?: string;
  }): Observable<any> {
    return this.apiService.post<any>('workforce/attendance/approve-shift', payload).pipe(
      map((res: any) => {
        if (res?.data) {
          res.data = this.normalizeShiftHistoryDates(res.data);
        }
        return res;
      })
    );
  }

  private normalizeShiftHistoryDates(r: any): any {
    if (!r) return r;
    if (r.startsAtUtc) r.startsAtUtc = this.normalizeUtcIso(r.startsAtUtc);
    if (r.endsAtUtc) r.endsAtUtc = this.normalizeUtcIso(r.endsAtUtc);
    if (r.clockInUtc) r.clockInUtc = this.normalizeUtcIso(r.clockInUtc);
    if (r.clockOutUtc) r.clockOutUtc = this.normalizeUtcIso(r.clockOutUtc);
    if (r.supervisorApprovedAtUtc) r.supervisorApprovedAtUtc = this.normalizeUtcIso(r.supervisorApprovedAtUtc);
    if (r.reportSubmissionUtc) r.reportSubmissionUtc = this.normalizeUtcIso(r.reportSubmissionUtc);
    return r;
  }

  validateStationAccess(stationId: string): Observable<any> {
    return this.apiService.get<any>('workforce/attendance/validate-station-access', { stationId });
  }

  // --- STAFF ENROLLMENT & ROSTER ---
  enrollMember(member: any): Observable<any> {
    return this.apiService.post<any>('workforce/members/enroll', member);
  }

  getAvailableUsers(): Observable<any> {
    return this.apiService.get<any>('workforce/members/available-users');
  }

  getMembers(): Observable<any> {
    return this.apiService.get<any>('workforce/members');
  }

  // --- GRAPHICAL ANALYTICS & KPIS ---
  getAnalytics(): Observable<any> {
    return this.apiService.get<any>('workforce/analytics');
  }

  /**
   * Retrieves active running currency configured in Central for the tenant.
   */
  getTenantCurrency(): Observable<any> {
    return this.apiService.get<any>('workforce/currency');
  }

  getCurrency(): Observable<any> {
    return this.getTenantCurrency();
  }

  // --- RATINGS & REVIEWS ---
  submitRating(rating: any): Observable<any> {
    return this.apiService.post<any>('workforce/ratings', rating);
  }

  getRatings(userId: string): Observable<any> {
    return this.apiService.get<any>(`workforce/ratings/${userId}`);
  }

  // --- TRI-STATE AVAILABILITY ---
  getAvailability(filters?: { userId?: string; fromDate?: string; toDate?: string }): Observable<any> {
    return this.apiService.get<any>('workforce/availability', filters);
  }

  upsertAvailability(availability: { targetDate: string; state: string; unavailableFromTime?: string; unavailableToTime?: string; reason?: string }): Observable<any> {
    return this.apiService.post<any>('workforce/availability', availability);
  }

  // --- COMPLIANCE & DOCUMENTS ---
  getDocuments(userId?: string): Observable<any> {
    return this.apiService.get<any>('workforce/documents', userId ? { userId } : undefined);
  }

  uploadDocument(doc: { userId?: string; documentType: string; documentName: string; referenceNumber?: string; description?: string; fileUrl: string; expiryDateUtc?: string | null }): Observable<any> {
    const rawExpiry = doc.expiryDateUtc ? doc.expiryDateUtc.toString().trim() : '';
    const payload = {
      ...doc,
      documentType: doc.documentType?.trim() || 'General',
      documentName: doc.documentName?.trim() || '',
      fileUrl: doc.fileUrl?.trim() || '',
      expiryDateUtc: rawExpiry && rawExpiry !== 'null' && rawExpiry !== 'undefined'
        ? new Date(rawExpiry).toISOString()
        : null
    };
    return this.apiService.post<any>('workforce/documents', payload);
  }

  uploadComplianceMedia(file: File): Observable<any> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', 'bcp-compliance-vault');
    return this.apiService.post<any>('workforce/documents/upload-media', formData);
  }

  // --- CUSTOM SHIFT REMINDER PREFERENCES ---
  getNotificationPreferences(): Observable<any> {
    return this.apiService.get<any>('workforce/notifications/preferences');
  }

  updateNotificationPreferences(pref: any): Observable<any> {
    return this.apiService.post<any>('workforce/notifications/preferences', pref);
  }

  // --- MEMBER ONBOARDING & ENROLLMENT ---
  inviteMember(data: any): Observable<any> {
    return this.apiService.post<any>('workforce/members/invite', data);
  }

  directEnrollMember(data: any): Observable<any> {
    return this.apiService.post<any>('workforce/members/direct-enroll', data);
  }

  verifyOnboardingToken(token: string, email?: string): Observable<any> {
    return this.apiService.get<any>('workforce/members/verify-token', { token, email });
  }

  completeOnboarding(data: any): Observable<any> {
    return this.apiService.post<any>('workforce/members/complete-onboarding', data);
  }

  // --- STAFF TYPES GOVERNANCE ---
  getStaffTypes(): Observable<any> {
    return this.apiService.get<any>('workforce/staff-types');
  }

  createStaffType(type: { name: string; code?: string; description?: string; defaultContractedHours?: number; sortOrder?: number }): Observable<any> {
    return this.apiService.post<any>('workforce/staff-types', type);
  }

  updateStaffType(id: string, type: { name: string; description?: string; defaultContractedHours?: number; isActive?: boolean; sortOrder?: number }): Observable<any> {
    return this.apiService.put<any>(`workforce/staff-types/${id}`, type);
  }

  deleteStaffType(id: string): Observable<any> {
    return this.apiService.delete<any>(`workforce/staff-types/${id}`);
  }

  // --- JOB ROLES & PAY RATES ---
  getJobRoles(): Observable<any> {
    return this.apiService.get<any>('workforce/job-roles');
  }

  createJobRole(role: any): Observable<any> {
    return this.apiService.post<any>('workforce/job-roles', role);
  }

  updateJobRole(id: string, role: any): Observable<any> {
    return this.apiService.put<any>(`workforce/job-roles/${id}`, role);
  }

  deleteJobRole(id: string): Observable<any> {
    return this.apiService.delete<any>(`workforce/job-roles/${id}`);
  }

  // --- WORKFORCE OPERATIONAL POLICIES ---
  getWorkforcePolicies(): Observable<any> {
    return this.apiService.get<any>('workforce/settings/policies');
  }

  updateWorkforcePolicies(policy: any): Observable<any> {
    return this.apiService.put<any>('workforce/settings/policies', policy);
  }

  renumberShiftCodes(): Observable<any> {
    return this.apiService.post<any>('workforce/shifts/renumber-codes', {});
  }

  // --- CLIENT ORGANIZATIONS ---
  getClientOrganizations(): Observable<any> {
    return this.apiService.get<any>('workforce/client-organizations');
  }

  createClientOrganization(org: any): Observable<any> {
    return this.apiService.post<any>('workforce/client-organizations', org);
  }

  updateClientOrganization(id: string, org: any): Observable<any> {
    return this.apiService.put<any>(`workforce/client-organizations/${id}`, org);
  }

  deleteClientOrganization(id: string): Observable<any> {
    return this.apiService.delete<any>(`workforce/client-organizations/${id}`);
  }

  // --- DEDICATED STAFF MEMBER PROFILE HUB ---
  getMemberDetail(userId: string): Observable<any> {
    return this.apiService.get<any>(`workforce/members/${userId}`);
  }

  updateMemberDetail(userId: string, data: any): Observable<any> {
    return this.apiService.put<any>(`workforce/members/${userId}`, data);
  }

  // --- DOCUMENT CATEGORIES & COMPLIANCE POLICIES ---
  getDocumentCategories(): Observable<any> {
    return this.apiService.get<any>('workforce/document-categories');
  }

  createDocumentCategory(category: any): Observable<any> {
    return this.apiService.post<any>('workforce/document-categories', category);
  }

  updateDocumentCategory(id: string, category: any): Observable<any> {
    return this.apiService.put<any>(`workforce/document-categories/${id}`, category);
  }

  deleteDocumentCategory(id: string): Observable<any> {
    return this.apiService.delete<any>(`workforce/document-categories/${id}`);
  }

  // --- STAFF–ADMIN MESSAGE POOL & SUPPORT TICKET DESK ---
  getAllMessages(): Observable<any> {
    return this.apiService.get<any>('workforce/messages');
  }

  getMyMessages(): Observable<any> {
    return this.apiService.get<any>('workforce/my-messages');
  }

  createMessageTicket(payload: {
    staffUserId?: string;
    category: string;
    relatedShiftId?: string | null;
    relatedShiftLabel?: string | null;
    topic: string;
    message: string;
  }): Observable<any> {
    return this.apiService.post<any>('workforce/messages', payload).pipe(
      tap((res: any) => {
        if (res?.isSuccess) {
          this.refreshStaffMessagesCount();
        }
      })
    );
  }

  replyToMessageTicket(ticketId: string, payload: { message: string; senderRole?: string }): Observable<any> {
    return this.apiService.post<any>(`workforce/messages/${ticketId}/reply`, payload).pipe(
      tap((res: any) => {
        if (res?.isSuccess) {
          this.refreshStaffMessagesCount();
        }
      })
    );
  }

  updateMessageTicketStatus(ticketId: string, status: 'Open' | 'Closed'): Observable<any> {
    return this.apiService.put<any>(`workforce/messages/${ticketId}/status`, { status }).pipe(
      tap((res: any) => {
        if (res?.isSuccess) {
          this.refreshStaffMessagesCount();
        }
      })
    );
  }

  // --- EMERGENCY PROTOCOLS & SHIFT DUTY REPORTS ---
  getEmergencyCategories(): Observable<any> {
    return this.apiService.get<any>('workforce/emergency/categories');
  }

  submitShiftDutyReport(shiftId: string, payload: { reportContent: string }): Observable<any> {
    return this.apiService.post<any>(`workforce/shifts/${shiftId}/duty-report`, payload);
  }

  transmitEmergencySos(shiftId: string, payload: {
    categoryId: string;
    categoryName?: string;
    categoryTitle?: string;
    severity?: string;
    description: string;
    latitude?: number | null;
    longitude?: number | null;
  }): Observable<any> {
    return this.apiService.post<any>(`workforce/shifts/${shiftId}/emergency-sos`, payload);
  }

  triggerEmergencySos(shiftId: string, payload: {
    categoryId: string;
    categoryName?: string;
    categoryTitle?: string;
    severity?: string;
    description: string;
    latitude?: number | null;
    longitude?: number | null;
  }): Observable<any> {
    return this.transmitEmergencySos(shiftId, payload);
  }
}
