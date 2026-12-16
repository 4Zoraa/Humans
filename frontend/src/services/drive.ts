import {
  DocumentFileItem,
  DocumentFileMutationResult,
  DriveConnectResponse,
  DriveMonitoringReport,
  DriveQuotaReport,
  DriveStatus,
  DriveSyncResult,
  Paginated,
} from '@/types';
import { apiFetch } from './http';

// --- Google Drive connection ------------------------------------------------

export function getDriveStatus(): Promise<DriveStatus> {
  return apiFetch<DriveStatus>('/storage/google/status');
}

/** Starts the OAuth flow and returns the Google consent URL to redirect to. */
export async function beginDriveConnect(): Promise<string> {
  const result = await apiFetch<DriveConnectResponse>('/storage/google/connect', {
    method: 'POST',
  });
  return result.url;
}

export function disconnectDrive(): Promise<{ success: boolean; connected: boolean }> {
  return apiFetch<{ success: boolean; connected: boolean }>('/storage/google/disconnect', {
    method: 'POST',
  });
}

export function getDriveQuota(): Promise<DriveQuotaReport> {
  return apiFetch<DriveQuotaReport>('/storage/google/quota');
}

export function getDriveMonitoring(): Promise<DriveMonitoringReport> {
  return apiFetch<DriveMonitoringReport>('/storage/google/monitoring');
}

export function syncDrive(): Promise<DriveSyncResult> {
  return apiFetch<DriveSyncResult>('/storage/google/sync', { method: 'POST' });
}

// --- Document attachments ---------------------------------------------------

export function listDocumentFiles(documentId: string): Promise<Paginated<DocumentFileItem>> {
  return apiFetch<Paginated<DocumentFileItem>>(`/documents/${documentId}/files?limit=100`);
}

export function uploadDocumentFile(
  documentId: string,
  file: File,
): Promise<DocumentFileItem> {
  const form = new FormData();
  form.append('file', file);
  return apiFetch<DocumentFileItem>(`/documents/${documentId}/files`, {
    method: 'POST',
    body: form,
  });
}

/** Downloads the attachment through the API and saves it via a temp anchor. */
export async function downloadDocumentFile(
  fileId: string,
  filename: string,
): Promise<void> {
  const blob = await apiFetch<Blob>(`/files/${fileId}/download`, {
    responseType: 'blob',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function deleteDocumentFile(fileId: string): Promise<DocumentFileMutationResult> {
  return apiFetch<DocumentFileMutationResult>(`/files/${fileId}`, { method: 'DELETE' });
}
