import { apiFetch, API_BASE_URL } from './http';
import { resolveTimeoutMs } from './request-timeout';
import {
  AccountActivityItem,
  AccountDeleteResult,
  AdminUserSummary,
  CreateDocumentInput,
  CreateOrganizationProfileInput,
  CreateTemplateInput,
  DeletedDocumentSummary,
  DocumentDetail,
  DocumentMutationResult,
  DocumentRevisionDetail,
  DocumentRevisionSummary,
  DocumentSummary,
  CreateDispositionInput,
  DispositionItem,
  UpdateDispositionInput,
  HealthStatusResponse,
  ImportCommitResult,
  ImportPreviewResult,
  JobSummary,
  NotificationItem,
  OrganizationProfile,
  Paginated,
  ReportSummary,
  TemplateDetail,
  TemplateSummary,
  UpdateDocumentInput,
  UpdateOrganizationProfileInput,
  UpdateTemplateInput,
  UserDirectoryItem,
} from '@/types';

export { API_BASE_URL };

export async function fetchHealth(): Promise<HealthStatusResponse> {
  return apiFetch<HealthStatusResponse>('/health', {
    auth: false,
    timeoutMs: resolveTimeoutMs('health'),
  });
}

export interface DocumentsQuery {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  documentType?: string;
}

export function listDocuments(query: DocumentsQuery = {}): Promise<Paginated<DocumentSummary>> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.search) params.set('search', query.search);
  if (query.status) params.set('status', query.status);
  if (query.documentType) params.set('documentType', query.documentType);
  const qs = params.toString();
  return apiFetch<Paginated<DocumentSummary>>(`/documents${qs ? `?${qs}` : ''}`);
}

export function getDocument(id: string): Promise<DocumentDetail> {
  return apiFetch<DocumentDetail>(`/documents/${id}`);
}

export function createDocument(input: CreateDocumentInput): Promise<DocumentDetail> {
  return apiFetch<DocumentDetail>('/documents', { method: 'POST', body: input });
}

export function updateDocument(
  id: string,
  input: UpdateDocumentInput,
): Promise<DocumentDetail> {
  return apiFetch<DocumentDetail>(`/documents/${id}`, { method: 'PATCH', body: input });
}

export function deleteDocument(id: string): Promise<DocumentMutationResult> {
  return apiFetch<DocumentMutationResult>(`/documents/${id}`, { method: 'DELETE' });
}

export function restoreDocument(id: string): Promise<DocumentDetail> {
  return apiFetch<DocumentDetail>(`/documents/${id}/restore`, { method: 'POST' });
}

export function listDeletedDocuments(
  query: { page?: number; limit?: number } = {},
): Promise<Paginated<DeletedDocumentSummary>> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  return apiFetch<Paginated<DeletedDocumentSummary>>(
    `/documents/deleted${qs ? `?${qs}` : ''}`,
  );
}

export function getTemplate(id: string): Promise<TemplateDetail> {
  return apiFetch<TemplateDetail>(`/templates/${id}`);
}

export function createTemplate(input: CreateTemplateInput): Promise<TemplateDetail> {
  return apiFetch<TemplateDetail>('/templates', { method: 'POST', body: input });
}

export function updateTemplate(
  id: string,
  input: UpdateTemplateInput,
): Promise<TemplateDetail> {
  return apiFetch<TemplateDetail>(`/templates/${id}`, { method: 'PATCH', body: input });
}

export function deleteTemplate(id: string): Promise<{ success: boolean; id: string }> {
  return apiFetch<{ success: boolean; id: string }>(`/templates/${id}`, {
    method: 'DELETE',
  });
}

export interface NotificationsQuery {
  page?: number;
  limit?: number;
  unread?: boolean;
  type?: string;
}

export function listNotifications(
  query: NotificationsQuery = {},
): Promise<Paginated<NotificationItem>> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.unread !== undefined) params.set('unread', String(query.unread));
  if (query.type) params.set('type', query.type);
  const qs = params.toString();
  return apiFetch<Paginated<NotificationItem>>(`/notifications${qs ? `?${qs}` : ''}`);
}

export function markNotificationRead(id: string): Promise<NotificationItem> {
  return apiFetch<NotificationItem>(`/notifications/${id}/read`, { method: 'PATCH' });
}

export function markAllNotificationsRead(): Promise<{ updated: number }> {
  return apiFetch<{ updated: number }>('/notifications/read-all', { method: 'POST' });
}

export function deleteImportJob(id: string): Promise<{ success: boolean; id: string }> {
  return apiFetch<{ success: boolean; id: string }>(`/import-jobs/${id}`, {
    method: 'DELETE',
  });
}

export function deleteExportJob(id: string): Promise<{ success: boolean; id: string }> {
  return apiFetch<{ success: boolean; id: string }>(`/export-jobs/${id}`, {
    method: 'DELETE',
  });
}

export function listTemplates(
  query: { page?: number; limit?: number; search?: string; documentType?: string } = {},
): Promise<Paginated<TemplateSummary>> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.search) params.set('search', query.search);
  if (query.documentType) params.set('documentType', query.documentType);
  const qs = params.toString();
  return apiFetch<Paginated<TemplateSummary>>(`/templates${qs ? `?${qs}` : ''}`);
}

export function listDocumentRevisions(
  documentId: string,
  query: { page?: number; limit?: number } = {},
): Promise<Paginated<DocumentRevisionSummary>> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  return apiFetch<Paginated<DocumentRevisionSummary>>(
    `/documents/${documentId}/revisions${qs ? `?${qs}` : ''}`,
  );
}

export function listAllRevisions(
  query: { page?: number; limit?: number; documentId?: string } = {},
): Promise<Paginated<DocumentRevisionSummary>> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.documentId) params.set('documentId', query.documentId);
  const qs = params.toString();
  return apiFetch<Paginated<DocumentRevisionSummary>>(`/revisions${qs ? `?${qs}` : ''}`);
}

export function getRevision(id: string): Promise<DocumentRevisionDetail> {
  return apiFetch<DocumentRevisionDetail>(`/revisions/${id}`);
}

/** Restores a revision by writing its snapshot back as a new revision. */
export async function restoreRevision(
  documentId: string,
  revisionId: string,
): Promise<DocumentDetail> {
  const revision = await getRevision(revisionId);
  return updateDocument(documentId, {
    content: revision.contentSnapshot,
    changeSummary: `Pulihkan revisi #${revision.revisionNumber}`,
  });
}

export function listOrganizationProfiles(
  query: { page?: number; limit?: number } = {},
): Promise<Paginated<OrganizationProfile>> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  return apiFetch<Paginated<OrganizationProfile>>(
    `/organization-profiles${qs ? `?${qs}` : ''}`,
  );
}

export function getMainOrganizationProfile(): Promise<OrganizationProfile> {
  return apiFetch<OrganizationProfile>('/organization-profiles/main');
}

export function getOrganizationProfile(id: string): Promise<OrganizationProfile> {
  return apiFetch<OrganizationProfile>(`/organization-profiles/${id}`);
}

export function createOrganizationProfile(
  input: CreateOrganizationProfileInput,
): Promise<OrganizationProfile> {
  return apiFetch<OrganizationProfile>('/organization-profiles', {
    method: 'POST',
    body: input,
  });
}

/** ADMIN-only: creates the MAIN profile once; 409 when it already exists. */
export function createMainOrganizationProfile(
  input: CreateOrganizationProfileInput,
): Promise<OrganizationProfile> {
  return apiFetch<OrganizationProfile>('/organization-profiles/main', {
    method: 'POST',
    body: input,
  });
}

export function updateOrganizationProfile(
  id: string,
  input: UpdateOrganizationProfileInput,
): Promise<OrganizationProfile> {
  return apiFetch<OrganizationProfile>(`/organization-profiles/${id}`, {
    method: 'PATCH',
    body: input,
  });
}

export function deleteOrganizationProfile(
  id: string,
): Promise<{ success: boolean; id: string }> {
  return apiFetch<{ success: boolean; id: string }>(`/organization-profiles/${id}`, {
    method: 'DELETE',
  });
}

export function listImportJobs(query: { page?: number; limit?: number } = {}): Promise<
  Paginated<JobSummary>
> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  return apiFetch<Paginated<JobSummary>>(`/import-jobs${qs ? `?${qs}` : ''}`);
}

export function listExportJobs(query: { page?: number; limit?: number } = {}): Promise<
  Paginated<JobSummary>
> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  return apiFetch<Paginated<JobSummary>>(`/export-jobs${qs ? `?${qs}` : ''}`);
}

export interface ReportQuery {
  from?: string;
  to?: string;
  documentType?: string;
  status?: string;
  search?: string;
}

function reportQueryString(query: ReportQuery): string {
  const params = new URLSearchParams();
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.documentType) params.set('documentType', query.documentType);
  if (query.status) params.set('status', query.status);
  if (query.search) params.set('search', query.search);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function getReportSummary(query: ReportQuery = {}): Promise<ReportSummary> {
  return apiFetch<ReportSummary>(`/reports/summary${reportQueryString(query)}`);
}

export function createExportJob(query: ReportQuery = {}): Promise<JobSummary> {
  return apiFetch<JobSummary>('/export-jobs', { method: 'POST', body: query });
}

export function downloadExportJob(id: string): Promise<Blob> {
  return apiFetch<Blob>(`/export-jobs/${id}/download`, {
    responseType: 'blob',
  });
}

export function previewImportFile(file: File): Promise<ImportPreviewResult> {
  const formData = new FormData();
  formData.append('file', file);
  return apiFetch<ImportPreviewResult>('/import-jobs', {
    method: 'POST',
    body: formData,
  });
}

export function commitImportJob(id: string): Promise<ImportCommitResult> {
  return apiFetch<ImportCommitResult>(`/import-jobs/${id}/commit`, {
    method: 'POST',
  });
}

export interface AdminUsersQuery {
  page?: number;
  limit?: number;
  search?: string;
  role?: string;
  accountStatus?: string;
}

export function listAdminUsers(query: AdminUsersQuery = {}): Promise<Paginated<AdminUserSummary>> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.search) params.set('search', query.search);
  if (query.role) params.set('role', query.role);
  if (query.accountStatus) params.set('accountStatus', query.accountStatus);
  const qs = params.toString();
  return apiFetch<Paginated<AdminUserSummary>>(`/admin/users${qs ? `?${qs}` : ''}`);
}

export function getAdminUser(id: string): Promise<AdminUserSummary> {
  return apiFetch<AdminUserSummary>(`/admin/users/${id}`);
}

export function updateAdminUserStatus(
  id: string,
  status: 'ACTIVE' | 'DISABLED',
): Promise<AdminUserSummary> {
  return apiFetch<AdminUserSummary>(`/admin/users/${id}/status`, {
    method: 'PATCH',
    body: { status },
  });
}

export function deleteAdminUser(id: string): Promise<AccountDeleteResult> {
  return apiFetch<AccountDeleteResult>(`/admin/users/${id}`, { method: 'DELETE' });
}

export interface AdminUserActivityQuery {
  page?: number;
  limit?: number;
  action?: string;
  entityType?: string;
}

export function listAdminUserActivity(
  id: string,
  query: AdminUserActivityQuery = {},
): Promise<Paginated<AccountActivityItem>> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.action) params.set('action', query.action);
  if (query.entityType) params.set('entityType', query.entityType);
  const qs = params.toString();
  return apiFetch<Paginated<AccountActivityItem>>(
    `/admin/users/${id}/activity${qs ? `?${qs}` : ''}`,
  );
}

export interface DispositionsQuery {
  page?: number;
  limit?: number;
  status?: string;
  dispositionType?: string;
  documentId?: string;
  recipientId?: string;
  from?: string;
  to?: string;
}

export function listDispositions(
  query: DispositionsQuery = {},
): Promise<Paginated<DispositionItem>> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.status) params.set('status', query.status);
  if (query.dispositionType) params.set('dispositionType', query.dispositionType);
  if (query.documentId) params.set('documentId', query.documentId);
  if (query.recipientId) params.set('recipientId', query.recipientId);
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  const qs = params.toString();
  return apiFetch<Paginated<DispositionItem>>(`/dispositions${qs ? `?${qs}` : ''}`);
}

export function createDisposition(input: CreateDispositionInput): Promise<DispositionItem[]> {
  return apiFetch<DispositionItem[]>('/dispositions', { method: 'POST', body: input });
}

export function updateDisposition(
  id: string,
  input: UpdateDispositionInput,
): Promise<DispositionItem> {
  return apiFetch<DispositionItem>(`/dispositions/${id}`, { method: 'PATCH', body: input });
}

export function revokeDisposition(id: string): Promise<{ success: boolean; id: string; revokedAt: string | null }> {
  return apiFetch<{ success: boolean; id: string; revokedAt: string | null }>(
    `/dispositions/${id}/revoke`,
    { method: 'POST' },
  );
}

/**
 * Search-only recipient lookup: active accounts, id + username only, the
 * caller excluded, and at most `limit` results.
 */
export function searchUserDirectory(
  search: string,
  limit = 10,
): Promise<{ items: UserDirectoryItem[] }> {
  const params = new URLSearchParams({ search, limit: String(limit) });
  return apiFetch<{ items: UserDirectoryItem[] }>(`/users/directory?${params.toString()}`);
}

// --- Phase 13: dashboard & settings ------------------------------------------

export interface DashboardQuery {
  from?: string;
  to?: string;
  granularity?: 'auto' | 'day' | 'week' | 'month';
}

export function getDashboardSummary(
  query: DashboardQuery = {},
): Promise<import('@/types').DashboardSummary> {
  const params = new URLSearchParams();
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.granularity) params.set('granularity', query.granularity);
  const qs = params.toString();
  return apiFetch<import('@/types').DashboardSummary>(`/dashboard${qs ? `?${qs}` : ''}`);
}

export function getAppSettings(): Promise<import('@/types').AppSettings> {
  return apiFetch<import('@/types').AppSettings>('/settings/app', { auth: false });
}

export function updateAppSettings(
  input: import('@/types').UpdateAppSettingsInput,
): Promise<import('@/types').AppSettings> {
  return apiFetch<import('@/types').AppSettings>('/settings/app', {
    method: 'PUT',
    body: input,
  });
}

export function getStorageSettings(): Promise<import('@/types').StorageSettings> {
  return apiFetch<import('@/types').StorageSettings>('/settings/storage');
}

export function updateStorageSettings(
  input: import('@/types').UpdateStorageSettingsInput,
): Promise<import('@/types').StorageSettings> {
  return apiFetch<import('@/types').StorageSettings>('/settings/storage', {
    method: 'PUT',
    body: input,
  });
}

export function getUserPreferences(): Promise<import('@/types').UserPreferences> {
  return apiFetch<import('@/types').UserPreferences>('/settings/preferences');
}

export function updateUserPreferences(
  input: import('@/types').UpdatePreferencesInput,
): Promise<import('@/types').UserPreferences> {
  return apiFetch<import('@/types').UserPreferences>('/settings/preferences', {
    method: 'PUT',
    body: input,
  });
}