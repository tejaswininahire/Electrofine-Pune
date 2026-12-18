import { apiRequest, setCsrfToken } from './client';

let inFlightCsrfPromise = null;
let inFlightMePromise = null;

export function fetchCsrfToken() {
  if (inFlightCsrfPromise) {
    return inFlightCsrfPromise;
  }

  inFlightCsrfPromise = apiRequest('/auth/csrf', {
    method: 'GET',
    skipUnauthorizedHandler: true,
  })
    .then((res) => {
      if (res.ok && res.data?.csrfToken) {
        setCsrfToken(res.data.csrfToken);
      }
      return res;
    })
    .finally(() => {
      inFlightCsrfPromise = null;
    });

  return inFlightCsrfPromise;
}

export function fetchCurrentUser() {
  if (inFlightMePromise) {
    return inFlightMePromise;
  }

  inFlightMePromise = apiRequest('/auth/me', {
    method: 'GET',
    skipUnauthorizedHandler: true,
  })
    .then((res) => {
      if (res.ok && res.data?.csrfToken) {
        setCsrfToken(res.data.csrfToken);
      }
      return res;
    })
    .finally(() => {
      inFlightMePromise = null;
    });

  return inFlightMePromise;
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

export async function fetchMobileVerificationSession(challengeToken) {
  return apiRequest('/auth/verify-mobile/session', {
    method: 'POST',
    body: JSON.stringify({ challenge_token: challengeToken }),
    skipUnauthorizedHandler: true,
  });
}

export async function requestMobileOtpSlot(challengeToken) {
  return apiRequest('/auth/verify-mobile/request-otp', {
    method: 'POST',
    body: JSON.stringify({ challenge_token: challengeToken }),
    skipUnauthorizedHandler: true,
  });
}

export async function reportMobileOtpFailure(challengeToken) {
  return apiRequest('/auth/verify-mobile/failed-attempt', {
    method: 'POST',
    body: JSON.stringify({ challenge_token: challengeToken }),
    skipUnauthorizedHandler: true,
  });
}

export async function confirmMobileOtp(challengeToken, firebaseIdToken) {
  return apiRequest('/auth/verify-mobile/confirm', {
    method: 'POST',
    body: JSON.stringify({
      challenge_token: challengeToken,
      firebase_id_token: firebaseIdToken,
    }),
    skipUnauthorizedHandler: true,
  });
}

export async function changeMobileNumber(challengeToken, password, newPhone) {
  return apiRequest('/auth/verify-mobile/phone', {
    method: 'PATCH',
    body: JSON.stringify({
      challenge_token: challengeToken,
      password,
      new_phone: newPhone,
    }),
    skipUnauthorizedHandler: true,
  });
}
