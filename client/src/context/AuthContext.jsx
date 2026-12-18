import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  fetchCsrfToken,
  fetchCurrentUser,
  loginRequest,
  logoutRequest,
} from '../api/auth.api';
import { getCsrfToken, setCsrfToken, setUnauthorizedHandler } from '../api/client';
import { AuthContext } from './authContextValue';

// Deduplicates concurrent StrictMode mount checks so only one /auth/me + /auth/csrf runs
let inFlightSessionCheck = null;

function resolveSessionState() {
  if (inFlightSessionCheck) {
    return inFlightSessionCheck;
  }

  inFlightSessionCheck = (async () => {
    // Check /api/auth/me first; when authenticated it also returns the active CSRF token.
    const meRes = await fetchCurrentUser();
    if (meRes.ok && meRes.data?.user) {
      return { authenticated: true, user: meRes.data.user };
    }

    if (meRes.status === 403) {
      setCsrfToken(null);
    }

    if (!getCsrfToken() || meRes.status === 403) {
      await fetchCsrfToken().catch(() => {});
    }

    return { authenticated: false, user: null };
  })().finally(() => {
    inFlightSessionCheck = null;
  });

  return inFlightSessionCheck;
}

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
      const result = await resolveSessionState();
      if (result.authenticated && result.user) {
        setUser(result.user);
        setStatus('authenticated');
      } else {
        setUser(null);
        setStatus('unauthenticated');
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
        const result = await resolveSessionState();
        if (cancelled) return;
        if (result.authenticated && result.user) {
          setUser(result.user);
          setStatus('authenticated');
        } else {
          setUser(null);
          setStatus('unauthenticated');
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

    // If CSRF token was stale (e.g. session expired or server restarted), refresh it for the next attempt
    if (res.status === 403 && !res.data?.code) {
      setCsrfToken(null);
      await fetchCsrfToken().catch(() => {});
    }

    const fallbackMessage =
      res.status === 429
        ? 'Too many failed login attempts. Please wait 15 minutes and try again.'
        : 'Unable to sign in. Please try again.';

    return {
      ok: false,
      status: res.status,
      code: res.data?.code || null,
      verification_options: res.data?.verification_options || null,
      mobile_verification: res.data?.mobile_verification || null,
      message: res.data?.message || fallbackMessage,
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
