import { ApiErrorResponse, AuthSessionResponse } from '@/types';

export const API_BASE_URL: string =
  import.meta.env.VITE_API_URL || 'http://localhost:3000/api/v1';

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
}

async function request<T>(
  path: string,
  options: RequestOptions = {},
  bearerToken: string | null,
): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = { ...options.headers };

  if (options.body !== undefined) {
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

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      credentials: 'include',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server');
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    throw parseErrorBody(response.status, payload);
  }

  return payload as T;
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
  SETUP_ALREADY_COMPLETED: 'Setup admin sudah pernah dilakukan.',
  INVALID_RESET_TOKEN: 'Token reset tidak valid atau sudah kedaluwarsa.',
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
