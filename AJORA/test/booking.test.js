import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { dateLabel, parseDateLabel, mondayOf } from '../public/date-format.js';
import { bookingStartAt, canChangeAsClient, DAY_MS } from '../booking-time.js';

test('dates use PP.KK.AAAA and weeks start on Monday', () => {
  assert.equal(dateLabel('2026-01-04'), '04.01.2026');
  assert.equal(parseDateLabel('29.02.2028'), '2028-02-29');
  assert.equal(parseDateLabel('29.02.2027'), '');
  assert.equal(parseDateLabel('04/01/2026'), '');
  assert.equal(mondayOf('2027-03-28'), '2027-03-22');
  assert.equal(mondayOf('2026-01-01'), '2025-12-29');
});

test('24 hours means elapsed time, including around Tallinn clock changes', () => {
  const start = bookingStartAt('2027-03-28', 12 * 60);
  assert.equal(new Date(start - DAY_MS).toISOString(), '2027-03-27T09:00:00.000Z');
  const booking = { day: '2027-03-28', start: 720, status: 'confirmed', paid: 0 };
  assert.equal(canChangeAsClient(booking, start - DAY_MS), true);
  assert.equal(canChangeAsClient(booking, start - DAY_MS + 1), false);
  assert.equal(bookingStartAt('2027-03-28', 210), null);
  assert.equal(new Date(bookingStartAt('2027-10-31', 210)).toISOString(), '2027-10-31T00:30:00.000Z');
});

test('migrates existing bookings and exercises the guest and account booking API without real email', { timeout: 10000 }, async t => {
  const root = new URL('../', import.meta.url);
  const dir = mkdtempSync(join(tmpdir(), 'ajora-test-'));
  const dbPath = join(dir, 'test.sqlite');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA busy_timeout=2000');
  let server;
  t.after(async () => {
    if (server && server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit');
      server.kill();
      await exited;
    }
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  db.exec(readFileSync(new URL('schema.sql', root), 'utf8'));
  db.exec(`INSERT INTO businesses VALUES (1,'stuudio-b','Stuudio B'), (2,'teine','Teine');
    INSERT INTO users (id,business,email,password,role) VALUES (1,1,'legacy@example.test','!','client');
    INSERT INTO employees VALUES (1,1,'Spetsialist',1), (2,1,'Teine spetsialist',1), (3,2,'Muu ettevõte',1);
    INSERT INTO users (id,business,email,password,role,employee) VALUES (2,1,'staff@example.test','!','staff',1), (3,1,'owner@example.test','!','owner',NULL);
    INSERT INTO services VALUES (1,1,'Teenus',60,2500,1);
    INSERT INTO assignments VALUES (1,1), (2,1);
    INSERT INTO hours VALUES (1,5,540,1020), (1,6,540,1020), (1,0,540,1020), (2,5,540,1020);
    INSERT INTO bookings VALUES (1,1,1,1,1,'2027-03-28',600,660,1500,'confirmed',1);
    INSERT INTO booking_emails (id,booking,recipient,subject,body,due) VALUES
      ('legacy',1,'legacy@example.test','Meeldetuletus','Varasem töö','2027-03-27T10:00');`);
  const staffToken = randomBytes(32).toString('hex');
  const ownerToken = randomBytes(32).toString('hex');
  for (const [user, token] of [[2, staffToken], [3, ownerToken]]) {
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(createHash('sha256').update(token).digest('hex'), user, Date.parse('2027-03-29T00:00:00Z'));
  }
  server = spawn(process.execPath, ['--input-type=module', '-e', `
    Date.now = () => Date.parse('2027-03-26T10:00:00Z');
    const { DatabaseSync } = await import('node:sqlite');
    const observer = new DatabaseSync(process.env.AJORA_DB, { readOnly: true });
    observer.exec('PRAGMA busy_timeout=2000');
    const acceptedKeys = new Set();
    globalThis.fetch = async (url, options) => {
      if (url !== 'https://api.resend.com/emails') throw new Error('Unexpected external request');
      const key = options.headers['Idempotency-Key'];
      const record = observer.prepare('SELECT m.kind,m.booking,b.status FROM booking_emails m JOIN bookings b ON b.id=m.booking WHERE m.id=?').get(key);
      if (!record && observer.prepare('SELECT id FROM outbox WHERE id=?').get(key)) return { ok: true };
      if (!record || record.status !== 'confirmed') throw new Error('Email was started before booking commit');
      const payload = JSON.parse(options.body);
      const firstAcceptance = !acceptedKeys.has(key);
      acceptedKeys.add(key);
      console.log('mock-email ' + JSON.stringify({ key, firstAcceptance, ...record, ...payload }));
      if (payload.to[0] === 'retry@example.test' && firstAcceptance) return { ok: false, status: 503 };
      return { ok: true };
    };
    await import('./server.js');
  `], { cwd: fileURLToPath(root), env: { ...process.env, HOST: '127.0.0.1', PORT: '0', AJORA_DB: dbPath, AJORA_DEMO: '0',
    AJORA_ENV: 'production', AJORA_MIGRATE: '1', AJORA_RESEND_KEY: randomBytes(18).toString('hex'),
    AJORA_EMAIL_FROM: 'AJORA <sender@example.test>', AJORA_MAIL_DISABLED: '0',
    AJORA_PUBLIC_URL: 'https://studio.example.test', AJORA_SECURE: '1' } });
  let errors = '';
  const sent = [];
  server.stderr.on('data', chunk => errors += chunk);
  const base = await new Promise((resolve, reject) => {
    let output = '';
    server.stdout.on('data', chunk => {
      const lines = (output + chunk).split('\n');
      output = lines.pop();
      for (const line of lines) {
        const url = line.match(/http:\/\/127\.0\.0\.1:[1-9]\d*/)?.[0];
        if (url) resolve(url);
        if (line.startsWith('mock-email ')) sent.push(JSON.parse(line.slice(11)));
      }
    });
    server.once('error', reject);
    server.once('exit', () => reject(new Error(errors || 'Server stopped')));
  });
  const request = async (path, body, company = 'stuudio-b', cookie) => {
    const [route, query = ''] = path.split('?');
    const response = await fetch(`${base}/api/${route}?company=${company}&${query}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 11);
  assert.equal(db.prepare('SELECT cents FROM bookings WHERE id=1').get().cents, 1500);
  assert.equal(db.prepare("SELECT dueAt FROM booking_emails WHERE id='legacy'").get().dueAt, Date.parse('2027-03-27T08:00:00Z'));
  const staffSession = `ajora=${staffToken}`;
  const ownerSession = `ajora=${ownerToken}`;
  const address = 'Testi tn 14, Tallinn';
  assert.equal((await request('business-address', { address }, 'stuudio-b', staffSession)).status, 403);
  assert.equal((await request('business-address', { address }, 'stuudio-b', ownerSession)).status, 200);
  const notification = { employee: 1, action: 'notification', email: 'specialist@example.test' };
  assert.equal((await request('calendar-settings', { ...notification, employee: 2 }, 'stuudio-b', staffSession)).status, 403);
  assert.equal((await request('calendar-settings', notification, 'stuudio-b', staffSession)).status, 200);
  const otherSpecialist = 'other-specialist@example.test';
  assert.equal((await request('calendar-settings', { ...notification, employee: 2, email: otherSpecialist }, 'stuudio-b', ownerSession)).status, 200);
  assert.equal((await request('catalog')).data.employees.some(employee => 'notificationEmail' in employee), false);
  const contact = { firstName: 'Test', lastName: 'Klient', email: 'guest@example.test', phone: '+1 202 555 0100' };
  const selection = { employee: 1, service: 1, day: '2027-03-27', start: 720 };
  assert.equal((await request('guest-book', { ...selection, contact: { ...contact, email: 'not-an-email' } })).status, 400);
  const results = await Promise.all([request('guest-book', { ...selection, contact }), request('guest-book', { ...selection, contact })]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  for (let attempt = 0; sent.length < 3 && attempt < 50; attempt++) await sleep(10);
  const clientMessages = sent.filter(message => message.booking === 2);
  assert.deepEqual(clientMessages.map(message => message.kind).sort(), ['client-confirmation', 'client-reminder', 'staff-booking']);
  const confirmation = clientMessages.find(message => message.kind === 'client-confirmation');
  const staffNotice = clientMessages.find(message => message.kind === 'staff-booking');
  const reminder = clientMessages.find(message => message.kind === 'client-reminder');
  assert.deepEqual(confirmation.to, [contact.email]);
  for (const line of [address, 'Spetsialist', 'Teenus', '27.03.2027 kell 12:00–13:00']) assert.ok(confirmation.text.includes(line));
  assert.deepEqual(staffNotice.to, [notification.email]);
  assert.ok(clientMessages.every(message => !message.to.includes('owner@example.test') && !message.to.includes(otherSpecialist)));
  const ownerBookings = await request('bookings', undefined, 'stuudio-b', ownerSession);
  assert.ok(ownerBookings.data.some(booking => booking.id === 2 && booking.employee === 1));
  for (const line of ['Test Klient', 'Teenus', '27.03.2027 kell 12:00–13:00']) assert.ok(staffNotice.text.includes(line));
  assert.deepEqual(reminder.to, [contact.email]);
  assert.equal(new Set(clientMessages.map(message => message.key)).size, 3);
  const token = results.find(r => r.status === 200).data.link.split('#guest=')[1];
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.equal(db.prepare('SELECT count(*) AS total FROM guest_clients').get().total, 1);
  assert.notEqual(db.prepare('SELECT tokenHash FROM guest_booking_links').get().tokenHash, token);
  assert.equal((await request('bookings')).status, 401);
  assert.equal((await request('guest-booking', { token: '0'.repeat(64) })).status, 404);
  assert.equal((await request('guest-booking', { token }, 'teine')).status, 404);
  const own = (action, data = {}) => request('guest-booking', { token, action, ...data });
  const view = await own('view');
  assert.equal(view.data.canChange, true);
  assert.ok(!JSON.stringify(view.data).includes(contact.email));
  assert.equal((await own('slots', { day: '2027-03-28' })).data.includes(600), false);
  assert.equal((await own('move', { day: '2027-03-28', start: 600 })).status, 409);
  const moved = await own('move', { day: '2027-03-28', start: 720 });
  assert.equal(moved.status, 200);
  assert.equal(moved.data.cents, 2500);
  const jobs = db.prepare("SELECT subject,dueAt FROM booking_emails WHERE booking=2 AND subject LIKE 'Meeldetuletus%'").all();
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].dueAt, Date.parse('2027-03-27T09:00:00Z'));
  assert.equal((await own('cancel')).data.status, 'cancelled');
  assert.equal(db.prepare('SELECT count(*) AS total FROM booking_emails WHERE booking=2').get().total, 0);
  assert.ok((await request('slots?employee=1&service=1&day=2027-03-28')).data.includes(720));

  const soon = await request('guest-book', { ...selection, day: '2027-03-26', start: 735, contact });
  const soonToken = soon.data.link.split('#guest=')[1];
  assert.equal((await request('guest-booking', { token: soonToken, action: 'cancel' })).status, 409);
  assert.equal(db.prepare("SELECT count(*) AS total FROM booking_emails WHERE booking=3 AND subject LIKE 'Meeldetuletus%'").get().total, 0);
  const { cookie } = await request('register', { ...contact, email: 'account@example.test', birthDate: '2000-01-01', password: randomBytes(18).toString('base64url'), slug: 'stuudio-b' });
  assert.ok(cookie);
  assert.equal((await request('bookings', { ...selection, day: '2027-03-26', start: 795 }, 'stuudio-b', cookie)).status, 200);
  assert.equal((await request('booking-action', { id: 4, action: 'cancel' }, 'stuudio-b', cookie)).status, 409);
  assert.equal((await request('bookings', selection, 'stuudio-b', cookie)).status, 200);
  assert.equal((await request('booking-action', { id: 5, action: 'cancel' }, 'stuudio-b', cookie)).status, 200);
  await t.test('specialist settings apply to automatic booking without changing existing visits', async () => {
    const staff = `ajora=${staffToken}`;
    const owner = `ajora=${ownerToken}`;
    const today = '2027-03-26';
    const tomorrow = '2027-03-27';
    const slots = (employee, day, team = '') => `slots?employee=${employee}&service=1&day=${day}${team ? '&team=1' : ''}`;
    const settings = (data, session = staff) => request('calendar-settings', data, 'stuudio-b', session);
    const policy = { employee: 1, action: 'policy', minNoticeHours: 0, allowSameDay: false, maxAdvanceDays: 1 };
    assert.equal((await request('calendar-settings')).status, 401);
    assert.equal((await settings(undefined, cookie)).status, 403);
    assert.deepEqual((await settings()).data.employees.map(e => e.id), [1]);
    assert.deepEqual((await settings(undefined, owner)).data.employees.map(e => e.id).sort(), [1, 2]);
    assert.equal((await settings({ ...policy, employee: 2 })).status, 403);
    assert.equal((await settings({ ...policy, employee: 3 }, owner)).status, 404);
    assert.equal((await settings({ ...policy, minNoticeHours: -1 })).status, 400);
    assert.equal((await settings(policy, cookie)).status, 403);
    assert.equal((await settings(policy)).status, 200);
    assert.deepEqual((await request(slots(1, today))).data, []);
    assert.ok((await request(slots(2, today))).data.includes(900));
    assert.equal((await request(slots(1, today, true), undefined, 'stuudio-b', cookie)).status, 403);
    assert.ok((await request(slots(1, today, true), undefined, 'stuudio-b', staff)).data.includes(900));
    assert.equal((await request('guest-book', { ...selection, day: today, start: 900, contact })).status, 409);
    assert.equal((await settings({ ...policy, minNoticeHours: 24 })).status, 200);
    const ordinary = (await request(slots(1, tomorrow))).data;
    assert.ok(ordinary.includes(720));
    assert.ok(!ordinary.includes(705));
    assert.deepEqual((await request(slots(1, '2027-03-28'))).data, []);
    const before = db.prepare('SELECT count(*) AS total FROM booking_emails').get().total;
    const rolledBack = await request('bookings', { ...selection, repeats: 2 }, 'stuudio-b', cookie);
    assert.equal(rolledBack.status, 409);
    assert.match(rolledBack.data.error, /03\.04\.2027/);
    assert.equal(db.prepare('SELECT count(*) AS total FROM booking_emails').get().total, before);
    assert.ok((await request(slots(1, tomorrow))).data.includes(720));
    const future = await request('guest-book', { ...selection, contact });
    const futureToken = future.data.link.split('#guest=')[1];
    assert.equal((await request('guest-booking', { token: futureToken, action: 'move', day: '2027-03-28', start: 720 })).status, 409);

    const opening = { employee: 1, action: 'open-today', day: today, start: 1080, end: 1140 };
    assert.equal((await settings({ ...opening, day: tomorrow })).status, 409);
    assert.equal((await settings({ ...opening, start: 660, end: 720 })).status, 400);
    assert.equal((await settings(opening)).status, 200);
    assert.equal((await settings({ ...opening, start: 1095 })).status, 409);
    assert.deepEqual((await request(slots(1, today))).data, [1080]);
    assert.equal((await request('guest-book', { ...selection, day: today, start: 1095, contact })).status, 409);
    const booking = await request('guest-book', { ...selection, day: today, start: 1080, contact });
    assert.equal(booking.status, 200);
    assert.deepEqual((await request(slots(1, today))).data, []);
    const [{ id: openingId }] = (await settings()).data.employees[0].openings;
    assert.equal((await settings({ employee: 1, action: 'close-today', day: today, opening: openingId })).status, 200);
    const confirmed = await request('guest-booking', { token: booking.data.link.split('#guest=')[1] });
    assert.equal(confirmed.data.status, 'confirmed');
    assert.equal(confirmed.data.start, 1080);
    assert.deepEqual((await settings()).data.employees[0].openings, []);
  });
  await t.test('a delivery retry reuses the same provider key', async () => {
    const email = 'retry@example.test';
    assert.equal((await request('calendar-settings', { ...notification, employee: 2, email: '' }, 'stuudio-b', ownerSession)).status, 200);
    const getAttempts = () => sent.filter(message => message.to[0] === email);
    const booking = await request('guest-book', { ...selection, day: '2027-03-26', employee: 2, start: 900, contact: { ...contact, email } });
    assert.equal(booking.status, 200);
    for (let attempt = 0; getAttempts().length < 1 && attempt < 50; attempt++) await sleep(10);
    const [first] = getAttempts();
    assert.ok(first);
    assert.deepEqual(db.prepare('SELECT recipient FROM booking_emails WHERE booking=?').all(first.booking).map(row => row.recipient), [email]);
    assert.equal(db.prepare('SELECT finished FROM booking_emails WHERE id=?').get(first.key).finished, 0);
    db.prepare('UPDATE booking_emails SET nextAttempt=0 WHERE id=?').run(first.key);
    const token = booking.data.link.split('#guest=')[1];
    await request('guest-booking', { token });
    for (let attempt = 0; getAttempts().length < 2 && attempt < 50; attempt++) await sleep(10);
    assert.deepEqual(getAttempts().map(message => [message.key, message.firstAcceptance]), [[first.key, true], [first.key, false]]);
    assert.equal(db.prepare('SELECT finished FROM booking_emails WHERE id=?').get(first.key).finished, 1);
  });
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});
