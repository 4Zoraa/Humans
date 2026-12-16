import { ApiErrorResponse, AuthSessionResponse } from '@/types';
import {
  createTimedSignal,
  resolveTimeoutMs,
  type TimedSignal,
  type TimeoutKind,
} from './request-timeout';

// In production builds, never fall back to localhost (that would make every
// user's browser call itself). Default to the same-origin API path, which the
// deployment reverse-proxy must route to the backend; VITE_API_URL overrides.
export const API_BASE_URL: string =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.PROD ? '/api/v1' : 'http://localhost:3000/api/v1');

const REFRESH_PATH = '/auth/refresh';

export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

let accessToken: string | null = null;
let refreshInFlight: Promise<AuthSessionResponse | null> | null = null;
let sessionInvalidatedHandler: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setSessionInvalidatedHandler(handler: (() => void) | null): void {
  sessionInvalidatedHandler = handler;
}

export function readCookie(name: string): string | null {
  const match = document.cookie
    .split('; ')
    .find((part) => part.startsWith(`${name}=`));
  if (!match) return null;
  return decodeURIComponent(match.slice(name.length + 1));
}

function parseErrorBody(status: number, body: unknown): ApiError {
  if (body && typeof body === 'object') {
    const err = body as ApiErrorResponse;
    const rawMessage = err.message;
    const message = Array.isArray(rawMessage)
      ? rawMessage.join(' ')
      : typeof rawMessage === 'string'
        ? rawMessage
        : 'Request failed';
    return new ApiError(status, err.code || 'REQUEST_FAILED', message);
  }
  return new ApiError(status, 'REQUEST_FAILED', `Request failed with status ${status}`);
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  /** Attach the bearer access token (default true). */
  auth?: boolean;
  /** Attach the X-CSRF-Token header from the readable cookie (default: true for non-GET). */
  csrf?: boolean;
  /** Return the raw Blob instead of parsed JSON (used for file downloads). */
  responseType?: 'json' | 'blob';
  /** Caller cancellation signal; preserved alongside the internal timeout. */
  signal?: AbortSignal;
  /** Explicit timeout override in ms (upload/download/health budgets otherwise). */
  timeoutMs?: number;
}

function safeJsonParse(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: string }).name === 'AbortError'
  );
}

function toTransportError(error: unknown, control: TimedSignal): ApiError {
  if (control.timedOut()) {
    return new ApiError(0, 'REQUEST_TIMEOUT', 'Request timed out');
  }
  if (control.cancelled() || isAbortError(error)) {
    return new ApiError(0, 'REQUEST_CANCELLED', 'Request cancelled');
  }
  return new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server');
}

async function request<T>(
  path: string,
  options: RequestOptions = {},
  bearerToken: string | null,
): Promise<T> {
  if (options.signal?.aborted) {
    throw new ApiError(0, 'REQUEST_CANCELLED', 'Request cancelled');
  }

  const method = options.method ?? 'GET';
  const headers: Record<string, string> = { ...options.headers };

  const isFormData =
    typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (options.body !== undefined && !isFormData) {
    headers['Content-Type'] = 'application/json';
  }

  const withCsrf = options.csrf ?? method !== 'GET';
  if (withCsrf) {
    const csrf = readCookie('humans_csrf');
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }

  if (options.auth !== false && bearerToken) {
    headers['Authorization'] = `Bearer ${bearerToken}`;
  }

  const timeoutKind: TimeoutKind = isFormData
    ? 'upload'
    : options.responseType === 'blob'
      ? 'download'
      : 'api';
  const control = createTimedSignal(
    resolveTimeoutMs(timeoutKind, options.timeoutMs),
    options.signal,
  );

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      credentials: 'include',
      signal: control.signal,
      body:
        options.body === undefined
          ? undefined
          : isFormData
            ? (options.body as FormData)
            : JSON.stringify(options.body),
    });

    if (response.status === 204) {
      return undefined as T;
    }

    if (options.responseType === 'blob') {
      if (!response.ok) {
        const errorPayload = safeJsonParse(await response.text());
        throw parseErrorBody(response.status, errorPayload);
      }
      return (await response.blob()) as T;
    }

    const payload = safeJsonParse(await response.text());

    if (!response.ok) {
      throw parseErrorBody(response.status, payload);
    }

    return payload as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw toTransportError(error, control);
  } finally {
    control.cleanup();
  }
}

/**
 * Rotates the refresh cookie and obtains a new access token.
 * Serialized so concurrent 401s never trigger parallel refreshes
 * (a parallel refresh would reuse a consumed token and revoke the family).
 */
export function refreshSession(): Promise<AuthSessionResponse | null> {
  if (refreshInFlight) return refreshInFlight;

  const run = (async (): Promise<AuthSessionResponse | null> => {
    try {
      // The refresh cookie is HttpOnly and invisible to JS; the readable CSRF
      // cookie is always set/cleared together with it, so it is the reliable
      // client-side signal that a session cookie may exist.
      if (!readCookie('humans_csrf')) {
        setAccessToken(null);
        return null;
      }
      const session = await request<AuthSessionResponse>(
        REFRESH_PATH,
        { method: 'POST', auth: false, csrf: true },
        null,
      );
      setAccessToken(session.accessToken);
      return session;
    } catch (err) {
      if (err instanceof ApiError && err.statusCode === 0) {
        // Network failure: keep existing state, do not treat as logged out.
        return null;
      }
      setAccessToken(null);
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  refreshInFlight = run;
  return run;
}

/**
 * Authenticated request with a single automatic refresh-and-retry on 401.
 */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  try {
    return await request<T>(path, options, accessToken);
  } catch (err) {
    const unauthorized = err instanceof ApiError && err.statusCode === 401;
    if (!unauthorized || options.auth === false) throw err;

    const session = await refreshSession();
    if (!session) {
      sessionInvalidatedHandler?.();
      throw err;
    }

    try {
      return await request<T>(path, options, session.accessToken);
    } catch (retryErr) {
      const stillUnauthorized =
        retryErr instanceof ApiError && retryErr.statusCode === 401;
      if (stillUnauthorized) sessionInvalidatedHandler?.();
      throw retryErr;
    }
  }
}

const CODE_MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: 'Username atau password salah.',
  USERNAME_TAKEN: 'Username sudah terdaftar. Gunakan username lain.',
  PASSWORD_MISMATCH: 'Konfirmasi password tidak cocok.',
  RATE_LIMITED: 'Terlalu banyak percobaan. Silakan coba lagi nanti.',
  UNAUTHENTICATED: 'Sesi Anda telah berakhir. Silakan masuk kembali.',
  FORBIDDEN: 'Anda tidak memiliki akses untuk melakukan aksi ini.',
  NOT_FOUND: 'Data tidak ditemukan.',
  NETWORK_ERROR: 'Tidak dapat terhubung ke server. Periksa koneksi Anda.',
  REQUEST_TIMEOUT: 'Permintaan melebihi batas waktu. Silakan coba lagi.',
  REQUEST_CANCELLED: 'Permintaan dibatalkan.',
  SETUP_ALREADY_COMPLETED: 'Setup admin sudah pernah dilakukan.',
  INVALID_RESET_TOKEN: 'Token reset tidak valid atau sudah kedaluwarsa.',
  CANNOT_MODIFY_SELF: 'Anda tidak dapat mengubah atau menghapus akun sendiri.',
  LAST_ADMIN_PROTECTED: 'Minimal satu administrator aktif harus tersisa.',
  MAIN_PROFILE_EXISTS: 'Profil organisasi utama sudah ada.',
  ACCOUNT_ALREADY_DELETED: 'Akun tersebut sudah dihapus.',
  DRIVE_NOT_CONFIGURED: 'Integrasi Google Drive belum dikonfigurasi di server.',
  DRIVE_NOT_CONNECTED: 'Google Drive belum terhubung. Hubungkan akun di halaman Pengaturan.',
  DRIVE_OAUTH_FAILED: 'Autentikasi Google gagal. Silakan coba lagi.',
  DRIVE_OAUTH_STATE_INVALID: 'Sesi autentikasi tidak valid. Silakan mulai ulang.',
  DRIVE_TOKEN_REFRESH_FAILED: 'Sesi Google Drive kedaluwarsa. Hubungkan ulang akun.',
  DRIVE_UPLOAD_FAILED: 'Unggahan ke Google Drive gagal. Silakan coba lagi.',
  DRIVE_DOWNLOAD_FAILED: 'Pengunduhan dari Google Drive gagal. Silakan coba lagi.',
  DRIVE_QUOTA_EXCEEDED: 'Kuota penyimpanan Google Drive penuh.',
  DRIVE_RATE_LIMITED: 'Permintaan ke Google terlalu banyak. Coba lagi nanti.',
  DRIVE_API_ERROR: 'Layanan Google Drive sedang bermasalah. Coba lagi nanti.',
  DRIVE_FILE_MISSING: 'File tidak tersedia di Google Drive.',
  FILE_TOO_LARGE: 'Ukuran file melebihi batas yang diizinkan.',
  FILE_REQUIRED: 'Pilih file terlebih dahulu.',
  IMPORT_INVALID_FILE: 'File Excel tidak valid atau header tidak dikenali.',
  IMPORT_TOO_MANY_ROWS: 'Jumlah baris melebihi batas maksimum 1000 baris.',
  IMPORT_ALREADY_COMMITTED: 'Job impor ini sudah diproses sebelumnya.',
  EXPORT_NOT_READY: 'Ekspor belum selesai diproses.',
  REPORT_INVALID_RANGE: 'Rentang tanggal tidak valid. Pastikan tanggal awal sebelum tanggal akhir.',
};

export function formatApiError(err: unknown, fallback = 'Terjadi kesalahan. Silakan coba lagi.'): string {
  if (err instanceof ApiError) {
    if (err.code === 'VALIDATION_ERROR') {
      return err.message || fallback;
    }
    return CODE_MESSAGES[err.code] ?? err.message ?? fallback;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}
