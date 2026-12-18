import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  completeCollectorPickup,
  fetchCollectorDashboard,
  fetchCollectorPickups,
  updateCollectorPickupStatus,
} from '../../api/collector.api';
import { fetchCsrfToken, fetchCurrentUser } from '../../api/auth.api';
import { getCsrfToken } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { CollectorContext } from './collectorContextValue';
import { getHtmlLangForLanguage, getLocaleForLanguage, translate } from './collectorI18n';
import {
  clearCollectorOfflineCache,
  getDefaultCollectorState,
  loadCollectorState,
  saveCollectorState,
} from './collectorStorage';

export function CollectorProvider({ children }) {
  const { user, logout, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const collectorId = user?.user_id;

  const [stored, setStored] = useState(() =>
    collectorId ? loadCollectorState(collectorId) : getDefaultCollectorState()
  );
  const [dashboardStats, setDashboardStats] = useState(
    () => stored.cachedDashboard?.stats || null
  );
  const [recentPickups, setRecentPickups] = useState(
    () => stored.cachedDashboard?.recent_pickups || []
  );
  const [pickups, setPickups] = useState(() => stored.cachedPickups?.pickups || []);
  const [pickupCounts, setPickupCounts] = useState(
    () => stored.cachedPickups?.counts || { all: 0, ready: 0, in_transit: 0, completed: 0 }
  );
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState('');
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [syncNotice, setSyncNotice] = useState('');
  const [emergencyOpen, setEmergencyOpen] = useState(false);

  const lastActivityRef = useRef(0);
  const [warningSecondsLeft, setWarningSecondsLeft] = useState(null);
  const inFlightRequestsRef = useRef(new Set());
  const storedRef = useRef(stored);

  useEffect(() => {
    storedRef.current = stored;
  }, [stored]);

  const persist = useCallback(
    (updater) => {
      setStored((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        if (collectorId) {
          saveCollectorState(collectorId, next);
        }
        return next;
      });
    },
    [collectorId]
  );

  useEffect(() => {
    const prevLang = document.documentElement.lang || 'en';
    document.documentElement.lang = getHtmlLangForLanguage(stored.language);
    return () => {
      document.documentElement.lang = prevLang;
    };
  }, [stored.language]);

  const t = useCallback(
    (key, vars) => translate(stored.language, key, vars),
    [stored.language]
  );

  const locale = useMemo(() => getLocaleForLanguage(stored.language), [stored.language]);

  const formatDate = useCallback(
    (value, withTime = true) => {
      if (!value) return '—';
      const date = value instanceof Date ? value : new Date(value);
      if (Number.isNaN(date.getTime())) return '—';
      return date.toLocaleString(locale, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
      });
    },
    [locale]
  );

  const formatNumber = useCallback(
    (value, maxDecimals = 2) => {
      const num = Number(value || 0);
      if (!Number.isFinite(num)) return '0';
      return num.toLocaleString(locale, { maximumFractionDigits: maxDecimals });
    },
    [locale]
  );

  const setLanguage = useCallback(
    (langCode) => {
      if (!['en', 'mr', 'hi'].includes(langCode)) return;
      persist((prev) => ({ ...prev, language: langCode }));
    },
    [persist]
  );

  const updatePreferences = useCallback(
    (patch) => {
      persist((prev) => ({ ...prev, ...patch }));
    },
    [persist]
  );

  const fetchAndApplyData = useCallback(async () => {
    if (!collectorId) return { ok: false };
    const [dashRes, listRes] = await Promise.all([
      fetchCollectorDashboard(),
      fetchCollectorPickups({ status: 'all', search: '' }),
    ]);

    let nextStats = storedRef.current.cachedDashboard?.stats || null;
    let nextRecent = storedRef.current.cachedDashboard?.recent_pickups || [];
    let nextPickups = storedRef.current.cachedPickups?.pickups || [];
    let nextCounts = storedRef.current.cachedPickups?.counts || {
      all: 0,
      ready: 0,
      in_transit: 0,
      completed: 0,
    };

    if (dashRes.ok && dashRes.data?.status === 'success') {
      nextStats = dashRes.data.stats || null;
      nextRecent = Array.isArray(dashRes.data.recent_pickups)
        ? dashRes.data.recent_pickups
        : [];
      setDashboardStats(nextStats);
      setRecentPickups(nextRecent);
    }

    if (listRes.ok && listRes.data?.status === 'success') {
      nextPickups = Array.isArray(listRes.data.pickups) ? listRes.data.pickups : [];
      nextCounts = listRes.data.counts || { all: 0, ready: 0, in_transit: 0, completed: 0 };
      setPickups(nextPickups);
      setPickupCounts(nextCounts);
    }

    if (dashRes.ok || listRes.ok) {
      setDataError('');
      persist((prev) => ({
        ...prev,
        cachedDashboard: dashRes.ok
          ? { stats: nextStats, recent_pickups: nextRecent }
          : prev.cachedDashboard,
        cachedPickups: listRes.ok
          ? { pickups: nextPickups, counts: nextCounts }
          : prev.cachedPickups,
        cachedAt: new Date().toISOString(),
      }));
      return { ok: true };
    }

    const msg =
      listRes.data?.message ||
      dashRes.data?.message ||
      translate(storedRef.current.language, 'dashboard.errorLoad');
    setDataError(msg);
    return { ok: false, message: msg };
  }, [collectorId, persist]);

  const refreshData = useCallback(
    async ({ silent = false } = {}) => {
      if (!collectorId) return { ok: false };
      if (!silent) setLoadingData(true);
      setDataError('');
      try {
        return await fetchAndApplyData();
      } catch {
        setDataError(translate(storedRef.current.language, 'dashboard.networkError'));
        return { ok: false };
      } finally {
        setLoadingData(false);
      }
    },
    [collectorId, fetchAndApplyData]
  );

  useEffect(() => {
    if (!isAuthenticated || !collectorId) return undefined;
    let cancelled = false;

    Promise.all([
      fetchCollectorDashboard(),
      fetchCollectorPickups({ status: 'all', search: '' }),
    ])
      .then(([dashRes, listRes]) => {
        if (cancelled) return;
        let nextStats = storedRef.current.cachedDashboard?.stats || null;
        let nextRecent = storedRef.current.cachedDashboard?.recent_pickups || [];
        let nextPickups = storedRef.current.cachedPickups?.pickups || [];
        let nextCounts = storedRef.current.cachedPickups?.counts || {
          all: 0,
          ready: 0,
          in_transit: 0,
          completed: 0,
        };

        if (dashRes.ok && dashRes.data?.status === 'success') {
          nextStats = dashRes.data.stats || null;
          nextRecent = Array.isArray(dashRes.data.recent_pickups)
            ? dashRes.data.recent_pickups
            : [];
          setDashboardStats(nextStats);
          setRecentPickups(nextRecent);
        }

        if (listRes.ok && listRes.data?.status === 'success') {
          nextPickups = Array.isArray(listRes.data.pickups) ? listRes.data.pickups : [];
          nextCounts = listRes.data.counts || { all: 0, ready: 0, in_transit: 0, completed: 0 };
          setPickups(nextPickups);
          setPickupCounts(nextCounts);
        }

        if (dashRes.ok || listRes.ok) {
          setDataError('');
          persist((prev) => ({
            ...prev,
            cachedDashboard: dashRes.ok
              ? { stats: nextStats, recent_pickups: nextRecent }
              : prev.cachedDashboard,
            cachedPickups: listRes.ok
              ? { pickups: nextPickups, counts: nextCounts }
              : prev.cachedPickups,
            cachedAt: new Date().toISOString(),
          }));
        } else {
          setDataError(
            listRes.data?.message ||
              dashRes.data?.message ||
              translate(storedRef.current.language, 'dashboard.errorLoad')
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDataError(translate(storedRef.current.language, 'dashboard.networkError'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingData(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, collectorId, persist]);

  const applyLocalPickupStatus = useCallback((requestId, nextStatus, extraPatch = {}) => {
    const updater = (list) =>
      list.map((item) =>
        Number(item.request_id) === Number(requestId)
          ? {
              ...item,
              status: nextStatus,
              ...(nextStatus === 'completed' && !item.completed_date
                ? { completed_date: new Date().toISOString() }
                : {}),
              ...extraPatch,
            }
          : item
      );
    setPickups(updater);
    setRecentPickups(updater);
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    const currentQueue = storedRef.current.syncQueue || [];
    if (syncingQueue || currentQueue.length === 0) return { synced: 0 };
    if (typeof navigator !== 'undefined' && !navigator.onLine) return { synced: 0 };

    setSyncingQueue(true);
    let syncedCount = 0;
    const remaining = [];

    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }
      for (let i = 0; i < currentQueue.length; i += 1) {
        const item = currentQueue[i];
        try {
          let currentStatus = String(item.baseStatus || '').toLowerCase();
          let ok = true;
          if (item.targetStatus === 'completed' && item.proofPayload?.photoDataUrl) {
            const compProofRes = await completeCollectorPickup(item.requestId, item.proofPayload);
            if (!compProofRes.ok) {
              if (compProofRes.status >= 500 || compProofRes.status === 0) {
                remaining.push(item);
              }
            } else {
              syncedCount += 1;
            }
          } else {
            if (
              item.targetStatus === 'completed' &&
              currentStatus !== 'in_transit' &&
              currentStatus !== 'completed'
            ) {
              const step1 = await updateCollectorPickupStatus(item.requestId, 'in_transit');
              ok = Boolean(step1.ok);
              if (ok) currentStatus = 'in_transit';
            }
            if (ok && currentStatus !== item.targetStatus) {
              const res = await updateCollectorPickupStatus(item.requestId, item.targetStatus);
              if (!res.ok) {
                if (res.status >= 500 || res.status === 0) {
                  remaining.push(item);
                }
              } else {
                syncedCount += 1;
              }
            } else if (ok) {
              syncedCount += 1;
            } else {
              remaining.push(item);
            }
          }
        } catch {
          remaining.push(...currentQueue.slice(i));
          break;
        }
      }

      persist((prev) => ({ ...prev, syncQueue: remaining }));
      if (syncedCount > 0) {
        setSyncNotice(t('greeting.syncedNotice'));
        await refreshData({ silent: true });
      }
      return { synced: syncedCount };
    } finally {
      setSyncingQueue(false);
    }
  }, [persist, refreshData, syncingQueue, t]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      syncOfflineQueue();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncOfflineQueue]);

  const updateFieldRecord = useCallback(
    (requestId, patch) => {
      const key = String(requestId);
      persist((prev) => ({
        ...prev,
        fieldRecords: {
          ...prev.fieldRecords,
          [key]: {
            ...(prev.fieldRecords?.[key] || {}),
            ...patch,
            updatedAt: new Date().toISOString(),
          },
        },
      }));
    },
    [persist]
  );

  const queueOfflineTransition = useCallback(
    (requestId, baseStatus, targetStatus, proofPayload = null) => {
      persist((prev) => {
        const filtered = (prev.syncQueue || []).filter(
          (q) => !(Number(q.requestId) === Number(requestId) && q.targetStatus === targetStatus)
        );
        return {
          ...prev,
          syncQueue: [
            ...filtered,
            {
              id: `${requestId}-${targetStatus}-${Date.now()}`,
              requestId: Number(requestId),
              baseStatus,
              targetStatus,
              proofPayload: proofPayload || null,
              queuedAt: new Date().toISOString(),
            },
          ],
        };
      });
    },
    [persist]
  );

  const performPickupAction = useCallback(
    async (pickup, actionType, proofPayload = null) => {
      const reqId = Number(pickup?.request_id);
      if (!reqId || inFlightRequestsRef.current.has(reqId)) {
        return { ok: false, duplicate: true };
      }

      inFlightRequestsRef.current.add(reqId);
      const currentBackendStatus = String(pickup?.status || 'assigned').toLowerCase();
      const nowIso = new Date().toISOString();

      try {
        if (actionType === 'accept') {
          updateFieldRecord(reqId, { stage: 'accepted', acceptedAt: nowIso });
          return { ok: true, localOnly: true };
        }

        if (actionType === 'reached') {
          updateFieldRecord(reqId, { stage: 'reached', reachedAt: nowIso });
          return { ok: true, localOnly: true };
        }

        if (actionType === 'collected') {
          updateFieldRecord(reqId, { stage: 'collected', collectedAt: nowIso });
          return { ok: true, localOnly: true };
        }

        if (actionType === 'delivered') {
          updateFieldRecord(reqId, { stage: 'delivered', deliveredAt: nowIso });
          return { ok: true, localOnly: true };
        }

        if (actionType === 'start_travel') {
          updateFieldRecord(reqId, { stage: 'travelling', startedAt: nowIso });
          if (currentBackendStatus === 'in_transit' || currentBackendStatus === 'completed') {
            return { ok: true };
          }
          if (!navigator.onLine) {
            queueOfflineTransition(reqId, currentBackendStatus, 'in_transit');
            applyLocalPickupStatus(reqId, 'in_transit');
            return { ok: true, offline: true };
          }
          try {
            if (!getCsrfToken()) await fetchCsrfToken();
            const res = await updateCollectorPickupStatus(reqId, 'in_transit');
            if (res.ok && res.data?.status === 'success') {
              await refreshData({ silent: true });
              return { ok: true, pickup: res.data.pickup };
            }
            return { ok: false, message: res.data?.message || 'Unable to update pickup status.' };
          } catch {
            queueOfflineTransition(reqId, currentBackendStatus, 'in_transit');
            applyLocalPickupStatus(reqId, 'in_transit');
            return { ok: true, offline: true };
          }
        }

        if (actionType === 'complete') {
          updateFieldRecord(reqId, {
            stage: 'completed',
            completedAt: nowIso,
            ...(proofPayload || {}),
          });

          if (currentBackendStatus === 'completed') {
            return { ok: true };
          }

          if (!navigator.onLine) {
            queueOfflineTransition(reqId, currentBackendStatus, 'completed', proofPayload);
            applyLocalPickupStatus(reqId, 'completed');
            return { ok: true, offline: true };
          }

          try {
            if (!getCsrfToken()) await fetchCsrfToken();
            const compRes =
              proofPayload && proofPayload.photoDataUrl
                ? await completeCollectorPickup(reqId, proofPayload)
                : await (async () => {
                    if (currentBackendStatus !== 'in_transit') {
                      const transitRes = await updateCollectorPickupStatus(reqId, 'in_transit');
                      if (!transitRes.ok) return transitRes;
                    }
                    return updateCollectorPickupStatus(reqId, 'completed');
                  })();
            if (compRes.ok && compRes.data?.status === 'success') {
              await refreshData({ silent: true });
              return { ok: true, pickup: compRes.data.pickup };
            }
            return { ok: false, message: compRes.data?.message || 'Unable to complete pickup.' };
          } catch {
            queueOfflineTransition(reqId, currentBackendStatus, 'completed', proofPayload);
            applyLocalPickupStatus(reqId, 'completed');
            return { ok: true, offline: true };
          }
        }

        return { ok: false };
      } finally {
        inFlightRequestsRef.current.delete(reqId);
      }
    },
    [applyLocalPickupStatus, queueOfflineTransition, refreshData, updateFieldRecord]
  );

  const resetInactivityTimer = useCallback(() => {
    lastActivityRef.current = Date.now();
    setWarningSecondsLeft(null);
  }, []);

  const performSecureLogout = useCallback(
    async (noticeMessage = '') => {
      if (collectorId && (storedRef.current.syncQueue || []).length === 0) {
        clearCollectorOfflineCache(collectorId);
      }
      await logout();
      navigate('/login', {
        replace: true,
        state: noticeMessage ? { notice: noticeMessage } : undefined,
      });
    },
    [collectorId, logout, navigate]
  );

  useEffect(() => {
    if (!isAuthenticated || !collectorId) return undefined;

    lastActivityRef.current = Date.now();
    let throttleLast = 0;
    const bump = () => {
      const now = Date.now();
      if (now - throttleLast < 2000) return;
      throttleLast = now;
      lastActivityRef.current = now;
      setWarningSecondsLeft((prev) => (prev !== null ? null : prev));
    };

    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, bump, { passive: true }));

    const intervalId = window.setInterval(() => {
      const timeoutMs = (storedRef.current.inactivityTimeoutMins || 30) * 60 * 1000;
      const elapsed = Date.now() - lastActivityRef.current;
      const remainingMs = timeoutMs - elapsed;

      if (remainingMs <= 0) {
        window.clearInterval(intervalId);
        performSecureLogout(t('security.sessionExpiredNotice'));
        return;
      }

      if (remainingMs <= 60 * 1000) {
        setWarningSecondsLeft(Math.max(1, Math.ceil(remainingMs / 1000)));
      } else {
        setWarningSecondsLeft(null);
      }
    }, 1000);

    const sessionCheckId = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      fetchCurrentUser()
        .then((res) => {
          if (
            res.status === 401 ||
            (res.ok && String(res.data?.user?.user_type || '').toLowerCase() !== 'collector')
          ) {
            performSecureLogout(t('security.sessionExpiredNotice'));
          }
        })
        .catch(() => {});
    }, 5 * 60 * 1000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, bump));
      window.clearInterval(intervalId);
      window.clearInterval(sessionCheckId);
    };
  }, [isAuthenticated, collectorId, performSecureLogout, t]);

  const clearCache = useCallback(() => {
    if (!collectorId) return;
    const cleared = clearCollectorOfflineCache(collectorId);
    setStored(cleared);
  }, [collectorId]);

  const value = useMemo(
    () => ({
      language: stored.language,
      setLanguage,
      t,
      locale,
      formatDate,
      formatNumber,
      preferences: {
        inactivityTimeoutMins: stored.inactivityTimeoutMins,
        highContrast: stored.highContrast,
        assignedArea: stored.assignedArea,
        avatarDataUrl: stored.avatarDataUrl,
      },
      updatePreferences,
      dashboardStats,
      recentPickups,
      pickups,
      pickupCounts,
      loadingData,
      dataError,
      refreshData,
      fieldRecords: stored.fieldRecords || {},
      syncQueue: stored.syncQueue || [],
      isOnline,
      syncingQueue,
      syncNotice,
      setSyncNotice,
      syncOfflineQueue,
      performPickupAction,
      clearCache,
      emergencyOpen,
      setEmergencyOpen,
      warningSecondsLeft,
      resetInactivityTimer,
      performSecureLogout,
      cachedAt: stored.cachedAt,
    }),
    [
      stored,
      setLanguage,
      t,
      locale,
      formatDate,
      formatNumber,
      updatePreferences,
      dashboardStats,
      recentPickups,
      pickups,
      pickupCounts,
      loadingData,
      dataError,
      refreshData,
      isOnline,
      syncingQueue,
      syncNotice,
      syncOfflineQueue,
      performPickupAction,
      clearCache,
      emergencyOpen,
      warningSecondsLeft,
      resetInactivityTimer,
      performSecureLogout,
    ]
  );

  return <CollectorContext.Provider value={value}>{children}</CollectorContext.Provider>;
}
