import { apiFetch, API_BASE_URL } from './http';
import {
  AdminUserSummary,
  DocumentSummary,
  HealthStatusResponse,
  JobSummary,
  Paginated,
  TemplateSummary,
} from '@/types';

export { API_BASE_URL };

export async function fetchHealth(): Promise<HealthStatusResponse> {
  const response = await fetch(`${API_BASE_URL}/health`);
  if (!response.ok) {
    throw new Error(`Health check failed: ${response.status} ${response.statusText}`);
  }
  return response.json();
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

export function listTemplates(query: { page?: number; limit?: number } = {}): Promise<
  Paginated<TemplateSummary>
> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  return apiFetch<Paginated<TemplateSummary>>(`/templates${qs ? `?${qs}` : ''}`);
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
