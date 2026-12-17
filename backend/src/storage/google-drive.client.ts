import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Minimal Google OAuth 2.0 + Drive REST v3 client built on Node's global fetch.
 * No SDK dependency: every call is a plain HTTPS request against Google's
 * public endpoints, and every failure is normalized into DriveApiError so the
 * service layer can map it onto stable API error codes.
 *
 * The whole class is swapped for an in-memory fake in e2e tests via Nest
 * provider override — no test ever touches the network.
 */

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v2/userinfo';
const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';
const DRIVE_ABOUT_URL = 'https://www.googleapis.com/drive/v3/about';

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'openid',
  'email',
].join(' ');

const APP_FOLDER_NAME = 'Humans Documents';
const REQUEST_TIMEOUT_MS = 30_000;
const TRANSFER_TIMEOUT_MS = 120_000;

export interface DriveTokenSet {
  accessToken: string;
  refreshToken?: string;
  expiresIn?: number;
  scope?: string;
  tokenType?: string;
}

export interface DriveUserInfo {
  sub: string;
  email?: string;
}

export interface DriveFileRef {
  id: string;
  name: string;
  mimeType: string;
  size?: number;
  modifiedTime?: string;
  trashed?: boolean;
  appProperties?: Record<string, string>;
}

export interface DriveQuota {
  limit?: string;
  usage?: string;
  usageInDrive?: string;
  usageInDriveTrash?: string;
}

export interface DriveUploadInput {
  name: string;
  mimeType: string;
  parents: string[];
  appProperties?: Record<string, string>;
  content: Buffer;
}

export interface DriveUploadResult {
  id: string;
  name: string;
  mimeType: string;
  size: string;
}

export interface DriveDownloadResult {
  content: Buffer;
  mimeType: string;
}

/** Normalized Google API failure; reason mirrors Google's `error.reason`. */
export class DriveApiError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
    message: string,
  ) {
    super(message);
    this.name = 'DriveApiError';
  }
}

interface GoogleErrorBody {
  error?: {
    code?: number;
    status?: string;
    message?: string;
    errors?: Array<{ reason?: string }>;
  };
}

@Injectable()
export class GoogleDriveApi {
  private readonly logger = new Logger(GoogleDriveApi.name);

  constructor(private readonly config: ConfigService) {}

  private get clientId(): string {
    return this.config.get<string>('google.clientId') ?? '';
  }

  private get clientSecret(): string {
    return this.config.get<string>('google.clientSecret') ?? '';
  }

  private get redirectUri(): string {
    return this.config.get<string>('google.redirectUri') ?? '';
  }

  isConfigured(): boolean {
    return Boolean(this.clientId && this.clientSecret && this.redirectUri);
  }

  buildAuthUrl(state: string): string {
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: DRIVE_SCOPES,
      access_type: 'offline',
      prompt: 'consent',
      state,
    });
    return `${AUTH_ENDPOINT}?${params.toString()}`;
  }

  async exchangeCode(code: string): Promise<DriveTokenSet> {
    const body = new URLSearchParams({
      code,
      client_id: this.clientId,
      client_secret: this.clientSecret,
      redirect_uri: this.redirectUri,
      grant_type: 'authorization_code',
    });
    return this.postTokenRequest(body, 'token exchange');
  }

  async refreshAccessToken(refreshToken: string): Promise<DriveTokenSet> {
    const body = new URLSearchParams({
      refresh_token: refreshToken,
      client_id: this.clientId,
      client_secret: this.clientSecret,
      grant_type: 'refresh_token',
    });
    return this.postTokenRequest(body, 'token refresh');
  }

  async fetchUserInfo(accessToken: string): Promise<DriveUserInfo> {
    const response = await this.fetchWithTimeout(
      USERINFO_ENDPOINT,
      { headers: { Authorization: `Bearer ${accessToken}` } },
      REQUEST_TIMEOUT_MS,
    );
    if (!response.ok) {
      throw await this.toApiError(response, 'userinfo', 'DRIVE_API_ERROR');
    }
    const profile = (await response.json()) as { sub?: string; email?: string };
    return { sub: profile.sub ?? '', email: profile.email };
  }

  /** Returns the app folder id, creating it once and reusing it afterwards. */
  async ensureFolder(accessToken: string, existingFolderId?: string | null): Promise<string> {
    if (existingFolderId) {
      const existing = await this.getFileMetadata(accessToken, existingFolderId);
      if (existing && !existing.trashed) return existingFolderId;
    }
    const query = encodeURIComponent(
      `name = '${APP_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    );
    const response = await this.fetchWithTimeout(
      `${DRIVE_FILES_URL}?q=${query}&fields=files(id,name)&pageSize=1`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
      REQUEST_TIMEOUT_MS,
    );
    if (!response.ok) {
      throw await this.toApiError(response, 'folder lookup', 'DRIVE_API_ERROR');
    }
    const body = (await response.json()) as { files?: Array<{ id: string }> };
    const found = body.files?.[0]?.id;
    if (found) return found;

    const createResponse = await this.fetchWithTimeout(
      DRIVE_FILES_URL,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: APP_FOLDER_NAME,
          mimeType: 'application/vnd.google-apps.folder',
        }),
      },
      REQUEST_TIMEOUT_MS,
    );
    if (!createResponse.ok) {
      throw await this.toApiError(createResponse, 'folder create', 'DRIVE_API_ERROR');
    }
    const created = (await createResponse.json()) as { id: string };
    return created.id;
  }

  async uploadFile(accessToken: string, input: DriveUploadInput): Promise<DriveUploadResult> {
    const metadata = {
      name: input.name,
      mimeType: input.mimeType,
      parents: input.parents,
      appProperties: input.appProperties,
    };
    const boundary = `humans_boundary_${Date.now()}`;
    const multipart = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
          metadata,
        )}\r\n`,
        'utf8',
      ),
      Buffer.from(
        `--${boundary}\r\nContent-Type: ${input.mimeType}\r\n\r\n`,
        'utf8',
      ),
      input.content,
      Buffer.from(`\r\n--${boundary}--`, 'utf8'),
    ]);

    const response = await this.fetchWithTimeout(
      `${DRIVE_UPLOAD_URL}?uploadType=multipart&fields=id,name,mimeType,size`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipart,
      },
      TRANSFER_TIMEOUT_MS,
    );
    if (!response.ok) {
      throw await this.toApiError(response, 'upload', 'DRIVE_UPLOAD_FAILED');
    }
    const body = (await response.json()) as {
      id: string;
      name: string;
      mimeType: string;
      size?: string;
    };
    return {
      id: body.id,
      name: body.name,
      mimeType: body.mimeType,
      size: body.size ?? String(input.content.length),
    };
  }

  async downloadFile(accessToken: string, fileId: string): Promise<DriveDownloadResult> {
    const response = await this.fetchWithTimeout(
      `${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}?alt=media`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
      TRANSFER_TIMEOUT_MS,
    );
    if (!response.ok) {
      throw await this.toApiError(response, 'download', 'DRIVE_DOWNLOAD_FAILED');
    }
    const mimeType = response.headers.get('content-type') ?? 'application/octet-stream';
    const content = Buffer.from(await response.arrayBuffer());
    return { content, mimeType };
  }

  async getFileMetadata(accessToken: string, fileId: string): Promise<DriveFileRef | null> {
    const response = await this.fetchWithTimeout(
      `${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,modifiedTime,trashed,appProperties`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
      REQUEST_TIMEOUT_MS,
    );
    if (response.status === 404) return null;
    if (!response.ok) {
      throw await this.toApiError(response, 'file metadata', 'DRIVE_API_ERROR');
    }
    return (await response.json()) as DriveFileRef;
  }

  async listFolderFiles(
    accessToken: string,
    folderId: string,
  ): Promise<DriveFileRef[]> {
    const files: DriveFileRef[] = [];
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({
        q: `'${folderId}' in parents and trashed = false`,
        fields: 'nextPageToken,files(id,name,mimeType,size,modifiedTime,trashed,appProperties)',
        pageSize: '1000',
      });
      if (pageToken) params.set('pageToken', pageToken);
      const response = await this.fetchWithTimeout(
        `${DRIVE_FILES_URL}?${params.toString()}`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
        REQUEST_TIMEOUT_MS,
      );
      if (!response.ok) {
        throw await this.toApiError(response, 'folder listing', 'DRIVE_API_ERROR');
      }
      const body = (await response.json()) as {
        files?: DriveFileRef[];
        nextPageToken?: string;
      };
      files.push(...(body.files ?? []));
      pageToken = body.nextPageToken;
    } while (pageToken);
    return files;
  }

  async trashFile(accessToken: string, fileId: string): Promise<void> {
    const response = await this.fetchWithTimeout(
      `${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}?fields=id,trashed`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ trashed: true }),
      },
      REQUEST_TIMEOUT_MS,
    );
    if (!response.ok) {
      throw await this.toApiError(response, 'trash', 'DRIVE_API_ERROR');
    }
  }

  async getQuota(accessToken: string): Promise<DriveQuota> {
    const response = await this.fetchWithTimeout(
      `${DRIVE_ABOUT_URL}?fields=storageQuota`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
      REQUEST_TIMEOUT_MS,
    );
    if (!response.ok) {
      throw await this.toApiError(response, 'quota', 'DRIVE_API_ERROR');
    }
    const body = (await response.json()) as { storageQuota?: DriveQuota };
    return body.storageQuota ?? {};
  }

  private async postTokenRequest(
    body: URLSearchParams,
    operation: string,
  ): Promise<DriveTokenSet> {
    let response: Response;
    try {
      response = await this.fetchWithTimeout(
        TOKEN_ENDPOINT,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString(),
        },
        REQUEST_TIMEOUT_MS,
      );
    } catch (error) {
      if (error instanceof DriveApiError) throw error;
      this.logger.warn(`Google ${operation} unreachable: ${(error as Error).message}`);
      throw new DriveApiError(503, 'network_error', `Google ${operation} unreachable`);
    }
    if (!response.ok) {
      throw await this.toApiError(response, operation, 'DRIVE_OAUTH_FAILED');
    }
    const payload = (await response.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
      token_type?: string;
    };
    if (!payload.access_token) {
      throw new DriveApiError(502, 'malformed_token_response', 'Google returned no access token');
    }
    return {
      accessToken: payload.access_token,
      refreshToken: payload.refresh_token,
      expiresIn: payload.expires_in,
      scope: payload.scope,
      tokenType: payload.token_type,
    };
  }

  private async fetchWithTimeout(
    url: string,
    init: RequestInit,
    timeoutMs: number,
  ): Promise<Response> {
    return fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  }

  private async toApiError(
    response: Response,
    operation: string,
    fallbackReason: string,
  ): Promise<DriveApiError> {
    let reason = fallbackReason;
    let message = `Google ${operation} failed with status ${response.status}`;
    try {
      const body = (await response.json()) as GoogleErrorBody;
      const googleError = body.error;
      if (googleError) {
        reason = googleError.errors?.[0]?.reason ?? googleError.status ?? fallbackReason;
        if (googleError.message) message = googleError.message;
      }
    } catch {
      // Non-JSON error body — keep the status-derived message.
    }
    this.logger.warn(`Google ${operation} error: status=${response.status} reason=${reason}`);
    return new DriveApiError(response.status, reason, message);
  }
}
