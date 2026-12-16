import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchHealth } from './api';
import {
  ApiError,
  apiFetch,
  getAccessToken,
  setAccessToken,
  setSessionInvalidatedHandler,
} from './http';
import { DEFAULT_TIMEOUTS_MS, resolveTimeoutMs } from './request-timeout';

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    text: async () => JSON.stringify(body),
    blob: async () => new Blob([JSON.stringify(body)]),
  } as unknown as Response;
}

function abortError(): Error {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}

function abortablePending(init?: RequestInit): Promise<Response> {
  return new Promise<Response>((_resolve, reject) => {
    const signal = init?.signal;
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    signal?.addEventListener('abort', () => reject(abortError()), { once: true });
  });
}

const unauthorizedBody = {
  statusCode: 401,
  code: 'UNAUTHENTICATED',
  message: 'Session expired',
  timestamp: 't',
  path: '/x',
};

describe('http request timeouts and cancellation', () => {
  beforeEach(() => {
    setAccessToken(null);
    setSessionInvalidatedHandler(null);
    document.cookie = 'humans_csrf=; Max-Age=0; path=/';
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('resolves a successful request before the timeout', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiFetch<{ ok: boolean }>('/documents')).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reports REQUEST_TIMEOUT when the configured timeout expires', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_url, init) => abortablePending(init)));

    const promise = apiFetch('/documents', { timeoutMs: 1000 });
    const assertion = expect(promise).rejects.toMatchObject({
      name: 'ApiError',
      code: 'REQUEST_TIMEOUT',
      statusCode: 0,
    });
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it('reports REQUEST_CANCELLED for explicit caller cancellation', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_url, init) => abortablePending(init)));
    const controller = new AbortController();

    const promise = apiFetch('/documents', {
      signal: controller.signal,
      timeoutMs: 5000,
    });
    const assertion = expect(promise).rejects.toMatchObject({
      code: 'REQUEST_CANCELLED',
    });
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);
    await assertion;
  });

  it('short-circuits an already-aborted caller signal without fetching', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    controller.abort();

    await expect(
      apiFetch('/documents', { signal: controller.signal }),
    ).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('clears the timeout timer after successful completion', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ ok: true })));

    await apiFetch('/documents', { timeoutMs: 5000 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the timeout timer after cancellation', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_url, init) => abortablePending(init)));
    const controller = new AbortController();

    const promise = apiFetch('/documents', {
      signal: controller.signal,
      timeoutMs: 5000,
    });
    const assertion = expect(promise).rejects.toMatchObject({
      code: 'REQUEST_CANCELLED',
    });
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('removes the caller abort listener after completion', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ ok: true })));
    const external = new AbortController().signal;
    const removeSpy = vi.spyOn(external, 'removeEventListener');

    await apiFetch('/documents', { signal: external });
    expect(removeSpy).toHaveBeenCalledWith('abort', expect.any(Function));
  });

  it('keeps ordinary network failures as NETWORK_ERROR', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
    );

    await expect(apiFetch('/documents')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      statusCode: 0,
    });
  });
});

describe('authentication refresh regressions', () => {
  beforeEach(() => {
    setAccessToken(null);
    setSessionInvalidatedHandler(null);
    document.cookie = 'humans_csrf=csrf-token; path=/';
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('refreshes once on 401 and retries with the new access token', async () => {
    setAccessToken('old-token');
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/auth/refresh')) {
        return jsonResponse({ accessToken: 'new-token', csrfToken: 'c', user: { id: '1' } });
      }
      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (headers.Authorization === 'Bearer old-token') {
        return jsonResponse(unauthorizedBody, 401);
      }
      return jsonResponse({ ok: true });
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiFetch<{ ok: boolean }>('/documents')).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const retryInit = fetchMock.mock.calls[2][1] as RequestInit;
    expect((retryInit.headers as Record<string, string>).Authorization).toBe(
      'Bearer new-token',
    );
  });

  it('does not replay a request cancelled during refresh', async () => {
    setAccessToken('old-token');
    let resolveRefresh: (response: Response) => void = () => {};
    let firstDone = false;
    const fetchMock = vi.fn((url: string) => {
      if (String(url).endsWith('/auth/refresh')) {
        return new Promise<Response>((resolve) => {
          resolveRefresh = resolve;
        });
      }
      if (!firstDone) {
        firstDone = true;
        return Promise.resolve(jsonResponse(unauthorizedBody, 401));
      }
      return Promise.resolve(jsonResponse({ ok: true }));
    });
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    const promise = apiFetch('/documents', { signal: controller.signal });
    const assertion = expect(promise).rejects.toMatchObject({
      code: 'REQUEST_CANCELLED',
    });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    controller.abort();
    resolveRefresh(
      jsonResponse({ accessToken: 'new-token', csrfToken: 'c', user: { id: '1' } }),
    );
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not replay after a refresh timeout and bounds the refresh request', async () => {
    vi.useFakeTimers();
    setAccessToken('old-token');
    const captured: { signal?: AbortSignal } = {};
    let firstDone = false;
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (String(url).endsWith('/auth/refresh')) {
        captured.signal = init?.signal ?? undefined;
        return abortablePending(init);
      }
      if (!firstDone) {
        firstDone = true;
        return Promise.resolve(jsonResponse(unauthorizedBody, 401));
      }
      return Promise.resolve(jsonResponse({ ok: true }));
    });
    vi.stubGlobal('fetch', fetchMock);

    const promise = apiFetch('/documents');
    const assertion = expect(promise).rejects.toMatchObject({
      statusCode: 401,
      code: 'UNAUTHENTICATED',
    });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUTS_MS.api);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(captured.signal).toBeDefined();
    expect(captured.signal?.aborted).toBe(true);
  });

  it('keeps the access token on a network-style refresh timeout (no logout loop)', async () => {
    vi.useFakeTimers();
    setAccessToken('old-token');
    let firstDone = false;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (String(url).endsWith('/auth/refresh')) return abortablePending(init);
        if (!firstDone) {
          firstDone = true;
          return Promise.resolve(jsonResponse(unauthorizedBody, 401));
        }
        return Promise.resolve(jsonResponse({ ok: true }));
      }),
    );

    const promise = apiFetch('/documents');
    const assertion = expect(promise).rejects.toMatchObject({ statusCode: 401 });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUTS_MS.api);
    await assertion;
    expect(getAccessToken()).toBe('old-token');
  });
});

describe('timeout budget selection', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('uses the documented defaults', () => {
    expect(resolveTimeoutMs('api')).toBe(30_000);
    expect(resolveTimeoutMs('upload')).toBe(120_000);
    expect(resolveTimeoutMs('download')).toBe(120_000);
    expect(resolveTimeoutMs('health')).toBe(10_000);
    expect(DEFAULT_TIMEOUTS_MS).toEqual({
      api: 30_000,
      upload: 120_000,
      download: 120_000,
      health: 10_000,
    });
  });

  it('honors VITE_*_TIMEOUT_MS overrides and rejects invalid values', () => {
    vi.stubEnv('VITE_API_TIMEOUT_MS', '1234');
    expect(resolveTimeoutMs('api')).toBe(1234);
    for (const invalid of ['abc', '0', '-5', '']) {
      vi.stubEnv('VITE_API_TIMEOUT_MS', invalid);
      expect(resolveTimeoutMs('api')).toBe(30_000);
    }
    vi.stubEnv('VITE_API_TIMEOUT_MS', '1234');
    expect(resolveTimeoutMs('api', 9000)).toBe(9000);
    expect(resolveTimeoutMs('api', 0)).toBe(1234);
  });

  it('applies the upload budget to FormData requests', async () => {
    vi.useFakeTimers();
    vi.stubEnv('VITE_UPLOAD_TIMEOUT_MS', '500');
    vi.stubGlobal('fetch', vi.fn((_url, init) => abortablePending(init)));
    let settled = false;

    const promise = apiFetch('/documents/1/files', {
      method: 'POST',
      body: new FormData(),
    });
    void promise.catch(() => {
      settled = true;
    });
    const assertion = expect(promise).rejects.toMatchObject({
      code: 'REQUEST_TIMEOUT',
    });

    await vi.advanceTimersByTimeAsync(499);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await assertion;
  });

  it('applies the download budget to blob requests', async () => {
    vi.useFakeTimers();
    vi.stubEnv('VITE_DOWNLOAD_TIMEOUT_MS', '700');
    vi.stubGlobal('fetch', vi.fn((_url, init) => abortablePending(init)));

    const promise = apiFetch('/files/1/download', { responseType: 'blob' });
    const assertion = expect(promise).rejects.toMatchObject({
      code: 'REQUEST_TIMEOUT',
    });
    await vi.advanceTimersByTimeAsync(700);
    await assertion;
  });
});

describe('fetchHealth', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('parses the minimal public contract without auth headers', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ status: 'ok' }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchHealth()).resolves.toEqual({ status: 'ok' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain('/health');
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('uses the health timeout budget', async () => {
    vi.useFakeTimers();
    vi.stubEnv('VITE_HEALTH_TIMEOUT_MS', '400');
    vi.stubGlobal('fetch', vi.fn((_url, init) => abortablePending(init)));

    const promise = fetchHealth();
    const assertion = expect(promise).rejects.toMatchObject({
      code: 'REQUEST_TIMEOUT',
    });
    await vi.advanceTimersByTimeAsync(400);
    await assertion;
  });

  it('surfaces an unhealthy response as an ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ status: 'error' }, 503)),
    );

    const error = await fetchHealth().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).statusCode).toBe(503);
  });
});
