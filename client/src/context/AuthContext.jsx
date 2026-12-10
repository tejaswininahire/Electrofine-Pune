import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  fetchCsrfToken,
  fetchCurrentUser,
  loginRequest,
  logoutRequest,
} from '../api/auth.api';
import { getCsrfToken, setCsrfToken, setUnauthorizedHandler } from '../api/client';
import { AuthContext } from './authContextValue';

export function AuthProvider({ children }) {
  const [status, setStatus] = useState('loading'); // 'loading' | 'authenticated' | 'unauthenticated'
  const [user, setUser] = useState(null);

  const clearAuthState = useCallback(() => {
    setUser(null);
    setStatus('unauthenticated');
    setCsrfToken(null);
  }, []);

  const refreshSession = useCallback(async () => {
    setStatus('loading');
    try {
      // 1. Bootstrap CSRF token & session cookie first
      await fetchCsrfToken();

      // 2. Check current authenticated session via /api/auth/me
      const meRes = await fetchCurrentUser();
      if (meRes.ok && meRes.data?.user) {
        setUser(meRes.data.user);
        setStatus('authenticated');
      } else {
        setUser(null);
        setStatus('unauthenticated');
        if (meRes.status === 401 || meRes.status === 403) {
          setCsrfToken(null);
          await fetchCsrfToken();
        }
      }
    } catch {
      setUser(null);
      setStatus('unauthenticated');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    setUnauthorizedHandler(() => {
      clearAuthState();
      fetchCsrfToken().catch(() => {});
    });

    async function initSession() {
      try {
        await fetchCsrfToken();
        const meRes = await fetchCurrentUser();
        if (cancelled) return;
        if (meRes.ok && meRes.data?.user) {
          setUser(meRes.data.user);
          setStatus('authenticated');
        } else {
          setUser(null);
          setStatus('unauthenticated');
          if (meRes.status === 401 || meRes.status === 403) {
            setCsrfToken(null);
            await fetchCsrfToken();
          }
        }
      } catch {
        if (!cancelled) {
          setUser(null);
          setStatus('unauthenticated');
        }
      }
    }

    initSession();

    return () => {
      cancelled = true;
      setUnauthorizedHandler(null);
    };
  }, [clearAuthState]);

  const login = useCallback(async (email, password) => {
    // Ensure a CSRF token is present in memory before submitting login
    if (!getCsrfToken()) {
      await fetchCsrfToken();
    }

    const res = await loginRequest(email, password);
    if (res.ok && res.data?.user) {
      setUser(res.data.user);
      setStatus('authenticated');
      return { ok: true, user: res.data.user };
    }

    return {
      ok: false,
      status: res.status,
      message: res.data?.message || 'Unable to sign in. Please try again.',
    };
  }, []);

  const logout = useCallback(async () => {
    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }
      await logoutRequest();
    } catch {
      // Even if session already expired, clear local auth state safely
    } finally {
      clearAuthState();
      await fetchCsrfToken().catch(() => {});
    }
  }, [clearAuthState]);

  const handlePasswordChanged = useCallback(async () => {
    clearAuthState();
    await fetchCsrfToken().catch(() => {});
  }, [clearAuthState]);

  const updateUser = useCallback((nextUser) => {
    if (nextUser) {
      setUser(nextUser);
    }
  }, []);

  const value = useMemo(
    () => ({
      status,
      user,
      isLoading: status === 'loading',
      isAuthenticated: status === 'authenticated' && Boolean(user),
      login,
      logout,
      refreshSession,
      handlePasswordChanged,
      updateUser,
    }),
    [status, user, login, logout, refreshSession, handlePasswordChanged, updateUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
