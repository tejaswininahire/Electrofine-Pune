import { apiRequest, setCsrfToken } from './client';

export async function fetchCsrfToken() {
  const res = await apiRequest('/auth/csrf', {
    method: 'GET',
    skipUnauthorizedHandler: true,
  });
  if (res.ok && res.data?.csrfToken) {
    setCsrfToken(res.data.csrfToken);
  }
  return res;
}

export async function fetchCurrentUser() {
  const res = await apiRequest('/auth/me', {
    method: 'GET',
    skipUnauthorizedHandler: true,
  });
  if (res.ok && res.data?.csrfToken) {
    setCsrfToken(res.data.csrfToken);
  }
  return res;
}

export async function loginRequest(email, password) {
  const res = await apiRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
    skipUnauthorizedHandler: true,
  });
  if (res.ok && res.data?.csrfToken) {
    setCsrfToken(res.data.csrfToken);
  }
  return res;
}

export async function logoutRequest() {
  const res = await apiRequest('/auth/logout', {
    method: 'POST',
    skipUnauthorizedHandler: true,
  });
  setCsrfToken(null);
  return res;
}

export async function registerRequest(payload) {
  return apiRequest('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipUnauthorizedHandler: true,
  });
}

export async function verifyEmailRequest(token) {
  return apiRequest('/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ token }),
    skipUnauthorizedHandler: true,
  });
}

export async function resendVerificationRequest(email) {
  return apiRequest('/auth/resend-verification', {
    method: 'POST',
    body: JSON.stringify({ email }),
    skipUnauthorizedHandler: true,
  });
}

export async function forgotPasswordRequest(email) {
  return apiRequest('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
    skipUnauthorizedHandler: true,
  });
}

export async function resetPasswordRequest({ token, password, confirmPassword }) {
  return apiRequest('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, password, confirmPassword }),
    skipUnauthorizedHandler: true,
  });
}

export async function changePasswordRequest({
  currentPassword,
  newPassword,
  confirmNewPassword,
}) {
  return apiRequest('/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({
      currentPassword,
      newPassword,
      confirmNewPassword,
    }),
    skipUnauthorizedHandler: true,
  });
}
