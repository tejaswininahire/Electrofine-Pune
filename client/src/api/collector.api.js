import { apiRequest } from './client';

export function fetchCollectorDashboard() {
  return apiRequest('/collector/dashboard');
}

export function fetchCollectorPickups({ status = 'all', search = '' } = {}) {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (search) params.set('search', search);
  const query = params.toString();
  return apiRequest(`/collector/pickups${query ? `?${query}` : ''}`);
}

export function updateCollectorPickupStatus(requestId, status) {
  return apiRequest(`/collector/pickups/${requestId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export function generateCollectorPickupQr(requestId) {
  return apiRequest(`/collector/pickups/${requestId}/qr`, {
    method: 'POST',
  });
}

export function revokeCollectorPickupQr(requestId) {
  return apiRequest(`/collector/pickups/${requestId}/qr`, {
    method: 'DELETE',
  });
}

export function verifyCollectorQr(token) {
  return apiRequest('/collector/qr/verify', {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
}
