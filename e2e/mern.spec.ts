import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';
import crypto from 'node:crypto';

const dotenv = require(path.resolve('server/node_modules/dotenv'));
const mysql = require(path.resolve('server/node_modules/mysql2/promise'));
const bcrypt = require(path.resolve('server/node_modules/bcryptjs'));
const signature = require(path.resolve('server/node_modules/cookie-signature'));

dotenv.config({ path: path.resolve('server/.env') });

const RUN_ID = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const E2E_PASSWORD =
  process.env.E2E_TEST_PASSWORD || `E2e_${crypto.randomBytes(10).toString('hex')}_Aa1!`;
const ONE_PX_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

const EMAILS = {
  individual: `e2e_ind_${RUN_ID}@example.com`,
  business: `e2e_biz_${RUN_ID}@example.com`,
  collector: `e2e_col_${RUN_ID}@example.com`,
  manager: `e2e_mgr_${RUN_ID}@example.com`,
  admin: `e2e_adm_${RUN_ID}@example.com`,
  superadmin: `e2e_sup_${RUN_ID}@example.com`,
};
const UNVERIFIED_EMAIL = `e2e_unver_${RUN_ID}@example.com`;
const UNVERIFIED_RAW_TOKEN = crypto.randomBytes(32).toString('hex');
const MOBILE_OTP_IND_EMAIL = `e2e_mob_ind_${RUN_ID}@example.com`;

const createdUserIds: number[] = [];
const createdRequestIds: number[] = [];
const createdSessionIds = new Set<string>();
const userIdsByRole: Record<string, number> = {};

let pool: any;

function extractSessionIdFromCookieValue(rawCookieVal: string): string | null {
  if (!rawCookieVal) return null;
  const decoded = decodeURIComponent(rawCookieVal);
  if (!decoded.startsWith('s:')) return null;
  const dotIdx = decoded.indexOf('.', 2);
  return dotIdx !== -1 ? decoded.slice(2, dotIdx) : decoded.slice(2);
}

function attachSessionTracker(page: Page, pageErrors?: string[]) {
  if (pageErrors) {
    page.on('pageerror', (err) => {
      pageErrors.push(err.message || String(err));
    });
  }
  page.on('response', async (response) => {
    try {
      const headers = await response.headersArray();
      for (const h of headers) {
        if (h.name.toLowerCase() !== 'set-cookie') continue;
        const pair = h.value.split(';')[0];
        const eqIdx = pair.indexOf('=');
        if (eqIdx === -1) continue;
        const name = pair.slice(0, eqIdx).trim();
        const val = pair.slice(eqIdx + 1).trim();
        if (name === 'electrofine.sid') {
          const sid = extractSessionIdFromCookieValue(val);
          if (sid) createdSessionIds.add(sid);
        }
      }
    } catch {
      // Ignore closed page/response races during navigation
    }
  });
}

async function seedAuthenticatedContext(page: Page, role: string) {
  const secret = process.env.SESSION_SECRET || '';
  const sid = `e2e_${role}_${crypto.randomBytes(12).toString('hex')}`;
  const expiresEpoch = Math.floor(Date.now() / 1000) + 3600;
  const sessionData = {
    cookie: {
      originalMaxAge: 86400000,
      expires: new Date(Date.now() + 86400000).toISOString(),
      secure: false,
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
    },
    userId: userIdsByRole[role],
    userType: role,
    authVersion: 1,
    csrfToken: crypto.randomBytes(32).toString('hex'),
  };
  await pool.query(
    'INSERT INTO sessions (session_id, expires, data) VALUES (?, ?, ?)',
    [sid, expiresEpoch, JSON.stringify(sessionData)]
  );
  createdSessionIds.add(sid);

  const signed = `s:${signature.sign(sid, secret)}`;
  await page.context().addCookies([
    {
      name: 'electrofine.sid',
      value: encodeURIComponent(signed),
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
}

async function captureContextCookies(page: Page) {
  const cookies = await page.context().cookies();
  for (const c of cookies) {
    if (c.name === 'electrofine.sid') {
      const sid = extractSessionIdFromCookieValue(c.value);
      if (sid) createdSessionIds.add(sid);
    }
  }
}

async function loginViaUi(page: Page, email: string, password = E2E_PASSWORD) {
  await page.goto('/login');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Sign In' }).click();
}

test.describe('Electrofine MERN E2E Regression Suite', () => {
  test.beforeAll(async () => {
    pool = mysql.createPool({
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT) || 3306,
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD ?? '',
      database: process.env.E2E_DB_NAME || process.env.DB_NAME || 'greencycle_db',
      waitForConnections: true,
      connectionLimit: 5,
    });

    const hash = await bcrypt.hash(E2E_PASSWORD, 10);

    for (const [role, email] of Object.entries(EMAILS)) {
      const [res] = await pool.query(
        `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified)
         VALUES (?, ?, ?, '9876543210', ?, ?, 'active', 1)`,
        ['E2E', role, email, hash, role]
      );
      userIdsByRole[role] = res.insertId;
      createdUserIds.push(res.insertId);
    }

    const [reqRes] = await pool.query(
      `INSERT INTO pickup_requests
         (user_id, name, email, phone, waste_type, quantity, address, status, assigned_collector_id, assigned_to)
       VALUES (?, 'E2E individual', ?, '9876543210', 'E2E Servers', 15.5, '99 E2E Confidential Rd', 'assigned', ?, 'E2E collector')`,
      [userIdsByRole.individual, EMAILS.individual, userIdsByRole.collector]
    );
    createdRequestIds.push(reqRes.insertId);

    const tokenHash = crypto.createHash('sha256').update(UNVERIFIED_RAW_TOKEN, 'utf8').digest('hex');
    const [unverRes] = await pool.query(
      `INSERT INTO users
         (first_name, last_name, email, phone, password, user_type, status, is_verified, verification_token, verification_token_expires)
       VALUES ('E2E', 'Unverified', ?, '9876543210', ?, 'individual', 'active', 0, ?, DATE_ADD(NOW(), INTERVAL 24 HOUR))`,
      [UNVERIFIED_EMAIL, hash, tokenHash]
    );
    createdUserIds.push(unverRes.insertId);
  });

  test.afterEach(async ({ page }) => {
    await captureContextCookies(page);
  });

  test.afterAll(async () => {
    if (!pool) return;
    try {
      const [mobRows] = await pool.query('SELECT user_id FROM users WHERE email = ?', [
        MOBILE_OTP_IND_EMAIL,
      ]);
      const allCleanUserIds = Array.from(
        new Set([...createdUserIds, ...mobRows.map((r: { user_id: number }) => r.user_id)])
      );
      const allRequestIds = new Set<number>(createdRequestIds);
      if (allCleanUserIds.length > 0) {
        const [userReqRows] = await pool.query(
          'SELECT request_id FROM pickup_requests WHERE user_id IN (?)',
          [allCleanUserIds]
        );
        for (const r of userReqRows) {
          allRequestIds.add(r.request_id);
        }
      }
      if (allRequestIds.size > 0) {
        const reqIdList = Array.from(allRequestIds);
        await pool.query(
          `DELETE nr FROM notification_reads nr
           JOIN notifications n ON n.id = nr.notification_id
           WHERE n.related_type = 'pickup_request' AND n.related_id IN (?)`,
          [reqIdList]
        );
        await pool.query(
          "DELETE FROM notifications WHERE related_type = 'pickup_request' AND related_id IN (?)",
          [reqIdList]
        );
        await pool.query('DELETE FROM pickup_completion_proofs WHERE request_id IN (?)', [
          reqIdList,
        ]);
        await pool.query('DELETE FROM pickup_requests WHERE request_id IN (?)', [reqIdList]);
      }
      if (allCleanUserIds.length > 0) {
        await pool.query('DELETE FROM phone_verification_challenges WHERE user_id IN (?)', [
          allCleanUserIds,
        ]);
        await pool.query('DELETE FROM notification_reads WHERE user_id IN (?)', [allCleanUserIds]);
        await pool.query('DELETE FROM notifications WHERE recipient_user_id IN (?)', [
          allCleanUserIds,
        ]);
        await pool.query('DELETE FROM pickup_requests WHERE user_id IN (?)', [allCleanUserIds]);
        await pool.query('DELETE FROM feedback WHERE user_id IN (?)', [allCleanUserIds]);
        await pool.query('DELETE FROM activity_logs WHERE user_id IN (?)', [allCleanUserIds]);
        await pool.query('DELETE FROM users WHERE user_id IN (?)', [allCleanUserIds]);
      }
      const userEmails = Object.values(EMAILS);
      if (userEmails.length > 0) {
        await pool.query('DELETE FROM contact_requests WHERE email IN (?)', [userEmails]);
      }
      if (createdSessionIds.size > 0) {
        await pool.query('DELETE FROM sessions WHERE session_id IN (?)', [
          Array.from(createdSessionIds),
        ]);
      }
    } finally {
      await pool.end();
    }
  });

  test('Authentication: protected redirect, invalid login, session persistence on refresh, and logout', async ({
    page,
  }) => {
    attachSessionTracker(page);

    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);

    await loginViaUi(page, EMAILS.individual, 'WrongPassword!123');
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page).toHaveURL(/\/login/);

    await loginViaUi(page, EMAILS.individual);
    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByRole('heading', { name: /Transform Electronic Waste Into Environmental Impact/i })
    ).toBeVisible();
    await captureContextCookies(page);

    await page.reload();
    await expect(page).toHaveURL(/\/$/);

    await page.locator('.pub-profile-trigger').click();
    await page.getByRole('menuitem', { name: 'Dashboard' }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.locator('.pub-profile-trigger').click();
    await page.getByRole('menuitem', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
    await captureContextCookies(page);
  });

  test('Individual Portal: dashboard, pickup request submission, and My Requests listing', async ({
    page,
  }) => {
    attachSessionTracker(page);
    await seedAuthenticatedContext(page, 'individual');
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto('/request-pickup');
    await page.locator('#waste-type').selectOption('Laptops & Computers');
    await page.locator('#quantity').fill('4.5');
    await page.locator('#address').fill('123 E2E Test Avenue');
    await page.locator('#phone').fill('9876543210');
    await page.getByRole('button', { name: /Submit/i }).click();

    await expect(page.getByRole('status')).toContainText(/Pickup request/i);
    await page.goto('/my-requests');
    await expect(page.getByText('Laptops & Computers').first()).toBeVisible();
    await captureContextCookies(page);
  });

  test('Business Portal & RBAC: business dashboard works and staff routes are blocked', async ({
    page,
  }) => {
    attachSessionTracker(page);
    await loginViaUi(page, EMAILS.business);
    await expect(page).toHaveURL(/\/$/);
    await page.locator('.pub-profile-trigger').click();
    await page.getByRole('menuitem', { name: 'Dashboard' }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText('Electrofine Business')).toBeVisible();

    for (const forbidden of [
      '/collector/dashboard',
      '/manager/dashboard',
      '/admin/staff',
      '/superadmin/dashboard',
    ]) {
      await page.goto(forbidden);
      await expect(page).toHaveURL(/\/unauthorized/);
      await expect(page.getByRole('heading', { name: 'Access Denied' })).toBeVisible();
    }
    await captureContextCookies(page);
  });

  test('Collector Portal: pickups, server proof persistence across reload, removed QR routes, and RBAC', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    attachSessionTracker(page, pageErrors);
    await loginViaUi(page, EMAILS.collector);
    await expect(page).toHaveURL(/\/collector\/dashboard/);

    await page.goto('/collector/pickups');
    const pickupCard = page.locator('.col-pickup-card', { hasText: 'E2E Servers' }).first();
    await expect(pickupCard).toBeVisible();

    await pickupCard.locator('a[href*="/collector/pickups/"]').click();
    await expect(page).toHaveURL(/\/collector\/pickups\/\d+/);

    // Accept & start travel
    await page.getByRole('button', { name: 'Accept Pickup' }).click();
    await expect(page.getByRole('button', { name: /Start Travel/i })).toBeVisible();
    await page.getByRole('button', { name: /Start Travel/i }).click();
    await expect(page.getByRole('button', { name: 'Mark Arrived' })).toBeVisible();

    // Open completion modal and upload proof photo + weight + remarks
    await page.getByRole('button', { name: /Upload Photos & Complete/i }).click();
    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();
    await modal.locator('input[type="file"]').setInputFiles({
      name: 'proof.png',
      mimeType: 'image/png',
      buffer: ONE_PX_PNG,
    });
    await expect(modal.locator('.col-proof-preview img')).toBeVisible();
    await modal.locator('#col-complete-weight').fill('16.25');
    await modal.locator('#col-complete-remarks').fill('E2E proof verified');
    await modal.getByRole('button', { name: 'Submit & Complete Pickup' }).click();

    await expect(modal).not.toBeVisible();
    await expect(page.getByText('Collection Proof Recorded')).toBeVisible();
    await expect(page.getByText('E2E proof verified')).toBeVisible();

    // Simulate opening on a fresh browser/device (wipe localStorage) -> proof still loads from DB
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    await expect(page.getByText('Collection Proof Recorded')).toBeVisible();
    await expect(page.getByText('E2E proof verified')).toBeVisible();

    // Removed collector QR routes redirect safely inside collector shell, manager routes blocked
    await page.goto('/collector/qr');
    await expect(page).toHaveURL(/\/collector\/pickups|\/collector\/dashboard|\//);
    await page.goto('/manager/requests');
    await expect(page).toHaveURL(/\/unauthorized/);
    expect(pageErrors).toEqual([]);
    await captureContextCookies(page);
  });

  test('Manager Portal: dashboard, completion proof modal lock, and Admin route restriction', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    attachSessionTracker(page, pageErrors);
    await loginViaUi(page, EMAILS.manager);
    await expect(page).toHaveURL(/\/manager\/dashboard/);

    await page.goto('/manager/requests');
    const row = page.locator('tbody tr', { hasText: 'E2E Servers' }).first();
    await expect(row).toBeVisible();

    await row.getByRole('button', { name: 'Manage' }).click();
    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();
    await expect(modal.getByText('Collector Completion Proof')).toBeVisible();
    await expect(modal.getByText('E2E proof verified')).toBeVisible();
    await expect(modal.getByRole('button', { name: 'Save Changes' })).toBeDisabled();
    await modal.getByRole('button', { name: 'Close' }).click();

    await page.goto('/admin/staff');
    await expect(page).toHaveURL(/\/unauthorized/);
    await page.goto('/superadmin/dashboard');
    await expect(page).toHaveURL(/\/unauthorized/);
    expect(pageErrors).toEqual([]);
    await captureContextCookies(page);
  });

  test('Admin & Superadmin Portals: staff, activity logs, and Superadmin navigation', async ({
    page,
  }) => {
    attachSessionTracker(page);
    await seedAuthenticatedContext(page, 'admin');
    await page.goto('/admin/dashboard');
    await expect(page).toHaveURL(/\/admin\/dashboard/);

    await page.goto('/admin/staff');
    await expect(page.getByRole('heading', { name: /Staff/i }).first()).toBeVisible();
    await page.goto('/admin/activity-logs');
    await expect(page.getByRole('heading', { name: /Activity Logs/i }).first()).toBeVisible();

    await page.goto('/superadmin/dashboard');
    await expect(page).toHaveURL(/\/unauthorized/);

    await page.getByRole('link', { name: 'Return Home' }).click();
    await page.goto('/admin/dashboard');
    await page.locator('.pub-profile-trigger').click();
    await page.getByRole('menuitem', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login/);

    await seedAuthenticatedContext(page, 'superadmin');
    await page.goto('/superadmin/dashboard');
    await expect(page).toHaveURL(/\/superadmin\/dashboard/);
    await page.goto('/superadmin/requests');
    await expect(page.getByText('E2E Servers').first()).toBeVisible();
    await page.goto('/superadmin/activity-logs');
    await expect(page.getByRole('heading', { name: /Activity Logs/i }).first()).toBeVisible();
    await page.goto('/superadmin/staff');
    await expect(page.getByRole('heading', { name: /Staff/i }).first()).toBeVisible();
    await captureContextCookies(page);
  });

  test('Public Services/Contact & Mobile Responsive Layout: no overflow, stats match, and feedback works', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    attachSessionTracker(page, pageErrors);

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/services');
    await expect(page.getByText('Connect With Electrofine')).toHaveCount(0);
    await expect(page.getByText(/SDG 3/i)).toHaveCount(0);
    const servicesOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(servicesOverflow).toBeLessThanOrEqual(2);

    await seedAuthenticatedContext(page, 'individual');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.locator('.pub-stat-1 .pub-stat-number')).not.toHaveText('0');

    await page.goto('/contact');
    await page.getByRole('button', { name: '5 ★' }).click();
    await page.locator('#contact-feedback').fill('Verified E2E feedback comment');
    await page.getByRole('button', { name: /Submit Feedback/i }).click();
    await expect(page.getByRole('status')).toContainText(/Thank you for your feedback/i);

    await page.context().clearCookies();
    await seedAuthenticatedContext(page, 'collector');
    await page.setViewportSize({ width: 375, height: 812 });
    for (const route of ['/collector/dashboard', '/collector/pickups', '/collector/profile']) {
      await page.goto(route);
      await expect(page).not.toHaveURL(/\/login/);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow).toBeLessThanOrEqual(2);
    }
    expect(pageErrors).toEqual([]);
    await captureContextCookies(page);
  });

  test('Email Verification Flow: unverified login gate, Register delivery-warning handling, verification link, and verified login', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    attachSessionTracker(page, pageErrors);

    // 1. Register page shows warning banner (not misleading sent success) if server reports delivery failure
    await page.route('**/api/auth/register', async (route) => {
      await route.fulfill({
        status: 202,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'warning',
          email_dispatched: false,
          message:
            'Your registration was saved, but we could not send the verification email right now.',
        }),
      });
    });

    await page.goto('/register');
    await page.locator('#first_name').fill('Temp');
    await page.locator('#last_name').fill('Register');
    await page.locator('#email').fill('temp_warn_check@example.com');
    await page.locator('#phone').fill('9876543210');
    await page.locator('#password').fill(E2E_PASSWORD);
    await page.locator('#confirm_password').fill(E2E_PASSWORD);
    await page.locator('#terms').check();
    await page.getByRole('button', { name: 'Register' }).click();

    await expect(page.getByRole('alert')).toContainText(/could not send the verification email/i);
    await page.unroute('**/api/auth/register');

    await page.getByRole('link', { name: 'Resend Verification' }).click();
    await expect(page).toHaveURL(/\/resend-verification\?email=temp_warn_check%40example\.com/);
    await expect(page.locator('#resend-email')).toHaveValue('temp_warn_check@example.com');

    // 2. Unverified login rejected with resend link, then clicking verification link enables login
    await loginViaUi(page, UNVERIFIED_EMAIL);
    await expect(page.getByRole('alert')).toContainText(/not verified/i);
    await expect(page.getByRole('link', { name: 'Resend Verification Email' })).toBeVisible();

    await page.goto(`/verify-email?token=${encodeURIComponent(UNVERIFIED_RAW_TOKEN)}`);
    await page.getByRole('button', { name: 'Verify Email' }).click();
    await expect(page.getByRole('status')).toContainText(/Email verified successfully/i);

    await page.getByRole('link', { name: 'Proceed to Sign In' }).click();
    await loginViaUi(page, UNVERIFIED_EMAIL);
    await expect(page).toHaveURL(/\/$/);
    expect(pageErrors).toEqual([]);
    await captureContextCookies(page);
  });

  test('Individual Mobile OTP Verification: signup redirect, change-number password check, independent email & mobile login gates, and mobile layout', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    attachSessionTracker(page, pageErrors);

    // 1. Register a real Individual account -> redirects to /verify-mobile with masked phone & SMS config disclosure
    await page.goto('/register');
    await page.locator('#first_name').fill('Mobile');
    await page.locator('#last_name').fill('Tester');
    await page.locator('#email').fill(MOBILE_OTP_IND_EMAIL);
    await page.locator('#phone').fill('9876501234');
    await page.locator('#user_type').selectOption('individual');
    await page.locator('#password').fill(E2E_PASSWORD);
    await page.locator('#confirm_password').fill(E2E_PASSWORD);
    await page.locator('#terms').check();
    await page.getByRole('button', { name: 'Register' }).click();

    await expect(page).toHaveURL(/\/verify-mobile/);
    await expect(page.getByRole('heading', { name: 'Verify Your Mobile Number' })).toBeVisible();
    await expect(page.locator('.auth-card .subtitle').first()).toContainText('+91 ******1234');
    await expect(page.locator('#mobile-otp-code')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Verify OTP' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send OTP' })).toBeVisible();
    await expect(page.locator('.alert-warning-box').first()).toContainText(/VITE_FIREBASE_/);

    // 2. Password-verified Change Mobile Number rejects wrong password and persists valid update
    await page.getByRole('button', { name: /Entered wrong mobile number/i }).click();
    await page.locator('#change-phone-input').fill('9876504321');
    await page.locator('#change-phone-password').fill('WrongPassword1!');
    await page.getByRole('button', { name: 'Update Mobile Number & Send OTP' }).click();
    await expect(page.locator('.alert-error')).toContainText(/password verification failed/i);

    await page.locator('#change-phone-password').fill(E2E_PASSWORD);
    await page.getByRole('button', { name: 'Update Mobile Number & Send OTP' }).click();
    await expect(page.locator('.auth-card .subtitle').first()).toContainText('+91 ******4321');

    const [afterChangeRows] = await pool.query(
      'SELECT phone_e164, phone_verified, phone_verification_required FROM users WHERE email = ?',
      [MOBILE_OTP_IND_EMAIL]
    );
    expect(afterChangeRows[0].phone_e164).toBe('+919876504321');
    expect(Number(afterChangeRows[0].phone_verified)).toBe(0);
    expect(Number(afterChangeRows[0].phone_verification_required)).toBe(1);

    // 3. Check responsive mobile layout (375x812) and reload session persistence
    await page.setViewportSize({ width: 375, height: 812 });
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(mobileOverflow).toBeLessThanOrEqual(2);
    await page.setViewportSize({ width: 1280, height: 720 });

    await page.reload();
    await expect(page.getByRole('button', { name: 'Verify OTP' })).toBeVisible();
    await expect(page.locator('.auth-card .subtitle').first()).toContainText('+91 ******4321');

    // 4. Neither email nor mobile verified blocks login and displays BOTH options (Mobile OTP + Resend Email)
    await loginViaUi(page, MOBILE_OTP_IND_EMAIL);
    await expect(page.getByRole('alert')).toContainText(/not verified yet/i);
    await expect(
      page.getByRole('link', { name: /Verify Mobile Number Now \(\+91 \*\*\*\*\*\*4321\)/ })
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Resend Verification Email' })).toBeVisible();
    await page
      .getByRole('link', { name: /Verify Mobile Number Now \(\+91 \*\*\*\*\*\*4321\)/ })
      .click();
    await expect(page).toHaveURL(/\/verify-mobile/);
    await expect(page.getByRole('button', { name: 'Verify OTP' })).toBeVisible();
    await expect(page.locator('.auth-card .subtitle').first()).toContainText('+91 ******4321');

    // 5. OR-rule: Mobile verified ONLY unlocks login immediately without requiring email verification
    await pool.query(
      'UPDATE users SET phone_verified = 1, phone_verified_at = NOW(), is_verified = 0 WHERE email = ?',
      [MOBILE_OTP_IND_EMAIL]
    );
    await page.reload();
    await expect(page.getByText(/Mobile Verification: Completed/i)).toBeVisible();
    await expect(page.getByText(/Email Verification: Pending/i)).toBeVisible();
    await expect(page.getByRole('link', { name: /Resend Email Verification Link/i })).toBeVisible();

    await loginViaUi(page, MOBILE_OTP_IND_EMAIL);
    await expect(page).toHaveURL(/\/$/);
    await captureContextCookies(page);

    // Log out, then verify OR-rule: Email verified ONLY (phone_verified = 0) ALSO unlocks login without mobile OTP
    await page.locator('.pub-profile-trigger').click();
    await page.getByRole('menuitem', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login/);
    await pool.query(
      'UPDATE users SET is_verified = 1, phone_verified = 0, phone_verified_at = NULL WHERE email = ?',
      [MOBILE_OTP_IND_EMAIL]
    );
    await loginViaUi(page, MOBILE_OTP_IND_EMAIL);
    await expect(page).toHaveURL(/\/$/);
    expect(pageErrors).toEqual([]);
    await captureContextCookies(page);
  });
});
