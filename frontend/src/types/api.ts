export interface HealthStatusResponse {
  status: string;
  service: string;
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

export interface TemplateSummary {
  id: string;
  ownerId: string | null;
  name: string;
  description: string | null;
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

export interface AdminUserSummary {
  id: string;
  username: string;
  role: UserRole;
  accountStatus: AccountStatus;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}
