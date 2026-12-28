import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { holidayName } from '../holidays.js';

test('Estonian public holidays include the moving ones', () => {
  for (const day of ['2027-01-01', '2027-02-24', '2027-03-26', '2027-03-28', '2027-05-16', '2027-06-23', '2027-12-26', '2026-04-03', '2026-05-24']) {
    assert.ok(holidayName(day), day);
  }
  for (const day of ['2027-01-04', '2027-03-29', '2027-12-31']) assert.equal(holidayName(day), null, day);
});

test('time off, breaks, holidays and closed staff accounts', { timeout: 10000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ajora-time-off-'));
  // Kell on testis fikseeritud: esmaspäev 04.01.2027 kell 8.00 Tallinna aja järgi.
  const server = spawn(process.execPath, ['--input-type=module', '-e',
    "Date.now = () => Date.parse('2027-01-04T06:00:00Z'); await import('./server.js');"], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    env: { ...process.env, HOST: '127.0.0.1', PORT: '0', AJORA_ENV: 'test', AJORA_DEMO: '0', AJORA_DB: join(dir, 'test.sqlite') }
  });
  t.after(async () => {
    if (server.exitCode === null) { const exited = once(server, 'exit'); server.kill(); await exited; }
    rmSync(dir, { recursive: true, force: true });
  });
  const base = await new Promise((resolve, reject) => {
    let output = '';
    server.stdout.on('data', chunk => { const url = (output += chunk).match(/http:\/\/127\.0\.0\.1:\d+(?=\s)/)?.[0]; if (url) resolve(url); });
    server.once('exit', () => reject(new Error('Server stopped')));
  });
  const client = () => {
    let cookie = '';
    return async (path, body) => {
      const response = await fetch(`${base}/api/${path}${path.includes('?') ? '&' : '?'}company=proov`, {
        method: body ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), Cookie: cookie },
        body: body && JSON.stringify(body)
      });
      const set = response.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: response.status, data: await response.json() };
    };
  };
  const owner = client(), staff = client(), visitor = client();
  const ok = async promise => { const result = await promise; assert.equal(result.status, 200, JSON.stringify(result.data)); return result.data; };
  const password = 'proovi-parool-1';
  await ok(owner('company', { slug: 'proov', name: 'Proov', email: 'owner@example.test', password }));
  await ok(owner('service', { name: 'Teenus', minutes: 60, cents: 1000 }));
  for (const name of ['Esimene', 'Teine']) await ok(owner('employee', { name }));
  for (const employee of [1, 2]) {
    await ok(owner('assignment', { employee, service: 1 }));
    for (let weekday = 1; weekday <= 5; weekday++) await ok(owner('hours', { employee, weekday, start: 540, end: 1020 }));
  }
  await ok(owner('staff-account', { employee: 1, email: 'staff@example.test', password }));
  await ok(staff('login', { slug: 'proov', email: 'staff@example.test', password }));
  const slots = async (day, employee = 1) => ok(visitor(`slots?service=1&employee=${employee}&day=${day}`));
  const settings = (as, data) => as('calendar-settings', data);

  await t.test('a break blocks every overlapping start', async () => {
    await ok(settings(staff, { employee: 1, action: 'break', weekdays: [1, 2], start: 720, end: 780 }));
    const times = await slots('2027-01-05');
    assert.ok(times.includes(660) && times.includes(780));
    for (const start of [675, 720, 765]) assert.ok(!times.includes(start));
    assert.ok((await slots('2027-01-06')).includes(720));
    assert.ok((await slots('2027-01-05', 2)).includes(720));
    await ok(settings(staff, { employee: 1, action: 'remove-break', weekday: 2 }));
    assert.ok((await slots('2027-01-05')).includes(720));
  });

  await t.test('time off closes the days, keeps and reports existing bookings', async () => {
    const contact = { firstName: 'Test', lastName: 'Klient', email: 'guest@example.test', phone: '+1 202 555 0100' };
    await ok(visitor('guest-book', { service: 1, employee: 1, day: '2027-01-12', start: 600, contact }));
    const added = await ok(settings(staff, { employee: 1, action: 'time-off', firstDay: '2027-01-11', lastDay: '2027-01-13' }));
    assert.equal(added.conflicts, 1);
    assert.deepEqual(await slots('2027-01-11'), []);
    assert.deepEqual(await slots('2027-01-13'), []);
    assert.ok((await slots('2027-01-14')).length && (await slots('2027-01-11', 2)).length);
    assert.equal((await visitor('guest-book', { service: 1, employee: 1, day: '2027-01-11', start: 600, contact })).status, 409);
    assert.equal((await ok(owner('bookings')))[0].status, 'confirmed');
    assert.equal((await settings(staff, { employee: 1, action: 'time-off', firstDay: '2027-02-02', lastDay: '2027-02-01' })).status, 400);
    assert.equal((await settings(staff, { employee: 2, action: 'time-off', firstDay: '2027-02-01', lastDay: '2027-02-01' })).status, 403);
    const [{ id }] = (await ok(settings(staff))).employees[0].timeOff;
    assert.equal((await settings(owner, { employee: 2, action: 'remove-time-off', timeOff: id })).status, 404);
    await ok(settings(staff, { employee: 1, action: 'remove-time-off', timeOff: id }));
    assert.ok((await slots('2027-01-11')).length);
  });

  await t.test('only the owner closes the whole business and controls holidays', async () => {
    const closure = { employee: null, action: 'time-off', firstDay: '2027-01-20', lastDay: '2027-01-20' };
    assert.equal((await settings(staff, closure)).status, 403);
    assert.equal((await settings(staff, { employee: null, action: 'holidays', closeOnHolidays: false })).status, 403);
    await ok(settings(owner, closure));
    assert.deepEqual([await slots('2027-01-20'), await slots('2027-01-20', 2)], [[], []]);
    assert.deepEqual(await slots('2027-02-24'), []);
    assert.ok((await ok(settings(staff))).holidays.some(x => x.day === '2027-02-24' && x.name === 'Iseseisvuspäev'));
    await ok(settings(owner, { employee: null, action: 'holidays', closeOnHolidays: false }));
    assert.ok((await slots('2027-02-24')).length);
  });

  await t.test('a deactivated staff member loses access at once and regains it when reactivated', async () => {
    assert.equal((await staff('bookings')).status, 200);
    await ok(owner('employee', { id: 1, name: 'Esimene', active: false }));
    assert.equal((await staff('bookings')).status, 401);
    const login = { slug: 'proov', email: 'staff@example.test', password };
    assert.equal((await staff('login', login)).status, 403);
    assert.equal((await staff('login', { ...login, password: 'vale-parool-123' })).status, 401);
    assert.equal((await owner('bookings')).status, 200);
    await ok(owner('employee', { id: 1, name: 'Esimene', active: true }));
    await ok(staff('login', login));
    assert.equal((await staff('bookings')).status, 200);
  });
});
