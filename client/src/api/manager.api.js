import { apiRequest } from './client';

export function fetchManagerDashboard(period = 'day') {
  const params = new URLSearchParams();
  if (period) params.set('period', period);
  return apiRequest(`/manager/dashboard?${params.toString()}`);
}

export function fetchManagerCollectors() {
  return apiRequest('/manager/collectors');
}

export function fetchManagerRequests({
  page = 1,
  perPage = 20,
  status = 'all',
  search = '',
  dateFrom = '',
  dateTo = '',
  sort = 'date_desc',
} = {}) {
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('per_page', String(perPage));
  if (status) params.set('status', status);
  if (search) params.set('search', search);
  if (dateFrom) params.set('date_from', dateFrom);
  if (dateTo) params.set('date_to', dateTo);
  if (sort) params.set('sort', sort);
  return apiRequest(`/manager/requests?${params.toString()}`);
}

export function updateManagerRequest(requestId, payload) {
  return apiRequest(`/manager/requests/${requestId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function resendManagerRequestEmail(requestId, overrides = {}) {
  return apiRequest(`/manager/requests/${requestId}/resend-email`, {
    method: 'POST',
    body: JSON.stringify(overrides),
  });
}

export function fetchManagerFeedback({ page = 1, perPage = 10 } = {}) {
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('per_page', String(perPage));
  return apiRequest(`/manager/feedback?${params.toString()}`);
}

export function fetchManagerInquiries({
  page = 1,
  perPage = 10,
  status = 'all',
  search = '',
  inquiryId = '',
} = {}) {
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('per_page', String(perPage));
  if (status) params.set('status', status);
  if (search) params.set('search', search);
  if (inquiryId) params.set('inquiry_id', String(inquiryId));
  return apiRequest(`/manager/inquiries?${params.toString()}`);
}

export function updateManagerInquiryStatus(inquiryId, status) {
  return apiRequest(`/manager/inquiries/${inquiryId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}
