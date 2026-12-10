const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api'
).replace(/\/+$/, '');

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Kept strictly in JS memory — never stored in localStorage or sessionStorage
let inMemoryCsrfToken = null;
let onUnauthorizedCallback = null;

export function setCsrfToken(token) {
  inMemoryCsrfToken = token || null;
}

export function getCsrfToken() {
  return inMemoryCsrfToken;
}

export function setUnauthorizedHandler(handler) {
  onUnauthorizedCallback = typeof handler === 'function' ? handler : null;
}

export async function apiRequest(endpoint, options = {}) {
  const normalizedPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${API_BASE_URL}${normalizedPath}`;
  const method = (options.method || 'GET').toUpperCase();

  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (STATE_CHANGING_METHODS.has(method) && inMemoryCsrfToken) {
    headers['X-CSRF-Token'] = inMemoryCsrfToken;
  }

  const config = {
    credentials: 'include',
    ...options,
    method,
    headers,
  };

  const response = await fetch(url, config);
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json()
    : null;

  if (
    response.status === 401 &&
    !options.skipUnauthorizedHandler &&
    onUnauthorizedCallback
  ) {
    onUnauthorizedCallback();
  }

  return {
    ok: response.ok,
    status: response.status,
    data,
  };
}

export function fetchHealthStatus() {
  return apiRequest('/health', { method: 'GET', skipUnauthorizedHandler: true });
}

export { API_BASE_URL };
