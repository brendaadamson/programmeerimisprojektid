import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runtimeConfig } from '../runtime-config.js';

const root = fileURLToPath(new URL('../', import.meta.url));

test('passwords, rooms, payments, stock and client data', { timeout: 20000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ajora-tools-'));
  const dbPath = join(dir, 'test.sqlite');
  // Kell on fikseeritud: esmaspäev 04.01.2027 kell 8.00 Tallinna aja järgi.
  const server = spawn(process.execPath, ['--input-type=module', '-e',
    "Date.now = () => Date.parse('2027-01-04T06:00:00Z'); await import('./server.js');"], {
    cwd: root, env: { ...process.env, HOST: '127.0.0.1', PORT: '0', AJORA_ENV: 'test', AJORA_DEMO: '0', AJORA_DB: dbPath, AJORA_TRUST_PROXY: '1' }
  });
  let db;
  t.after(async () => {
    db?.close();
    if (server.exitCode === null) { const exited = once(server, 'exit'); server.kill(); await exited; }
    rmSync(dir, { recursive: true, force: true });
  });
  const base = await new Promise((resolve, reject) => {
    let output = '';
    server.stdout.on('data', chunk => { const url = (output += chunk).match(/http:\/\/127\.0\.0\.1:\d+(?=\s)/)?.[0]; if (url) resolve(url); });
    server.once('exit', () => reject(new Error('Server stopped')));
  });
  db = new DatabaseSync(dbPath, { readOnly: true });
  let address = 0;
  const client = (company = 'proov') => {
    let cookie = '';
    const ip = `192.0.2.${++address}`;
    return async (path, body) => {
      const response = await fetch(`${base}/api/${path}${path.includes('?') ? '&' : '?'}${company ? 'company=' + company : ''}`, {
        method: body ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), Cookie: cookie, 'X-Forwarded-For': ip },
        body: body && JSON.stringify(body)
      });
      const set = response.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: response.status, data: await response.json() };
    };
  };
  const ok = async promise => { const result = await promise; assert.equal(result.status, 200, JSON.stringify(result.data)); return result.data; };
  const status = async (promise, expected) => { const result = await promise; assert.equal(result.status, expected, JSON.stringify(result.data)); };
  const owner = client(), staff = client(), account = client(), visitor = client(), rival = client('teine');
  const password = 'proovi-parool-1';
  await ok(owner('company', { slug: 'proov', name: 'Proov', email: 'owner@example.test', password }));
  assert.equal((await ok(client('')('catalog'))).business.slug, 'proov', 'single business opens without a slug');
  await ok(rival('company', { slug: 'teine', name: 'Teine', email: 'owner@example.test', password }));
  for (const name of ['Esimene', 'Teine']) await ok(owner('employee', { name }));
  for (const name of ['Tuba', 'Teine tuba']) await ok(owner('room', { name }));
  await ok(rival('room', { name: 'Võõras tuba' }));
  await ok(owner('service', { name: 'Ruumiga', minutes: 60, cents: 5000, rooms: [1] }));
  await ok(owner('service', { name: 'Ruumita', minutes: 60, cents: 3000 }));
  for (const employee of [1, 2]) for (const service of [1, 2]) await ok(owner('assignment', { employee, service }));
  for (const employee of [1, 2]) await ok(owner('hours', { employee, weekday: 1, start: 540, end: 1020 }));
  await ok(owner('staff-account', { employee: 1, email: 'staff@example.test', password }));
  await ok(staff('login', { slug: 'proov', email: 'staff@example.test', password }));
  await ok(account('register', { slug: 'proov', email: 'client@example.test', password, firstName: 'Klient', lastName: 'Kontoga', phone: '+1 202 555 0101' }));
  const today = '2027-01-04', later = '2027-01-11';
  const contact = { firstName: 'Külaline', lastName: 'Test', email: 'guest@example.test', phone: '+1 202 555 0100' };
  const slots = (service, employee, day = later) => ok(visitor(`slots?service=${service}&employee=${employee}&day=${day}`));
  const act = (id, action, data = {}, as = owner) => as('booking-action', { id, action, ...data });

  await t.test('one room is never booked twice at the same time', async () => {
    await status(owner('service', { id: 1, name: 'Ruumiga', minutes: 60, cents: 5000, rooms: [3] }), 404);
    await ok(visitor('guest-book', { service: 1, employee: 1, day: later, start: 600, contact }));
    assert.ok(!(await slots(1, 2)).includes(600) && !(await slots(1, 2)).includes(645));
    assert.ok((await slots(1, 2)).includes(660) && (await slots(2, 2)).includes(600));
    await status(owner('bookings', { service: 1, employee: 2, day: later, start: 600, newClient: contact }), 409);
    await ok(owner('service', { id: 1, name: 'Ruumiga', minutes: 60, cents: 5000, rooms: [1, 2] }));
    await ok(owner('bookings', { service: 1, employee: 2, day: later, start: 600, newClient: contact }));
    assert.deepEqual((await ok(owner('bookings'))).map(b => b.roomName).sort(), ['Teine tuba', 'Tuba']);
    await ok(owner('room', { id: 1, name: 'Tuba', active: false }));
    assert.ok(!(await slots(1, 1)).includes(570));
  });

  await t.test('deposits, full payments and cancelling', async () => {
    await status(act(1, 'payment', { cents: 5001, method: 'card' }), 409);
    await status(act(1, 'payment', { cents: 1000, method: 'bitcoin' }), 400);
    await ok(act(1, 'payment', { cents: 2000, method: 'transfer' }));
    let booking = (await ok(owner('bookings'))).find(b => b.id === 1);
    assert.deepEqual([booking.paid, booking.paidCents], [0, 2000]);
    await status(act(1, 'cancel'), 409);
    await ok(act(1, 'payment', { cents: 3000, method: 'cash' }, staff));
    booking = (await ok(owner('bookings'))).find(b => b.id === 1);
    assert.deepEqual([booking.paid, booking.paidCents], [1, 5000]);
    await status(act(2, 'payment', { cents: 100, method: 'cash' }, staff), 403);
    await ok(act(1, 'paid', { paid: false }));
    await ok(act(1, 'cancel'));
  });

  await t.test('a finished visit uses stock once and can be undone', async () => {
    await ok(owner('supplier', { name: 'Tarnija', email: 'supplier@example.test' }));
    await status(owner('supplier', { name: 'Tarnija' }), 409);
    await ok(owner('product', { name: 'Õli', supplier: 1, minimum: 3, cost: 400, price: 900 }));
    await ok(owner('product', { id: 1, name: 'Küüneõli', supplier: 1, minimum: 3, cost: 500, price: 1000 }));
    await ok(owner('movement', { product: 1, type: 'purchase', quantity: 4 }));
    assert.equal((await ok(owner('catalog'))).lowStock, 0);
    await ok(owner('service-product', { service: 2, product: 1, quantity: 2 }));
    await ok(staff('bookings', { service: 2, employee: 1, day: today, start: 600, newClient: contact }));
    const { id } = (await ok(owner('bookings'))).find(b => b.day === today);
    const stock = async () => (await ok(owner('manage'))).products[0].stock;
    await status(act(2, 'visit', { visit: 'done' }), 409);
    await ok(act(id, 'visit', { visit: 'done' }, staff));
    await ok(act(id, 'visit', { visit: 'done' }, staff));
    assert.equal(await stock(), 2);
    assert.equal((await ok(owner('catalog'))).lowStock, 1);
    assert.equal((await ok(staff('catalog'))).lowStock, 0);
    await status(act(id, 'cancel'), 409);
    await ok(act(id, 'visit', { visit: 'noshow' }, staff));
    assert.equal(await stock(), 4);
    await ok(owner('movement', { product: 1, type: 'sale', quantity: 3 }));
    const sale = (await ok(owner('manage'))).movements.find(m => m.type === 'sale');
    assert.deepEqual([sale.cents, sale.cost], [3000, 1500]);
    assert.deepEqual((await ok(act(id, 'visit', { visit: 'done' }))).shortages, ['Küüneõli']);
    await ok(owner('movement', { product: 1, type: 'count', quantity: 5 }));
    assert.equal(await stock(), 5);
    await status(rival('product', { id: 1, name: 'Võõras', minimum: 0, cost: 0, price: 0 }), 404);
  });

  await t.test('passwords can be changed and reset without exposing accounts', async () => {
    const changed = 'uus-parool-123';
    await status(account('password', { current: 'vale-parool-1', password: changed }), 403);
    await status(account('password', { current: password, password: 'lühike' }), 400);
    const other = client();
    await ok(other('login', { slug: 'proov', email: 'client@example.test', password }));
    await ok(account('password', { current: password, password: changed }));
    assert.equal((await account('bookings')).status, 200);
    await status(other('bookings'), 401);
    await status(other('login', { slug: 'proov', email: 'client@example.test', password }), 401);
    await status(visitor('forgot-password', { email: 'client@example.test' }), 409);

    const staffId = (await ok(owner('manage'))).accounts[0].id;
    await status(staff('reset-link', { user: staffId }), 403);
    await status(owner('reset-link', { user: 1 }), 409);
    await status(rival('reset-link', { user: staffId }), 404);
    const { link } = await ok(owner('reset-link', { user: staffId }));
    const token = link.split('#reset=')[1];
    await status(visitor('reset-password', { token: '0'.repeat(64), password: changed }), 404);
    await ok(visitor('reset-password', { token, password: changed }));
    await status(visitor('reset-password', { token, password: changed }), 404);
    await status(staff('bookings'), 401);
    await ok(staff('login', { slug: 'proov', email: 'staff@example.test', password: changed }));

    const output = execFileSync(process.execPath, ['tools/owner-reset.js', 'proov', 'owner@example.test'], { cwd: root, env: { ...process.env, AJORA_DB: dbPath }, encoding: 'utf8' });
    assert.match(output, /#reset=[a-f0-9]{64}/);
  });

  await t.test('client data can be exported and erased', async () => {
    await ok(account('bookings', { service: 2, employee: 2, day: later, start: 900 }));
    const copy = await ok(account('my-data'));
    assert.equal(copy.epost, 'client@example.test');
    assert.equal(copy.broneeringud.length, 1);
    const { id } = (await ok(owner('manage'))).clients.find(c => c.email === 'client@example.test');
    await status(owner('delete-client', { id }), 409);
    await ok(act((await ok(account('bookings')))[0].id, 'cancel', {}, account));
    await status(rival('delete-client', { id }), 404);
    await ok(owner('delete-client', { id }));
    await status(account('bookings'), 401);
    assert.ok(!(await ok(owner('manage'))).clients.some(c => c.id === id));
    assert.ok(!(await ok(owner('booking-clients'))).some(c => c.id === id));
    assert.ok(!JSON.stringify(await ok(owner('bookings'))).includes('client@example.test'));
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM client_profiles WHERE lastName='Kontoga'").get().n, 0);
  });

  await t.test('business contacts are public and backup is complete', async () => {
    await ok(owner('business-address', { address: 'Testi tn 1', phone: '+1 202 555 0102', email: 'info@example.test', privacy: 'Säilitame 1 aasta.' }));
    assert.equal((await ok(visitor('catalog'))).business.phone, '+1 202 555 0102');
    const folder = join(dir, 'koopiad');
    execFileSync(process.execPath, ['tools/backup.js'], { cwd: root, env: { ...process.env, AJORA_DB: dbPath, AJORA_BACKUP_DIR: folder } });
    const copy = new DatabaseSync(join(folder, readdirSync(folder)[0]), { readOnly: true });
    const count = source => source.prepare('SELECT COUNT(*) AS n FROM bookings').get().n;
    assert.equal(count(copy), count(db));
    copy.close();
  });
  await t.test('two weeks of times, whole-week hours and booking notes', async () => {
    const from = '2027-02-01';
    await ok(owner('week-hours', { employee: 2, days: [{ weekday: 1, start: 540, end: 720, pause: { start: 600, end: 630 } }] }));
    await status(owner('week-hours', { employee: 2, days: [{ weekday: 1, start: 540, end: 720, pause: { start: 700, end: 730 } }] }), 400);
    await status(staff('week-hours', { employee: 1, days: [] }), 403);
    await status(rival('week-hours', { employee: 2, days: [] }), 404);
    const all = await ok(visitor(`availability?service=2&from=${from}`));
    assert.equal(all.length, 14);
    assert.deepEqual(all[0].times.find(x => x.start === 540).employees, [1, 2]);
    const one = await ok(visitor(`availability?service=2&employee=2&from=${from}`));
    assert.deepEqual(one[0].times.map(x => x.start), [540, 630, 645, 660]);
    assert.deepEqual(one[1].times, []);
    await status(visitor(`availability?service=2&employee=2&from=${from}&team=1`), 403);
    await status(client('teine')(`availability?service=2&from=${from}`), 404);
    const { link } = await ok(visitor('guest-book', { service: 2, employee: 2, day: from, start: 540, contact, note: 'Tulen varem' }));
    assert.equal((await ok(owner('bookings'))).find(b => b.day === from).note, 'Tulen varem');
    const own = { token: link.split('#guest=')[1], action: 'availability', from };
    assert.deepEqual((await ok(visitor('guest-booking', own)))[0].times.map(x => x.start), [630, 645, 660]);
    await ok(staff('calendar-settings', { employee: 1, action: 'breaks', days: [{ weekday: 1, start: 720, end: 750 }] }));
    await status(staff('calendar-settings', { employee: 2, action: 'breaks', days: [] }), 403);
  });

  await t.test('services keep their people and rooms inside one company', async () => {
    const { id } = await ok(owner('service', { name: 'Uus', minutes: 30, cents: 100, category: 'Rühm', description: 'Kirjeldus', employees: [1], products: [{ product: 1, quantity: 2 }] }));
    const catalog = await ok(owner('catalog'));
    assert.ok(catalog.assignments.some(a => a.employee === 1 && a.service === id));
    assert.equal(catalog.services.find(x => x.id === id).category, 'Rühm');
    await status(rival('service', { name: 'Vale', minutes: 30, cents: 100, employees: [1] }), 404);
  });

  await t.test('theme and logo accept only safe values', async () => {
    await status(owner('branding', { theme: 'url(evil)' }), 400);
    await status(staff('branding', { theme: 'meri' }), 403);
    await ok(owner('branding', { theme: 'meri' }));
    await status(owner('branding', { logo: Buffer.from('<svg onload="x">').toString('base64') }), 400);
    const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(20)]);
    await ok(owner('branding', { logo: png.toString('base64') }));
    const response = await fetch(`${base}/logo?company=proov`);
    assert.equal(response.headers.get('content-type'), 'image/png');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(Buffer.from(await response.arrayBuffer()).equals(png));
    assert.equal((await ok(visitor('catalog'))).business.theme, 'meri');
    for (const path of ['/server.js', '/..%2fserver.js', '/ajora.sqlite']) assert.equal((await fetch(base + path)).status, 404);
  });
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});

test('a public server does not accept new companies unless allowed', () => {
  assert.equal(runtimeConfig({}).openSignup, true);
  const production = { AJORA_ENV: 'production', AJORA_SECURE: '1', AJORA_DB: fileURLToPath(import.meta.url) };
  assert.equal(runtimeConfig(production).openSignup, false);
  assert.equal(runtimeConfig({ ...production, AJORA_OPEN_SIGNUP: '1' }).openSignup, true);
});
