import { apiRequest } from './client';

export function submitPublicInquiry(payload) {
  return apiRequest('/inquiries', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipUnauthorizedHandler: true,
  });
}
