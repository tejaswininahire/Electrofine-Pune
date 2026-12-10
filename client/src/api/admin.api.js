import { apiRequest } from './client';

export function fetchAdminActivityLogs({
  page = 1,
  perPage = 20,
  activityType = '',
  userRole = '',
  search = '',
  dateFrom = '',
  dateTo = '',
} = {}) {
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('per_page', String(perPage));
  if (activityType) params.set('activity_type', activityType);
  if (userRole) params.set('user_role', userRole);
  if (search) params.set('search', search);
  if (dateFrom) params.set('date_from', dateFrom);
  if (dateTo) params.set('date_to', dateTo);
  return apiRequest(`/admin/activity-logs?${params.toString()}`);
}

export function fetchAdminStaff() {
  return apiRequest('/admin/staff');
}

export function createAdminStaff(payload) {
  return apiRequest('/admin/staff', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function resendAdminStaffSetup(staffId) {
  return apiRequest(`/admin/staff/${staffId}/resend-setup`, {
    method: 'POST',
  });
}
