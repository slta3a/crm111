/**
 * Typed fetch wrapper for the main tenant API (docs/API.md).
 *
 * - Cookie session realm (`insent_at` / `insent_rt`).
 * - Every request sends `credentials: 'include'`.
 * - Every mutating request sends `X-Insent-Client: web` (CSRF).
 * - On 401 (excluding auth-stage endpoints) it calls POST /auth/refresh ONCE,
 *   retries the original request, and otherwise redirects to the login page.
 * - Errors are normalized to the API envelope codes:
 *   { statusCode, code, message, details? } -> ApiError { code, message, details }.
 */

const RAW_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
export const API_BASE = RAW_BASE.replace(/\/+$/, '').replace(/\/v1$/, '') + '/v1';

export class ApiError extends Error {
  code: string;
  status: number;
  details?: unknown;

  constructor(code: string, message: string, status = 0, details?: unknown) {
    super(message || code);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

/** Normalize any thrown value to an envelope code string. */
export function errCode(e: unknown): string {
  if (e instanceof ApiError) return e.code;
  if (e instanceof Error && e.message === 'Failed to fetch') return 'NETWORK_ERROR';
  return 'UNEXPECTED';
}

function isAuthStagePath(path: string): boolean {
  return (
    path === '/auth/login' ||
    path.startsWith('/auth/login/2fa') ||
    path.startsWith('/auth/password') ||
    path === '/auth/register' ||
    path === '/auth/refresh'
  );
}

function redirectToLogin(): void {
  if (typeof window === 'undefined') return;
  const seg = window.location.pathname.split('/')[1];
  const locale = seg === 'en' ? 'en' : 'ar';
  window.location.assign(`/${locale}/login`);
}

let refreshInFlight: Promise<boolean> | null = null;

function tryRefresh(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-Insent-Client': 'web' },
    })
      .then((r) => r.ok)
      .catch(() => false)
      .then((ok) => {
        refreshInFlight = null;
        return ok;
      });
  }
  return refreshInFlight;
}

async function toApiError(res: Response): Promise<ApiError> {
  let code = `HTTP_${res.status}`;
  let message = res.statusText || `HTTP ${res.status}`;
  let details: unknown;
  try {
    const body = (await res.json()) as Record<string, unknown>;
    if (typeof body.code === 'string') code = body.code;
    if (typeof body.message === 'string') message = body.message;
    if (body.details !== undefined) details = body.details;
  } catch {
    /* non-JSON body — keep HTTP code */
  }
  return new ApiError(code, message, res.status, details);
}

interface RequestOptions {
  json?: unknown;
  allowRefreshRetry?: boolean;
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  opts: RequestOptions = {},
): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  if (opts.json !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (method !== 'GET') {
    headers.set('X-Insent-Client', 'web');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    method,
    headers,
    credentials: 'include',
    body: opts.json !== undefined ? JSON.stringify(opts.json) : init.body,
  });

  if (res.status === 401 && opts.allowRefreshRetry !== false && !isAuthStagePath(path)) {
    const refreshed = await tryRefresh();
    if (refreshed) {
      return request<T>(path, init, { ...opts, allowRefreshRetry: false });
    }
    redirectToLogin();
    throw new ApiError('UNAUTHORIZED', 'Session expired', 401);
  }

  if (!res.ok) {
    throw await toApiError(res);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export function apiGet<T>(path: string): Promise<T> {
  return request<T>(path, { method: 'GET' });
}

export function apiPost<T = void>(path: string, json?: unknown): Promise<T> {
  return request<T>(path, { method: 'POST' }, { json });
}

export function apiPatch<T = void>(path: string, json?: unknown): Promise<T> {
  return request<T>(path, { method: 'PATCH' }, { json });
}

export function apiDelete<T = void>(path: string): Promise<T> {
  return request<T>(path, { method: 'DELETE' });
}

/** Multipart upload (CSV import, receipts, logos) with the same auth policy. */
export async function apiUpload<T>(path: string, field: string, file: File): Promise<T> {
  const doFetch = () => {
    const form = new FormData();
    form.append(field, file);
    return fetch(`${API_BASE}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-Insent-Client': 'web' },
      body: form,
    });
  };
  let res = await doFetch();
  if (res.status === 401 && !isAuthStagePath(path)) {
    const refreshed = await tryRefresh();
    if (refreshed) {
      res = await doFetch();
    } else {
      redirectToLogin();
      throw new ApiError('UNAUTHORIZED', 'Session expired', 401);
    }
  }
  if (!res.ok) throw await toApiError(res);
  return (await res.json()) as T;
}

/** File download (CSV export) — triggers a browser download. */
export async function apiDownload(path: string, filename: string): Promise<void> {
  let res = await fetch(`${API_BASE}${path}`, { credentials: 'include' });
  if (res.status === 401) {
    const refreshed = await tryRefresh();
    if (refreshed) {
      res = await fetch(`${API_BASE}${path}`, { credentials: 'include' });
    } else {
      redirectToLogin();
      throw new ApiError('UNAUTHORIZED', 'Session expired', 401);
    }
  }
  if (!res.ok) throw await toApiError(res);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
