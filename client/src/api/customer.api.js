import { apiRequest } from './client';

export function fetchUserDashboard() {
  return apiRequest('/dashboard/user', { method: 'GET' });
}

export function fetchNotificationsSummary() {
  return apiRequest('/notifications?page=1&per_page=5', { method: 'GET' });
}

export function fetchNotifications({ page = 1, perPage = 10 } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    per_page: String(perPage),
  });
  return apiRequest(`/notifications?${params.toString()}`, { method: 'GET' });
}

export function markNotificationRead(id) {
  return apiRequest(`/notifications/${encodeURIComponent(id)}/read`, {
    method: 'PATCH',
  });
}

export function markAllNotificationsRead() {
  return apiRequest('/notifications/read-all', {
    method: 'PATCH',
  });
}

export function createPickupRequest({ waste_type, quantity, address, phone }) {
  return apiRequest('/requests', {
    method: 'POST',
    body: JSON.stringify({ waste_type, quantity, address, phone }),
  });
}

export function fetchMyRequests({ status = 'all', search = '' } = {}) {
  const params = new URLSearchParams();
  if (status && status !== 'all') params.set('status', status);
  if (search && search.trim()) params.set('search', search.trim());
  const qs = params.toString();
  return apiRequest(`/requests/mine${qs ? `?${qs}` : ''}`, { method: 'GET' });
}

export function submitFeedback({ rating, comment }) {
  return apiRequest('/feedback', {
    method: 'POST',
    body: JSON.stringify({ rating, comment }),
  });
}

export function fetchProfile() {
  return apiRequest('/profile', { method: 'GET' });
}

export function updateProfile({ first_name, last_name, phone }) {
  return apiRequest('/profile', {
    method: 'PATCH',
    body: JSON.stringify({ first_name, last_name, phone }),
  });
}
