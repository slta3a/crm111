'use client';

/**
 * Minimal data hook: { data, loading, error, reload }.
 * `path === null` skips fetching (used for conditional loads).
 */
import { useCallback, useEffect, useState } from 'react';
import { apiGet, errCode } from './api';

export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(path !== null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (path === null) return;
    setLoading(true);
    setError(null);
    try {
      setData(await apiGet<T>(path));
    } catch (e) {
      setError(errCode(e));
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void load();
  }, [load]);

  return { data, loading, loadingOrRefetching: loading && data !== null, error, reload: load };
}
