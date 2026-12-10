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

const EMAILS = {
  individual: `e2e_ind_${RUN_ID}@example.com`,
  business: `e2e_biz_${RUN_ID}@example.com`,
  collector: `e2e_col_${RUN_ID}@example.com`,
  manager: `e2e_mgr_${RUN_ID}@example.com`,
  admin: `e2e_adm_${RUN_ID}@example.com`,
  superadmin: `e2e_sup_${RUN_ID}@example.com`,
};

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

function attachSessionTracker(page: Page) {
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
      database: process.env.DB_NAME || 'greencycle_db',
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
  });

  test.afterEach(async ({ page }) => {
    await captureContextCookies(page);
  });

  test.afterAll(async () => {
    if (!pool) return;
    try {
      const allRequestIds = new Set<number>(createdRequestIds);
      if (createdUserIds.length > 0) {
        const [userReqRows] = await pool.query(
          'SELECT request_id FROM pickup_requests WHERE user_id IN (?)',
          [createdUserIds]
        );
        for (const r of userReqRows) {
          allRequestIds.add(r.request_id);
        }
      }
      if (allRequestIds.size > 0) {
        const reqIdList = Array.from(allRequestIds);
        await pool.query(
          "DELETE FROM notifications WHERE related_type = 'pickup_request' AND related_id IN (?)",
          [reqIdList]
        );
        await pool.query('DELETE FROM pickup_requests WHERE request_id IN (?)', [reqIdList]);
      }
      if (createdUserIds.length > 0) {
        await pool.query('DELETE FROM notifications WHERE recipient_user_id IN (?)', [
          createdUserIds,
        ]);
        await pool.query('DELETE FROM pickup_requests WHERE user_id IN (?)', [createdUserIds]);
        await pool.query('DELETE FROM feedback WHERE user_id IN (?)', [createdUserIds]);
        await pool.query('DELETE FROM activity_logs WHERE user_id IN (?)', [createdUserIds]);
        await pool.query('DELETE FROM users WHERE user_id IN (?)', [createdUserIds]);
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

  test('Collector Portal & QR: assigned pickups, QR generation, verification without PII, and RBAC', async ({
    page,
  }) => {
    attachSessionTracker(page);
    await loginViaUi(page, EMAILS.collector);
    await expect(page).toHaveURL(/\/collector\/dashboard/);

    await page.goto('/collector/pickups');
    await expect(page.getByText('E2E Servers').first()).toBeVisible();

    await page.getByRole('button', { name: 'Details' }).first().click();
    const qrResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/collector/pickups/') && res.url().endsWith('/qr') && res.request().method() === 'POST'
    );
    await page.getByRole('button', { name: /Generate QR Code/i }).click();
    const qrResp = await qrResponsePromise;
    expect(qrResp.status()).toBe(200);
    const qrData = await qrResp.json();
    const rawToken = qrData.token || '';
    expect(rawToken.length).toBeGreaterThanOrEqual(32);
    await expect(page.locator('.qr-preview-box img')).toBeVisible();

    await page.goto('/collector/scan');
    await page.locator('#qr-token-input').fill(rawToken);
    await page.getByRole('button', { name: 'Verify QR Token' }).click();
    await expect(page.getByText('E2E Servers')).toBeVisible();
    await expect(page.getByText(EMAILS.individual)).toHaveCount(0);

    await page.goto('/manager/requests');
    await expect(page).toHaveURL(/\/unauthorized/);
    await captureContextCookies(page);
  });

  test('Manager Portal: operational dashboard, requests list, and Admin route restriction', async ({
    page,
  }) => {
    attachSessionTracker(page);
    await loginViaUi(page, EMAILS.manager);
    await expect(page).toHaveURL(/\/manager\/dashboard/);

    await page.goto('/manager/requests');
    await expect(page.getByText('E2E Servers').first()).toBeVisible();

    await page.goto('/admin/staff');
    await expect(page).toHaveURL(/\/unauthorized/);
    await page.goto('/superadmin/dashboard');
    await expect(page).toHaveURL(/\/unauthorized/);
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
});
