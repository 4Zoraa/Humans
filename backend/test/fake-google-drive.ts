import {
  DriveApiError,
  DriveDownloadResult,
  DriveFileRef,
  DriveQuota,
  DriveTokenSet,
  DriveUploadInput,
  DriveUploadResult,
  DriveUserInfo,
} from '../src/storage/google-drive.client';

interface FakeDriveFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  trashed: boolean;
  appProperties?: Record<string, string>;
}

/**
 * In-memory GoogleDriveApi double used by the Drive e2e suite.
 * Mirrors the real client's public surface; never touches the network.
 */
export class FakeGoogleDriveApi {
  configured = true;
  failUpload: DriveApiError | null = null;
  failQuota: DriveApiError | null = null;
  trashedIds: string[] = [];
  exchangeCalls = 0;
  lastAuthUrlState: string | undefined;

  private files = new Map<string, FakeDriveFile>();
  private folderId = 'fake-folder-1';
  private fileSeq = 0;

  private quota: DriveQuota = {
    limit: '15000000000',
    usage: '12345',
    usageInDrive: '12000',
    usageInDriveTrash: '345',
  };

  isConfigured(): boolean {
    return this.configured;
  }

  buildAuthUrl(state: string): string {
    this.lastAuthUrlState = state;
    return `https://accounts.google.com/o/oauth2/v2/auth?state=${encodeURIComponent(state)}`;
  }

  async exchangeCode(code: string): Promise<DriveTokenSet> {
    this.exchangeCalls += 1;
    if (code !== 'valid-code') {
      throw new DriveApiError(400, 'invalid_grant', 'Invalid code');
    }
    return {
      accessToken: 'fake-access-token',
      refreshToken: 'fake-refresh-token',
      expiresIn: 3600,
      scope: 'https://www.googleapis.com/auth/drive.file openid email',
      tokenType: 'Bearer',
    };
  }

  async refreshAccessToken(): Promise<DriveTokenSet> {
    return { accessToken: 'fake-refreshed-access-token', expiresIn: 3600 };
  }

  async fetchUserInfo(): Promise<DriveUserInfo> {
    return { sub: 'fake-google-sub', email: 'manager@example.com' };
  }

  async ensureFolder(_accessToken: string, existing?: string | null): Promise<string> {
    return existing ?? this.folderId;
  }

  async uploadFile(
    _accessToken: string,
    input: DriveUploadInput,
  ): Promise<DriveUploadResult> {
    if (this.failUpload) throw this.failUpload;
    const id = `fake-drive-file-${++this.fileSeq}`;
    this.files.set(id, {
      id,
      name: input.name,
      mimeType: input.mimeType,
      size: input.content.length,
      trashed: false,
      appProperties: input.appProperties,
    });
    return {
      id,
      name: input.name,
      mimeType: input.mimeType,
      size: String(input.content.length),
    };
  }

  async downloadFile(_accessToken: string, fileId: string): Promise<DriveDownloadResult> {
    const file = this.files.get(fileId);
    if (!file || file.trashed) {
      throw new DriveApiError(404, 'notFound', 'File not found');
    }
    return {
      content: Buffer.from(`content-of-${fileId}`),
      mimeType: file.mimeType,
    };
  }

  async getFileMetadata(
    _accessToken: string,
    fileId: string,
  ): Promise<DriveFileRef | null> {
    const file = this.files.get(fileId);
    if (!file) return null;
    return {
      id: file.id,
      name: file.name,
      mimeType: file.mimeType,
      size: file.size,
      trashed: file.trashed,
      appProperties: file.appProperties,
    };
  }

  async listFolderFiles(_accessToken: string, _folderId: string): Promise<DriveFileRef[]> {
    return [...this.files.values()]
      .filter((file) => !file.trashed)
      .map((file) => ({
        id: file.id,
        name: file.name,
        mimeType: file.mimeType,
        size: file.size,
        trashed: file.trashed,
        appProperties: file.appProperties,
      }));
  }

  async trashFile(_accessToken: string, fileId: string): Promise<void> {
    const file = this.files.get(fileId);
    if (file) file.trashed = true;
    this.trashedIds.push(fileId);
  }

  async getQuota(_accessToken: string): Promise<DriveQuota> {
    if (this.failQuota) throw this.failQuota;
    return this.quota;
  }

  // --- test helpers -------------------------------------------------------

  seedFile(overrides: Partial<FakeDriveFile> & { id: string }): void {
    this.files.set(overrides.id, {
      name: 'seeded.txt',
      mimeType: 'text/plain',
      size: 10,
      trashed: false,
      ...overrides,
    });
  }

  removeFile(fileId: string): void {
    this.files.delete(fileId);
  }

  setQuota(quota: DriveQuota): void {
    this.quota = quota;
  }

  reset(): void {
    this.configured = true;
    this.failUpload = null;
    this.failQuota = null;
    this.trashedIds = [];
    this.exchangeCalls = 0;
    this.lastAuthUrlState = undefined;
    this.files.clear();
    this.fileSeq = 0;
    this.folderId = 'fake-folder-1';
    this.quota = {
      limit: '15000000000',
      usage: '12345',
      usageInDrive: '12000',
      usageInDriveTrash: '345',
    };
  }
}
