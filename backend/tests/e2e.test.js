const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const testDbPath = path.join(os.tmpdir(), `plantcare-e2e-${Date.now()}.db`);
process.env.DB_PATH = testDbPath;
process.env.JWT_SECRET = 'test_jwt_secret_for_e2e_12345';
process.env.APP_TIMEZONE = 'Asia/Kolkata';
process.env.CORS_ORIGIN = '*';

const { createApp } = require('../server');
const { closeDatabase, getDb } = require('../config/database');
const notificationService = require('../services/notificationService');
const reminderService = require('../services/reminderService');

async function api(baseUrl, endpoint, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function fetchText(baseUrl, endpoint) {
  const res = await fetch(`${baseUrl}${endpoint}`);
  const text = await res.text();
  return { status: res.status, contentType: res.headers.get('content-type') || '', text };
}

async function runTests() {
  let server = null;
  let baseUrl = '';

  const startTestServer = async () => {
    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  };

  const stopTestServer = async () => {
    notificationService.stopScheduler();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
      server = null;
    }
    closeDatabase();
  };

  try {
    await startTestServer();

    console.log('1. Testing health endpoint, unknown API 404, and SQLite schema/FK enforcement...');
    const health = await api(baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'healthy');

    const unknownApi = await api(baseUrl, '/api/unknown-endpoint');
    assert.equal(unknownApi.status, 404);
    assert.equal(unknownApi.data.success, false);

    const dbInit = getDb();
    const fkPragma = dbInit.prepare('PRAGMA foreign_keys;').get();
    assert.equal(fkPragma.foreign_keys, 1, 'SQLite foreign_keys PRAGMA must be enabled');

    const tables = dbInit
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((r) => r.name);
    for (const expectedTable of ['users', 'plants', 'reminders', 'notifications', 'push_subscriptions']) {
      assert.ok(tables.includes(expectedTable), `Table ${expectedTable} must exist`);
    }

    console.log('2. Testing auth endpoints (register, login, profile, timezone update, logout)...');
    const mismatchReg = await api(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Bad Confirm',
        email: 'badconfirm@example.com',
        password: 'Password123',
        confirmPassword: 'Password999'
      }
    });
    assert.equal(mismatchReg.status, 400);

    const regA = await api(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Alice Gardener',
        email: 'alice@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        timezone: 'Asia/Kolkata'
      }
    });
    assert.equal(regA.status, 201);
    assert.ok(regA.data.token);
    assert.equal(regA.data.user.password_hash, undefined);
    assert.equal(regA.data.user.email, 'alice@example.com');
    const userAId = regA.data.user.id;

    // Duplicate email rejected
    const dupReg = await api(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Alice Two',
        email: 'alice@example.com',
        password: 'Password123',
        confirmPassword: 'Password123'
      }
    });
    assert.equal(dupReg.status, 409);

    // Invalid login rejected
    const badLogin = await api(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'alice@example.com', password: 'WrongPassword' }
    });
    assert.equal(badLogin.status, 401);

    // Valid login
    const loginA = await api(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'alice@example.com', password: 'Password123' }
    });
    assert.equal(loginA.status, 200);
    assert.equal(loginA.data.user.password_hash, undefined);
    const tokenA = loginA.data.token;

    // Profile GET and PUT (timezone)
    const profileA = await api(baseUrl, '/api/auth/profile', { token: tokenA });
    assert.equal(profileA.status, 200);
    assert.equal(profileA.data.user.name, 'Alice Gardener');
    assert.equal(profileA.data.user.password_hash, undefined);

    const updateTz = await api(baseUrl, '/api/auth/profile', {
      method: 'PUT',
      token: tokenA,
      body: { timezone: 'UTC' }
    });
    assert.equal(updateTz.status, 200);
    assert.equal(updateTz.data.user.timezone, 'UTC');

    // Restore timezone to Asia/Kolkata
    const restoreTz = await api(baseUrl, '/api/auth/profile', {
      method: 'PUT',
      token: tokenA,
      body: { timezone: 'Asia/Kolkata' }
    });
    assert.equal(restoreTz.status, 200);
    assert.equal(restoreTz.data.user.timezone, 'Asia/Kolkata');

    // Logout endpoint
    const logoutRes = await api(baseUrl, '/api/auth/logout', { method: 'POST', token: tokenA });
    assert.equal(logoutRes.status, 200);
    assert.equal(logoutRes.data.success, true);

    // Register User B for cross-user isolation tests
    const regB = await api(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Bob Botanist',
        email: 'bob@example.com',
        password: 'Password123',
        confirmPassword: 'Password123'
      }
    });
    assert.equal(regB.status, 201);
    const tokenB = regB.data.token;

    // Unauthenticated access rejected
    const unauth = await api(baseUrl, '/api/plants');
    assert.equal(unauth.status, 401);

    console.log('3. Testing plant Add, View, Edit, Delete, Search, Filter, Validation & Seeding...');
    const badImagePlant = await api(baseUrl, '/api/plants', {
      method: 'POST',
      token: tokenA,
      body: {
        plant_name: 'Unsafe Plant',
        category: 'Indoor',
        image: 'javascript:alert(1)'
      }
    });
    assert.equal(badImagePlant.status, 400);

    const addPlant = await api(baseUrl, '/api/plants', {
      method: 'POST',
      token: tokenA,
      body: {
        plant_name: 'Monstera Deliciosa',
        plant_type: 'Monstera deliciosa',
        category: 'Indoor',
        image: '/assets/images/money-plant.svg',
        notes: 'Bright indirect light',
        created_at: '2026-12-01'
      }
    });
    assert.equal(addPlant.status, 201);
    const monsteraId = addPlant.data.plant.id;

    // View single plant (GET /api/plants/:id)
    const viewPlant = await api(baseUrl, `/api/plants/${monsteraId}`, { token: tokenA });
    assert.equal(viewPlant.status, 200);
    assert.equal(viewPlant.data.plant.plant_name, 'Monstera Deliciosa');
    assert.equal(viewPlant.data.plant.plant_type, 'Monstera deliciosa');
    assert.equal(viewPlant.data.plant.category, 'Indoor');

    // Invalid plant ID rejected with 400
    const badPlantId = await api(baseUrl, '/api/plants/abc', { token: tokenA });
    assert.equal(badPlantId.status, 400);

    // Edit plant (PUT /api/plants/:id)
    const editPlant = await api(baseUrl, `/api/plants/${monsteraId}`, {
      method: 'PUT',
      token: tokenA,
      body: {
        plant_name: 'Monstera Thai',
        plant_type: 'Monstera thai constellation',
        category: 'Foliage',
        notes: 'Mist weekly'
      }
    });
    assert.equal(editPlant.status, 200);
    assert.equal(editPlant.data.plant.plant_name, 'Monstera Thai');
    assert.equal(editPlant.data.plant.category, 'Foliage');

    // Cross-user isolation on plant
    const crossPlant = await api(baseUrl, `/api/plants/${monsteraId}`, { token: tokenB });
    assert.equal(crossPlant.status, 404);

    // Seed sample plants + idempotency
    const seedRes = await api(baseUrl, '/api/plants/seed', { method: 'POST', token: tokenA });
    assert.equal(seedRes.status, 201);
    assert.equal(seedRes.data.inserted_count, 7);

    const seedAgain = await api(baseUrl, '/api/plants/seed', { method: 'POST', token: tokenA });
    assert.equal(seedAgain.status, 200);
    assert.equal(seedAgain.data.inserted_count, 0);

    // Search & Category filter
    const searchRes = await api(baseUrl, '/api/plants?search=Tulsi', { token: tokenA });
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.data.plants.length, 1);
    assert.equal(searchRes.data.plants[0].plant_name, 'Tulsi');

    const herbFilter = await api(baseUrl, '/api/plants?category=Herb', { token: tokenA });
    assert.equal(herbFilter.status, 200);
    assert.ok(herbFilter.data.plants.some((p) => p.plant_name === 'Tulsi'));

    console.log('4. Testing reminders (Create, View, Update, Filters, Timezone, Notifications)...');
    const badDateRem = await api(baseUrl, '/api/reminders', {
      method: 'POST',
      token: tokenA,
      body: {
        plant_id: monsteraId,
        activity: 'Watering',
        due_date: '2026-02-30',
        due_time: '09:00'
      }
    });
    assert.equal(badDateRem.status, 400);

    const nowTz = reminderService.getNowInTimezone('Asia/Kolkata');
    const offsetDate = (days) => {
      const [y, m, d] = nowTz.date.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d + days));
      return dt.toISOString().slice(0, 10);
    };

    // Upcoming reminder (tomorrow, weekly)
    const upRes = await api(baseUrl, '/api/reminders', {
      method: 'POST',
      token: tokenA,
      body: {
        plant_id: monsteraId,
        activity: 'Watering',
        due_date: offsetDate(1),
        due_time: '09:30',
        repeat_frequency: 'weekly',
        notes: 'Check moisture first'
      }
    });
    assert.equal(upRes.status, 201);
    assert.equal(upRes.data.reminder.status, 'upcoming');
    const upcomingId = upRes.data.reminder.id;

    // View single reminder (GET /api/reminders/:id)
    const viewRem = await api(baseUrl, `/api/reminders/${upcomingId}`, { token: tokenA });
    assert.equal(viewRem.status, 200);
    assert.equal(viewRem.data.reminder.activity, 'Watering');

    // Update reminder (PUT /api/reminders/:id)
    const editRem = await api(baseUrl, `/api/reminders/${upcomingId}`, {
      method: 'PUT',
      token: tokenA,
      body: {
        activity: 'Deep Watering',
        due_time: '10:15',
        notes: 'Updated notes'
      }
    });
    assert.equal(editRem.status, 200);
    assert.equal(editRem.data.reminder.activity, 'Deep Watering');
    assert.equal(editRem.data.reminder.due_time, '10:15');
    assert.equal(editRem.data.reminder.notes, 'Updated notes');

    // Overdue reminder (yesterday, monthly) -> triggers 1 overdue notification
    const ovRes = await api(baseUrl, '/api/reminders', {
      method: 'POST',
      token: tokenA,
      body: {
        plant_id: monsteraId,
        activity: 'Fertilizing',
        due_date: offsetDate(-1),
        due_time: '08:00',
        repeat_frequency: 'monthly',
        notes: 'Liquid NPK'
      }
    });
    assert.equal(ovRes.status, 201);
    assert.equal(ovRes.data.reminder.status, 'overdue');
    assert.equal(ovRes.data.reminder.alerted, true);
    const overdueId = ovRes.data.reminder.id;

    // Due-now reminder (exact current minute in Asia/Kolkata)
    const dueRes = await api(baseUrl, '/api/reminders', {
      method: 'POST',
      token: tokenA,
      body: {
        plant_id: monsteraId,
        activity: 'Leaf Cleaning',
        due_date: nowTz.date,
        due_time: nowTz.time,
        repeat_frequency: 'daily'
      }
    });
    assert.equal(dueRes.status, 201);
    assert.ok(['due', 'overdue'].includes(dueRes.data.reminder.status));
    const dueId = dueRes.data.reminder.id;

    // Scheduler non-duplication check
    notificationService.processDueReminders();
    notificationService.processDueReminders();

    const notifRes = await api(baseUrl, '/api/notifications', { token: tokenA });
    assert.equal(notifRes.status, 200);
    assert.equal(notifRes.data.notifications.filter((n) => n.reminder_id === overdueId).length, 1);
    assert.equal(notifRes.data.notifications.filter((n) => n.reminder_id === dueId).length, 1);
    assert.equal(notifRes.data.notifications.filter((n) => n.reminder_id === upcomingId).length, 0);

    // Reminder filters: upcoming, due_today, overdue, plant_id
    const fUpcoming = await api(baseUrl, '/api/reminders?filter=upcoming', { token: tokenA });
    assert.ok(fUpcoming.data.reminders.some((r) => r.id === upcomingId));
    const fDueToday = await api(baseUrl, '/api/reminders?filter=due_today', { token: tokenA });
    assert.ok(fDueToday.data.reminders.some((r) => r.id === dueId));
    const fOverdue = await api(baseUrl, '/api/reminders?filter=overdue', { token: tokenA });
    assert.ok(fOverdue.data.reminders.some((r) => r.id === overdueId));
    const fPlant = await api(baseUrl, `/api/reminders?plant_id=${monsteraId}`, { token: tokenA });
    assert.equal(fPlant.data.reminders.length, 3);

    // Cross-user isolation on reminder
    const crossRem = await api(baseUrl, `/api/reminders/${upcomingId}`, { token: tokenB });
    assert.equal(crossRem.status, 404);
    const crossCreateRem = await api(baseUrl, '/api/reminders', {
      method: 'POST',
      token: tokenB,
      body: {
        plant_id: monsteraId,
        activity: 'Watering',
        due_date: offsetDate(1),
        due_time: '10:00'
      }
    });
    assert.equal(crossCreateRem.status, 404);

    console.log('5. Testing completing recurring reminders (weekly, daily, monthly clamping)...');
    // Weekly completion
    const comp1 = await api(baseUrl, `/api/reminders/${upcomingId}/complete`, {
      method: 'PATCH',
      token: tokenA
    });
    assert.equal(comp1.status, 200);
    assert.equal(comp1.data.reminder.completed, true);
    assert.ok(comp1.data.next_reminder);
    assert.equal(comp1.data.next_reminder.due_date, offsetDate(8));
    const nextRecurringId = comp1.data.next_reminder.id;

    // Idempotent second completion must not duplicate next occurrence
    const comp2 = await api(baseUrl, `/api/reminders/${upcomingId}/complete`, {
      method: 'PATCH',
      token: tokenA
    });
    assert.equal(comp2.status, 200);
    assert.equal(comp2.data.next_reminder, null);

    // Daily & Monthly next occurrence unit checks
    assert.deepEqual(
      reminderService.computeNextOccurrence('2026-12-31', '08:00', 'daily'),
      { dueDate: '2027-01-01', dueTime: '08:00' }
    );
    assert.deepEqual(
      reminderService.computeNextOccurrence('2026-01-31', '09:00', 'monthly'),
      { dueDate: '2026-02-28', dueTime: '09:00' }
    );

    // Completed filter check & completed reminder never gets due notification
    const fCompleted = await api(baseUrl, '/api/reminders?filter=completed', { token: tokenA });
    assert.ok(fCompleted.data.reminders.some((r) => r.id === upcomingId));
    notificationService.processDueReminders();
    const afterCompNotifs = await api(baseUrl, '/api/notifications', { token: tokenA });
    assert.equal(
      afterCompNotifs.data.notifications.filter(
        (n) => n.reminder_id === upcomingId && (n.type === 'due' || n.type === 'overdue')
      ).length,
      0
    );

    console.log('6. Testing dashboard, calendar query, and notification read / read-all / subscribe...');
    const statsRes = await api(baseUrl, '/api/dashboard/stats', { token: tokenA });
    assert.equal(statsRes.status, 200);
    assert.equal(statsRes.data.stats.total_plants, 8);
    assert.equal(statsRes.data.stats.completed_tasks, 1);
    assert.equal(statsRes.data.stats.total_reminders, 4);

    const dashUpcoming = await api(baseUrl, '/api/dashboard/upcoming', { token: tokenA });
    assert.equal(dashUpcoming.status, 200);
    assert.ok(dashUpcoming.data.reminders.some((r) => r.id === nextRecurringId));

    const dashOverdue = await api(baseUrl, '/api/dashboard/overdue', { token: tokenA });
    assert.equal(dashOverdue.status, 200);
    assert.ok(dashOverdue.data.reminders.some((r) => r.id === overdueId));

    const monthParam = nowTz.date.slice(0, 7);
    const calRes = await api(baseUrl, `/api/reminders?month=${monthParam}`, { token: tokenA });
    assert.equal(calRes.status, 200);
    assert.ok(calRes.data.reminders.length >= 1);

    const firstNotifId = notifRes.data.notifications[0].id;
    const readRes = await api(baseUrl, `/api/notifications/${firstNotifId}/read`, {
      method: 'PATCH',
      token: tokenA
    });
    assert.equal(readRes.status, 200);
    assert.equal(readRes.data.notification.is_read, true);

    const readAllRes = await api(baseUrl, '/api/notifications/read-all', {
      method: 'PATCH',
      token: tokenA
    });
    assert.equal(readAllRes.status, 200);
    const postReadAll = await api(baseUrl, '/api/notifications', { token: tokenA });
    assert.equal(postReadAll.data.unread_count, 0);

    const subRes = await api(baseUrl, '/api/notifications/subscribe', {
      method: 'POST',
      token: tokenA,
      body: { endpoint: 'browser://test-e2e', permission: 'granted' }
    });
    assert.equal(subRes.status, 201);

    console.log('7. Testing delete reminder, delete plant cascade cleanup, and SQLite row verification...');
    const delRem = await api(baseUrl, `/api/reminders/${dueId}`, {
      method: 'DELETE',
      token: tokenA
    });
    assert.equal(delRem.status, 200);

    const afterDelRemGet = await api(baseUrl, `/api/reminders/${dueId}`, { token: tokenA });
    assert.equal(afterDelRemGet.status, 404);

    const db = getDb();
    assert.equal(
      db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE reminder_id = ?').get(dueId).c,
      0
    );

    const tempPlantRes = await api(baseUrl, '/api/plants', {
      method: 'POST',
      token: tokenA,
      body: { plant_name: 'Temp Fern', category: 'Indoor' }
    });
    const tempPlantId = tempPlantRes.data.plant.id;
    const tempRemRes = await api(baseUrl, '/api/reminders', {
      method: 'POST',
      token: tokenA,
      body: {
        plant_id: tempPlantId,
        activity: 'Watering',
        due_date: offsetDate(-2),
        due_time: '07:00'
      }
    });
    const tempRemId = tempRemRes.data.reminder.id;

    const delTempPlant = await api(baseUrl, `/api/plants/${tempPlantId}`, {
      method: 'DELETE',
      token: tokenA
    });
    assert.equal(delTempPlant.status, 200);

    const getDeletedPlant = await api(baseUrl, `/api/plants/${tempPlantId}`, { token: tokenA });
    assert.equal(getDeletedPlant.status, 404);

    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM reminders WHERE id = ?').get(tempRemId).c, 0);
    assert.equal(
      db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE reminder_id = ?').get(tempRemId).c,
      0
    );
    assert.equal(
      db.prepare('SELECT COUNT(*) AS c FROM push_subscriptions WHERE user_id = ?').get(userAId).c,
      1
    );

    console.log('8. Testing frontend-backend static serving & integration assets...');
    const frontendAssets = [
      '/index.html',
      '/login.html',
      '/register.html',
      '/dashboard.html',
      '/plants.html',
      '/reminders.html',
      '/calendar.html',
      '/notifications.html',
      '/css/style.css',
      '/css/dashboard.css',
      '/css/responsive.css',
      '/js/api.js',
      '/js/auth.js',
      '/js/dashboard.js',
      '/js/plants.js',
      '/js/reminders.js',
      '/js/calendar.js',
      '/js/notifications.js',
      '/service-worker.js',
      '/assets/images/money-plant.svg',
      '/assets/icons/plantcare-icon.svg'
    ];
    for (const assetPath of frontendAssets) {
      const asset = await fetchText(baseUrl, assetPath);
      assert.equal(asset.status, 200, `Frontend asset ${assetPath} must return 200`);
      assert.ok(asset.text.length > 0, `Frontend asset ${assetPath} must be non-empty`);
    }

    console.log('9. Testing SQLite database persistence across full server restart...');
    await stopTestServer();
    await startTestServer();

    const postRestartPlants = await api(baseUrl, '/api/plants', { token: tokenA });
    assert.equal(postRestartPlants.status, 200);
    assert.equal(postRestartPlants.data.plants.length, 8);

    const postRestartPlant = await api(baseUrl, `/api/plants/${monsteraId}`, { token: tokenA });
    assert.equal(postRestartPlant.status, 200);
    assert.equal(postRestartPlant.data.plant.plant_name, 'Monstera Thai');

    const postRestartStats = await api(baseUrl, '/api/dashboard/stats', { token: tokenA });
    assert.equal(postRestartStats.status, 200);
    assert.equal(postRestartStats.data.stats.total_plants, 8);
    assert.equal(postRestartStats.data.stats.completed_tasks, 1);

    console.log('ALL E2E TESTS PASSED SUCCESSFULLY!');
  } finally {
    await stopTestServer();
    for (const suffix of ['', '-shm', '-wal']) {
      const f = `${testDbPath}${suffix}`;
      if (fs.existsSync(f)) {
        try {
          fs.unlinkSync(f);
        } catch {
          // ignore cleanup lock
        }
      }
    }
  }
}

runTests().catch((err) => {
  console.error('E2E TEST FAILED:', err);
  process.exit(1);
});
