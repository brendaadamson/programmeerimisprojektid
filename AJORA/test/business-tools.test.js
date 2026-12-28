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
  await ok(account('register', { slug: 'proov', email: 'client@example.test', password, firstName: 'Klient', lastName: 'Kontoga', phone: '+1 202 555 0101', birthDate: '1990-05-17' }));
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
    await status(staff('week-hours', { employee: 2, days: [] }), 403);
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

  await t.test('team books outside public hours, clients see only public times', async () => {
    const sunday = '2027-02-07', monday = '2027-02-08';
    const policy = { employee: 2, action: 'policy', minNoticeHours: 0, allowSameDay: true, maxAdvanceDays: null };
    assert.deepEqual(await slots(2, 2, sunday), []);
    await ok(owner('bookings', { service: 2, employee: 2, day: sunday, start: 1200, newClient: contact }));
    await status(owner('bookings', { service: 2, employee: 2, day: sunday, start: 1230, newClient: contact }), 409);
    await status(visitor('guest-book', { service: 2, employee: 2, day: sunday, start: 600, contact }), 409);
    const team = await ok(owner(`availability?service=2&employee=2&from=${sunday}&team=1`));
    assert.ok(team[0].times.every(x => x.outside));
    assert.ok(!team[1].times.find(x => x.start === 540).outside && team[1].times.find(x => x.start === 780).outside);
    assert.ok((await slots(2, 2, monday)).length);
    await ok(owner('calendar-settings', { ...policy, online: false }));
    assert.deepEqual(await slots(2, 2, monday), []);
    assert.equal((await ok(visitor('catalog'))).employees.find(e => e.id === 2).online, 0);
    await status(visitor('guest-book', { service: 2, employee: 2, day: monday, start: 540, contact }), 409);
    await ok(owner('bookings', { service: 2, employee: 2, day: monday, start: 540, newClient: contact }));
    await ok(owner('calendar-settings', { ...policy, online: true }));

    const { id } = (await ok(owner('bookings'))).find(b => b.day === sunday);
    await ok(act(id, 'move', { day: monday, start: 1080 }));
    await status(act(id, 'move', { day: monday, start: 540 }), 409);
    await ok(act(id, 'move', { day: '2027-01-03', start: 600 }));
    await ok(act(id, 'move', { day: today, start: 420 }));
    await ok(act(id, 'move', { day: monday, start: 1080 }));
    await ok(act(id, 'move', { day: monday, start: 1080, employee: 1 }));
    assert.equal((await ok(staff('bookings'))).find(b => b.id === id).employee, 1);
    await status(act(id, 'move', { day: monday, start: 1080, employee: 2 }, staff), 403);
    await status(act(id, 'move', { day: monday, start: 1080, employee: 999 }), 404);
  });

  await t.test('service list, add-ons and prices that are not set yet', async () => {
    const { added } = await ok(rival('import-services', { people: {} }));
    assert.equal(added, 46);
    assert.equal((await ok(rival('import-services', { people: {} }))).added, 0);
    await status(rival('import-services', { people: { Massaaž: [1] } }), 200);
    await ok(owner('import-services', { people: { Küüned: [1] }, hideOthers: true }));
    const data = await ok(owner('manage'));
    assert.equal(data.services.find(x => x.name === 'Ruumita').active, 0);
    const gel = data.services.find(x => x.name === 'Geellakk'), spa = data.services.find(x => x.name === 'Spa maniküür'), french = data.addons[0];
    assert.deepEqual(data.serviceAddons.filter(x => x.addon === french.id).length, 3);
    const day = '2027-03-01';
    const longer = await ok(visitor(`availability?service=${gel.id}&from=${day}&addons=${french.id}`));
    assert.equal(longer[0].times.at(-1).start, 1020 - gel.minutes - french.minutes);
    await status(visitor('guest-book', { service: spa.id, employee: 1, day, start: 600, addons: [french.id], contact }), 409);
    await ok(visitor('guest-book', { service: gel.id, employee: 1, day, start: 540, addons: [french.id], contact }));
    let b = (await ok(owner('bookings'))).find(x => x.day === day);
    assert.deepEqual([b.serviceName, b.end - b.start, b.priced], ['Geellakk + Prantsuse maniküür', gel.minutes + french.minutes, 0]);
    await status(act(b.id, 'paid', { paid: true }), 409);
    await ok(act(b.id, 'price', { cents: 4200 }));
    await ok(act(b.id, 'payment', { cents: 4200, method: 'card' }));
    await status(act(b.id, 'price', { cents: 100 }), 409);
    await ok(act(b.id, 'move', { day, start: 1140 }));
    await ok(owner('price-list', { services: [{ id: gel.id, minutes: 70, cents: 3000 }], addons: [{ id: french.id, minutes: 15, cents: 500 }] }));
    await status(rival('price-list', { services: [{ id: gel.id, minutes: 70, cents: 1 }], addons: [] }), 404);
    await ok(visitor('guest-book', { service: gel.id, employee: 1, day, start: 540, addons: [french.id], contact }));
    b = (await ok(owner('bookings'))).find(x => x.day === day && x.start === 540);
    assert.deepEqual([b.cents, b.priced], [3500, 1]);
  });

  await t.test('employees get their room automatically and cannot share it on one day', async () => {
    const day = '2027-04-05', next = '2027-04-06';
    const service = (await ok(owner('manage'))).services.find(x => x.name === 'Kiirmaniküür').id;
    await ok(owner('service', { id: service, name: 'Kiirmaniküür', minutes: 30, cents: 1000, employees: [1, 2] }));
    const book = (as, employee, date, start) => as('bookings', { service, employee, day: date, start, newClient: contact });
    await ok(book(owner, 1, day, 600));
    const { id: room } = await ok(owner('room', { name: 'Ühine', daily: true, employees: [2] }));
    assert.equal((await ok(staff('calendar-settings', { employee: 1, action: 'rooms', rooms: [room] }))).missing, 1, 'an older time collides with the other employee\'s day');
    await status(staff('calendar-settings', { employee: 2, action: 'rooms', rooms: [] }), 403);
    await status(staff('calendar-settings', { employee: 1, action: 'rooms', rooms: [3] }), 404);
    const mine = (await ok(owner('bookings'))).find(b => b.day === day);
    assert.equal(mine.roomName, 'Ühine', 'existing future bookings get the room');
    const refused = await book(owner, 2, day, 900);
    assert.equal(refused.status, 409);
    assert.match(refused.data.error, /Ühine: sel päeval töötab seal Esimene/);
    const team = await ok(owner(`availability?service=${service}&employee=2&from=${day}&team=1`));
    assert.deepEqual([team[0].times.length, Boolean(team[0].note), team[1].times.length > 0], [0, true, true]);
    assert.ok(!JSON.stringify(await ok(visitor(`availability?service=${service}&employee=2&from=${day}`))).includes('Esimene'));
    await ok(book(staff, 1, day, 900));
    await ok(book(owner, 2, next, 600));
    await status(act(mine.id, 'move', { day: next, start: 900 }), 409);
    await ok(owner('room', { id: room, name: 'Ühine', daily: false, employees: [1, 2] }));
    await ok(book(owner, 2, day, 700 - 700 % 15));
    await status(book(owner, 2, day, 900), 409);
    assert.ok((await ok(owner('room', { id: room, name: 'Ühine', daily: true, employees: [1, 2] }))).missing > 0);
  });

  await t.test('employee photo is public, replaceable and editable only by the person or the owner', async () => {
    const jpg = Buffer.concat([Buffer.from('ffd8ffe0', 'hex'), Buffer.alloc(30)]), photo = jpg.toString('base64');
    await status(visitor('employee-photo', { employee: 1, photo }), 401);
    await status(staff('employee-photo', { employee: 2, photo }), 403);
    await status(rival('employee-photo', { employee: 1, photo }), 404);
    await status(staff('employee-photo', { employee: 1, photo: Buffer.from('<svg/>').toString('base64') }), 400);
    await ok(staff('employee-photo', { employee: 1, photo }));
    assert.ok((await ok(visitor('catalog'))).employees.find(e => e.id === 1).photo > 0);
    const response = await fetch(`${base}/photo?employee=1`);
    assert.equal(response.headers.get('content-type'), 'image/jpeg');
    assert.ok(Buffer.from(await response.arrayBuffer()).equals(jpg));
    await ok(owner('employee-photo', { employee: 1, photo: null }));
    assert.equal((await fetch(`${base}/photo?employee=1`)).status, 404);
  });

  await t.test('each employee can have own prices and durations for the same service', async () => {
    const data = await ok(owner('manage'));
    const service = data.services.find(x => x.name === 'Kiirmaniküür').id, gel = data.services.find(x => x.name === 'Geellakk'), french = data.addons[0].id;
    await ok(owner('service', { id: gel.id, name: gel.name, minutes: 60, cents: 3000, employees: [1, 2] }));
    await status(staff('employee-prices', { employee: 2, services: [], addons: [] }), 403);
    await status(rival('employee-prices', { employee: 1, services: [], addons: [] }), 404);
    await ok(staff('employee-prices', { employee: 1, services: [{ id: gel.id, minutes: 90, cents: 4500 }], addons: [{ id: french, minutes: 30, cents: 900 }] }));
    const day = '2027-05-03';
    const book = (employee, start) => owner('bookings', { service: gel.id, employee, day, start, addons: [french], newClient: contact });
    await ok(owner('room', { id: 2, name: 'Teine tuba', daily: false }));
    for (const x of (await ok(owner('manage'))).rooms) await ok(owner('room', { id: x.id, name: x.name, daily: false, active: Boolean(x.active) }));
    const both = await ok(visitor(`availability?service=${gel.id}&from=${day}&addons=${french}`));
    assert.equal(both[0].times.filter(x => x.employees.includes(1)).at(-1).start, 1020 - 120);
    await ok(book(1, 540)); await ok(book(2, 700 + 20));
    const [first, second] = (await ok(owner('bookings'))).filter(b => b.day === day).sort((a, b) => a.start - b.start);
    assert.deepEqual([first.end - first.start, first.cents], [120, 5400]);
    assert.deepEqual([second.end - second.start, second.cents], [75, 3500]);
    await ok(owner('service', { id: gel.id, name: gel.name, minutes: 60, cents: 3000, employees: [1] }));
    assert.equal((await ok(owner('catalog'))).assignments.find(a => a.employee === 1 && a.service === gel.id).cents, 4500, 'editing the service keeps own prices');
    await ok(staff('employee-prices', { employee: 1, services: [{ id: gel.id, minutes: null, cents: null }], addons: [] }));
    assert.equal((await ok(owner('catalog'))).assignments.find(a => a.employee === 1 && a.service === gel.id).cents, null);

    await status(staff('delete-service', { id: service }), 403);
    await status(rival('delete-service', { id: service }), 404);
    await status(owner('delete-service', { id: gel.id }), 409);
    const { id: temporary } = await ok(owner('service', { name: 'Ajutine', minutes: 30, cents: 100, employees: [1] }));
    await ok(owner('delete-service', { id: temporary }));
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM services WHERE id=?').get(temporary).n, 0);
    for (const b of (await ok(owner('bookings'))).filter(b => b.service === gel.id && b.status === 'confirmed')) { await ok(act(b.id, 'paid', { paid: false })); await ok(act(b.id, 'cancel')); }
    await ok(owner('delete-service', { id: gel.id }));
    assert.ok(!(await ok(owner('manage'))).services.some(x => x.id === gel.id));
    assert.ok((await ok(owner('bookings'))).some(b => b.service === gel.id), 'history stays');
    await ok(owner('delete-addon', { id: french }));
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  });

  await t.test('employee profile: own services, time for the client, working time and price', async () => {
    const { id: service } = await ok(owner('service', { name: 'Profiili teenus', minutes: 60, cents: 2000, employees: [] }));
    const others = (await ok(staff('catalog'))).assignments.filter(a => a.employee === 1).map(a => ({ id: a.service, minutes: a.minutes, work: null, cents: a.cents }));
    const profile = item => ({ employee: 1, services: [...others, { id: service, ...item }], addons: [] });
    await status(staff('employee-services', { ...profile({ minutes: 60, work: 75, cents: 1 }), employee: 2 }), 403);
    await status(rival('employee-services', profile({ minutes: 60, work: 75, cents: 1 })), 404);
    await status(staff('employee-services', profile({ minutes: 60, work: 45, cents: 1 })), 400);
    await ok(staff('employee-services', profile({ minutes: 45, work: 75, cents: 2600 })));
    await ok(staff('week-hours', { employee: 1, days: [{ weekday: 1, start: 600, end: 840 }] }));
    const day = '2027-06-07';
    const times = (await ok(visitor(`availability?service=${service}&from=${day}`)))[0].times.map(x => x.start);
    assert.deepEqual([times[0], times.at(-1)], [600, 840 - 75], 'working time must fit into the day');
    const { link } = await ok(visitor('guest-book', { service, employee: 1, day, start: 600, contact }));
    const token = link.split('#guest=')[1];
    const seen = await ok(visitor('guest-booking', { token, action: 'view' }));
    assert.deepEqual([seen.end, seen.cents], [645, 2600], 'the client sees only the client time');
    const booked = (await ok(staff('bookings'))).find(b => b.day === day);
    assert.deepEqual([booked.end, booked.clientEnd], [675, 645]);
    await status(owner('bookings', { service, employee: 1, day, start: 660, newClient: contact }), 409);
    const moved = await ok(visitor('guest-booking', { token, action: 'move', day, start: 705 }));
    assert.equal(moved.end, 750);
    assert.equal((await ok(staff('bookings'))).find(b => b.day === day).end, 780);
    await ok(staff('employee-services', { employee: 1, services: others, addons: [] }));
    assert.ok(!(await ok(staff('catalog'))).assignments.some(a => a.employee === 1 && a.service === service));
    await status(staff('my-employee', { employee: 2 }), 403);
    await ok(owner('my-employee', { employee: 2 }));
    assert.equal((await ok(owner('catalog'))).user.employee, 2);
    assert.equal((await owner('manage')).status, 200);
  });

  await t.test('regular clients belong to an employee and only that employee sees their birthdays', async () => {
    const contact = { firstName: 'Püsi', lastName: 'Klient', phone: '+372 5555 0199', birthDate: '1992-02-29' };
    await status(visitor('clients'), 401);
    await status(visitor('client', contact), 401);
    // Kontoga registreerimisel on sünnikuupäev kohustuslik.
    await status(visitor('register', { slug: 'proov', email: 'puudu@example.test', password, firstName: 'A', lastName: 'B', phone: '+372 5555 0198' }), 400);
    const { id: own } = await ok(staff('client', { ...contact, employee: 1 }));
    const staffEmployee = (await ok(staff('catalog'))).user.employee, other = staffEmployee === 1 ? 2 : 1;
    assert.deepEqual((await ok(staff('clients'))).find(c => c.id === own).links.map(l => [l.employee, l.regular]), [[staffEmployee, 1]]);
    const { id: foreign } = await ok(owner('client', { ...contact, firstName: 'Teise', phone: '+372 5555 0197', employee: other }));
    assert.deepEqual((await ok(staff('birthdays'))).map(b => b.client), [own]);
    assert.deepEqual((await ok(owner('birthdays'))).map(b => [b.client, b.employee]).sort(), [[own, staffEmployee], [foreign, other]].sort());
    assert.ok(!(await ok(staff('clients'))).some(c => c.id === foreign));
    await status(staff('regular-client', { id: own, employee: other, regular: true }), 403);
    await status(staff('edit-client', { ...contact, id: foreign, email: '' }), 403);
    await status(staff('delete-client', { id: own }), 403);
    await status(staff('manage'), 403);
    await status(rival('regular-client', { id: own, employee: 1, regular: true }), 404);
    await ok(staff('edit-client', { ...contact, id: own, email: '', birthDate: '1992-03-01' }));
    assert.equal((await ok(staff('birthdays')))[0].birthDate, '1992-03-01');
    await ok(owner('regular-client', { id: own, employee: other, regular: true }));
    assert.equal((await ok(owner('birthdays'))).filter(b => b.client === own).length, 2);
    await ok(staff('regular-client', { id: own, employee: staffEmployee, regular: false }));
    assert.deepEqual(await ok(staff('birthdays')), []);
    for (const id of [own, foreign]) await ok(owner('delete-client', { id }));
    assert.deepEqual(await ok(owner('birthdays')), []);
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
