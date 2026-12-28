'use client';

/**
 * Session context — mirrors GET /v1/auth/me.
 * `can()` is a UX convenience ONLY; the API enforces real permissions.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiGet, apiPost } from './api';
import type { SessionInfo } from './types';

interface SessionApi {
  me: SessionInfo | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  can: (permission: string) => boolean;
}

const SessionContext = createContext<SessionApi | null>(null);

export function useSession(): SessionApi {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used within <SessionProvider>');
  return ctx;
}

export function SessionProvider({
  locale,
  children,
}: {
  locale: 'ar' | 'en';
  children: ReactNode;
}) {
  const [me, setMe] = useState<SessionInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await apiGet<SessionInfo>('/auth/me');
      setMe(data);
      setError(null);
    } catch {
      setError('SESSION_ERROR');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    try {
      await apiPost('/auth/logout');
    } finally {
      window.location.assign(`/${locale}/login`);
    }
  }, [locale]);

  const can = useCallback(
    (permission: string) => Boolean(me?.permissions?.includes(permission)),
    [me],
  );

  const value = useMemo(
    () => ({ me, loading, error, refresh, logout, can }),
    [me, loading, error, refresh, logout, can],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
