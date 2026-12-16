export interface HealthStatusResponse {
  status: string;
}

export interface ApiErrorResponse {
  statusCode: number;
  code: string;
  message: string | string[];
  error?: string;
  timestamp: string;
  path: string;
}

export type UserRole = 'ADMIN' | 'USER';

export type AccountStatus = 'ACTIVE' | 'DISABLED' | 'DELETED';

export interface SafeUser {
  id: string;
  username: string;
  role: UserRole;
  accountStatus: AccountStatus;
  createdAt: string;
}

export interface AuthSessionResponse {
  accessToken: string;
  csrfToken: string;
  user: SafeUser;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}

export interface DocumentSummary {
  id: string;
  ownerId: string;
  documentType: string;
  documentNumber: string | null;
  title: string;
  subject: string | null;
  senderName: string | null;
  recipientName: string | null;
  documentDate: string | null;
  receivedDate: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentDetail extends DocumentSummary {
  description: string | null;
  content: string | null;
  deletedAt: string | null;
}

export interface DeletedDocumentSummary extends DocumentSummary {
  deletedAt: string | null;
  expiresAt?: string | null;
  daysRemaining?: number | null;
  retentionDays?: number;
}

export interface CreateDocumentInput {
  documentType: string;
  title: string;
  documentNumber?: string;
  subject?: string;
  description?: string;
  content?: string;
  senderName?: string;
  recipientName?: string;
  documentDate?: string;
  receivedDate?: string;
  status?: string;
}

export interface UpdateDocumentInput {
  documentType?: string;
  title?: string;
  documentNumber?: string | null;
  subject?: string | null;
  description?: string | null;
  content?: string | null;
  senderName?: string | null;
  recipientName?: string | null;
  documentDate?: string | null;
  receivedDate?: string | null;
  status?: string;
  changeSummary?: string;
}

export interface DocumentMutationResult {
  success: boolean;
  id: string;
  status?: string;
  deletedAt?: string | null;
  expiresAt?: string | null;
  retentionDays?: number;
}

export interface TemplateDetail {
  id: string;
  ownerId: string | null;
  name: string;
  description: string | null;
  content: string;
  documentType: string | null;
  isSystemTemplate: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTemplateInput {
  name: string;
  description?: string;
  content: string;
  documentType?: string;
}

export interface UpdateTemplateInput {
  name?: string;
  description?: string | null;
  content?: string;
  documentType?: string | null;
}

export interface NotificationItem {
  id: string;
  recipientId: string;
  title: string;
  message: string;
  notificationType: string;
  relatedDocumentId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface TemplateSummary {
  id: string;
  ownerId: string | null;
  name: string;
  description: string | null;
  documentType: string | null;
  isSystemTemplate: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface JobSummary {
  id: string;
  ownerId: string;
  status: string;
  filename: string | null;
  resultMetadata?: unknown;
  createdAt: string;
  completedAt: string | null;
}

export interface ReportRecentDocument {
  id: string;
  documentType: string;
  documentNumber: string | null;
  title: string;
  subject: string | null;
  status: string;
  documentDate: string | null;
  createdAt: string;
}

export interface ReportSummary {
  generatedAt: string;
  range: { from: string | null; to: string | null };
  filters: {
    documentType: string | null;
    status: string | null;
    search: string | null;
  };
  total: number;
  byType: Record<string, number>;
  byStatus: Record<string, number>;
  recent: ReportRecentDocument[];
}

export interface ImportPreviewRow {
  rowNumber: number;
  status: 'VALID' | 'DUPLICATE' | 'ERROR';
  reason?: string;
  data?: {
    documentType?: string | null;
    documentNumber?: string | null;
    title?: string;
    subject?: string | null;
    senderName?: string | null;
    recipientName?: string | null;
    documentDate?: string | null;
    receivedDate?: string | null;
    status?: string;
  };
}

export interface ImportPreviewResult {
  jobId: string;
  filename: string;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  errorRows: number;
  preview: ImportPreviewRow[];
}

export interface ImportCommitResult {
  success: boolean;
  jobId: string;
  status: string;
  imported: number;
  duplicatesSkipped: number;
  totalRows: number;
}

export interface AdminUserSummary {
  id: string;
  username: string;
  role: UserRole;
  accountStatus: AccountStatus;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface AccountActivityItem {
  id: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: unknown;
  createdAt: string;
  actor?: { id: string; username: string; role: UserRole } | null;
}

export interface AccountDeleteResult {
  success: boolean;
  userId: string;
  accountStatus: AccountStatus;
  retentionDays: number;
  documentsRetained: number;
  filesRetained: number;
}

// --- Phase 8: Revisions & Organization Profiles ----------------------------

export interface DocumentRevisionSummary {
  id: string;
  documentId: string;
  editorId: string;
  revisionNumber: number;
  changeSummary: string | null;
  createdAt: string;
  documentTitle?: string;
  editorUsername?: string;
}

export interface DocumentRevisionDetail extends DocumentRevisionSummary {
  contentSnapshot: string;
}

export interface OrganizationProfile {
  id: string;
  ownerId: string | null;
  profileType: 'MAIN' | 'PERSONAL';
  mainProfileKey: string | null;
  organizationName: string;
  logoReference: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  responsiblePerson: string | null;
  letterheadInfo: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateOrganizationProfileInput {
  organizationName: string;
  logoReference?: string;
  address?: string;
  phone?: string;
  email?: string;
  responsiblePerson?: string;
  letterheadInfo?: string;
}

export type UpdateOrganizationProfileInput = Partial<
  Omit<
    CreateOrganizationProfileInput,
    'logoReference' | 'address' | 'phone' | 'email' | 'responsiblePerson' | 'letterheadInfo'
  >
> & {
  /** Explicit null clears the stored value; omission leaves it unchanged. */
  logoReference?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  responsiblePerson?: string | null;
  letterheadInfo?: string | null;
};

// --- Google Drive (Phase 7) ------------------------------------------------

export interface DriveStatus {
  configured: boolean;
  connected: boolean;
  connectedEmail: string | null;
  folderId: string | null;
  connectedAt: string | null;
}

export interface DriveConnectResponse {
  url: string;
}

export interface DriveQuotaReport {
  drive: {
    limit: string | null;
    usage: string | null;
    usageInDrive: string | null;
    usageInDriveTrash: string | null;
  };
  files: {
    count: number;
    totalBytes: string;
    byStatus: Record<string, number>;
  };
  checkedAt: string;
}

export interface DriveSyncResult {
  compared: number;
  updated: number;
  missingInDrive: number;
  orphanedInDrive: number;
  stalePending: number;
  syncedAt: string;
}

export interface DocumentFileItem {
  id: string;
  documentId: string;
  originalFilename: string;
  mimeType: string;
  fileSize: string;
  storageProvider: string;
  uploadStatus: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface DocumentFileMutationResult {
  success: boolean;
  id: string;
  deletedAt: string;
}

export interface DispositionItem {
  id: string;
  documentId: string;
  senderId: string;
  recipientId: string | null;
  instruction: string;
  dispositionType: 'NOTE' | 'FORWARD';
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  updatedAt: string;
  document?: { id: string; title: string };
  sender?: { id: string; username: string };
  recipient?: { id: string; username: string } | null;
}

export interface CreateDispositionInput {
  documentId: string;
  recipientUserIds?: string[];
  dispositionType: 'NOTE' | 'FORWARD';
  instruction?: string;
}

/** Minimal search result for recipient pickers (no sensitive fields). */
export interface UserDirectoryItem {
  id: string;
  username: string;
}

export interface UpdateDispositionInput {
  status?: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
  instruction?: string;
}

// --- Dashboard & Application Settings (Phase 13) ----------------------------

export interface DashboardTypeSummary {
  total: number;
  byStatus: Record<string, number>;
}

export interface DashboardDispositionSummary {
  total: number;
  byStatus: Record<string, number>;
  revoked: number;
}

export interface DashboardPendingDisposition {
  id: string;
  documentId: string;
  instruction: string;
  createdAt: string;
  document: { id: string; title: string; documentNumber: string | null; documentType: string };
  sender: { id: string; username: string };
}

export interface DashboardRecentActivity {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: string;
}

export interface DashboardTrendBucket {
  start: string;
  label: string;
  total: number;
  incoming: number;
  outgoing: number;
}

export interface DashboardAdminSummary {
  users: { total: number; active: number; disabled: number; deleted: number };
  storage: {
    documents: { active: number; retainedDeleted: number };
    files: {
      active: number;
      retainedDeleted: number;
      pendingUploads: number;
      failedUploads: number;
      totalBytes: string;
      byProvider: Array<{ storageProvider: string; count: number }>;
      byUploadStatus: Array<{ uploadStatus: string; count: number }>;
    };
  };
}

export interface DashboardSummary {
  generatedAt: string;
  role: string;
  range: { from: string; to: string; granularity: string };
  summary: {
    total: number;
    byType: Record<string, number>;
    byStatus: Record<string, number>;
    incoming: DashboardTypeSummary;
    outgoing: DashboardTypeSummary;
  };
  dispositions: {
    received: DashboardDispositionSummary;
    sent: DashboardDispositionSummary;
    pendingReceived: DashboardPendingDisposition[];
  };
  recentDocuments: Array<ReportRecentDocument & { updatedAt: string }>;
  recentActivity: DashboardRecentActivity[];
  trends: DashboardTrendBucket[];
  admin: DashboardAdminSummary | null;
}

export interface AppSettings {
  appName: string;
  tagline: string;
  description: string;
  logoUrl: string | null;
  primaryColor: string;
  supportEmail: string | null;
  supportPhone: string | null;
  websiteUrl: string | null;
  updatedAt: string | null;
}

export type UpdateAppSettingsInput = Partial<
  Omit<AppSettings, 'updatedAt'>
>;

export interface StorageLastSync {
  syncedAt: string;
  compared: number;
  updated: number;
  missingInDrive: number;
  orphanedInDrive: number;
  stalePending: number;
}

export interface StorageSettings {
  warning: number;
  critical: number;
  updatedAt: string | null;
  lastSync: StorageLastSync | null;
}

export interface UpdateStorageSettingsInput {
  warning?: number;
  critical?: number;
}

export type ThemeValue = 'light' | 'dark' | 'system';
export type LocaleValue = 'id' | 'en';
export type DensityValue = 'comfortable' | 'compact';

export interface UserPreferences {
  theme: ThemeValue;
  locale: LocaleValue;
  density: DensityValue;
  inAppNotifications: boolean;
  notifyDispositionReceived: boolean;
  notifyDispositionUpdated: boolean;
  notifyDocumentShared: boolean;
  notifySystemNotice: boolean;
  updatedAt: string | null;
}

export type UpdatePreferencesInput = Partial<Omit<UserPreferences, 'updatedAt'>>;

export interface DriveUsageSummary {
  totalBytes: string | null;
  usedBytes: string | null;
  remainingBytes: string | null;
  usedPercent: number | null;
  status: 'OK' | 'WARNING' | 'CRITICAL' | 'UNKNOWN';
}

export interface DriveMonitoringReport extends DriveStatus {
  thresholds: { warning: number; critical: number; updatedAt: string | null };
  lastSync: StorageLastSync | null;
  usage: DriveUsageSummary | null;
  files: DriveQuotaReport['files'] | null;
  checkedAt: string;
}