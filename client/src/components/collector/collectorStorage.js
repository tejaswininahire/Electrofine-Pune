const STORAGE_PREFIX = 'electrofine_col_v1';
const MAX_FIELD_RECORDS = 200;

function safeGetStorage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function getUserKey(userId) {
  const id = Number(userId);
  if (!Number.isInteger(id) || id <= 0) return null;
  return `${STORAGE_PREFIX}_u_${id}`;
}

export function getDefaultCollectorState() {
  return {
    language: 'en',
    inactivityTimeoutMins: 30,
    highContrast: false,
    assignedArea: 'Vadgaon Budruk / Pune South',
    avatarDataUrl: '',
    cachedDashboard: null,
    cachedPickups: null,
    cachedAt: null,
    fieldRecords: {},
    syncQueue: [],
  };
}

export function loadCollectorState(userId) {
  const storage = safeGetStorage();
  const key = getUserKey(userId);
  const defaults = getDefaultCollectorState();
  if (!storage || !key) return defaults;

  try {
    const raw = storage.getItem(key);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;

    const lang = ['en', 'mr', 'hi'].includes(parsed.language) ? parsed.language : 'en';
    const timeout = [15, 30, 60].includes(Number(parsed.inactivityTimeoutMins))
      ? Number(parsed.inactivityTimeoutMins)
      : 30;

    return {
      language: lang,
      inactivityTimeoutMins: timeout,
      highContrast: Boolean(parsed.highContrast),
      assignedArea:
        typeof parsed.assignedArea === 'string' && parsed.assignedArea.trim()
          ? parsed.assignedArea.slice(0, 120)
          : defaults.assignedArea,
      avatarDataUrl:
        typeof parsed.avatarDataUrl === 'string' && parsed.avatarDataUrl.startsWith('data:image/')
          ? parsed.avatarDataUrl
          : '',
      cachedDashboard:
        parsed.cachedDashboard && typeof parsed.cachedDashboard === 'object'
          ? parsed.cachedDashboard
          : null,
      cachedPickups:
        parsed.cachedPickups && typeof parsed.cachedPickups === 'object'
          ? parsed.cachedPickups
          : null,
      cachedAt: typeof parsed.cachedAt === 'string' ? parsed.cachedAt : null,
      fieldRecords:
        parsed.fieldRecords && typeof parsed.fieldRecords === 'object' ? parsed.fieldRecords : {},
      syncQueue: Array.isArray(parsed.syncQueue) ? parsed.syncQueue : [],
    };
  } catch {
    return defaults;
  }
}

export function saveCollectorState(userId, nextState) {
  const storage = safeGetStorage();
  const key = getUserKey(userId);
  if (!storage || !key || !nextState || typeof nextState !== 'object') return false;

  const trimmedRecords = { ...(nextState.fieldRecords || {}) };
  const recordKeys = Object.keys(trimmedRecords);
  if (recordKeys.length > MAX_FIELD_RECORDS) {
    const excess = recordKeys.slice(0, recordKeys.length - MAX_FIELD_RECORDS);
    for (const k of excess) {
      delete trimmedRecords[k];
    }
  }

  const payload = {
    language: ['en', 'mr', 'hi'].includes(nextState.language) ? nextState.language : 'en',
    inactivityTimeoutMins: [15, 30, 60].includes(Number(nextState.inactivityTimeoutMins))
      ? Number(nextState.inactivityTimeoutMins)
      : 30,
    highContrast: Boolean(nextState.highContrast),
    assignedArea: typeof nextState.assignedArea === 'string' ? nextState.assignedArea.slice(0, 120) : '',
    avatarDataUrl:
      typeof nextState.avatarDataUrl === 'string' && nextState.avatarDataUrl.startsWith('data:image/')
        ? nextState.avatarDataUrl
        : '',
    cachedDashboard: nextState.cachedDashboard || null,
    cachedPickups: nextState.cachedPickups || null,
    cachedAt: nextState.cachedAt || null,
    fieldRecords: trimmedRecords,
    syncQueue: Array.isArray(nextState.syncQueue) ? nextState.syncQueue.slice(0, 100) : [],
  };

  try {
    storage.setItem(key, JSON.stringify(payload));
    return true;
  } catch {
    // If quota exceeded due to large cached photos, prune oldest photos safely
    try {
      const prunedRecords = {};
      for (const rk of Object.keys(trimmedRecords).slice(-15)) {
        const { photoDataUrl: _dropPhoto, signatureDataUrl: _dropSig, ...lite } =
          trimmedRecords[rk] || {};
        prunedRecords[rk] = lite;
      }
      storage.setItem(
        key,
        JSON.stringify({
          ...payload,
          cachedDashboard: null,
          cachedPickups: null,
          fieldRecords: prunedRecords,
        })
      );
      return true;
    } catch {
      return false;
    }
  }
}

export function clearCollectorOfflineCache(userId) {
  const current = loadCollectorState(userId);
  const next = {
    ...current,
    cachedDashboard: null,
    cachedPickups: null,
    cachedAt: null,
    fieldRecords: {},
    syncQueue: [],
  };
  saveCollectorState(userId, next);
  return next;
}

export function compressImageFile(file, maxDimension = 900, quality = 0.72) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type?.startsWith('image/')) {
      reject(new Error('INVALID_IMAGE'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('READ_ERROR'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('DECODE_ERROR'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
