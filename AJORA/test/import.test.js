import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { guessColumns, parseCsv, parseDay, parseDuration, parseMoney, parseTimes, personName, readCalendar, splitHeader, splitName } from '../public/table-file.js';

test('reads dates, times, prices and names as different systems write them', () => {
  for (const value of ['28.12.2026', '2026-12-28 10:00', '28/12/2026', '28. dets 2026', '28 Dec 2026, 10:00', 'E 28.12.2026', '46384']) assert.equal(parseDay(value), '2026-12-28', value);
  for (const value of ['', 'homme', '31.02.2026']) assert.equal(parseDay(value), '', value);
  assert.deepEqual(parseTimes('10:00–11:30'), [600, 690]);
  assert.deepEqual(parseTimes('28.12.2026 09:15'), [555]);
  assert.deepEqual(parseTimes('9.30'), [570]);
  assert.deepEqual(parseTimes('2:30 PM'), [870]);
  assert.deepEqual(parseTimes('12:05 am'), [5]);
  assert.deepEqual(parseTimes('0.5'), [720]);
  assert.deepEqual(parseTimes('28.12.2026'), []);
  assert.deepEqual(['1 h 30 min', '1:30', '90', '1,5 h', '45min'].map(parseDuration), [90, 90, 90, 90, 45]);
  assert.deepEqual(['35 €', '35,50', '1 200.00 EUR', '1.200,00', ''].map(parseMoney), [3500, 3550, 120000, 120000, null]);
  assert.deepEqual(splitName('Mari Liis Tamm'), { firstName: 'Mari Liis', lastName: 'Tamm' });
  for (const names of [['Mari Tamm', 'Mari Tamm'], ['Mari Tamm', ''], ['', 'Mari Tamm'], ['Mari Tamm', 'Tamm'], ['Tamm Mari', 'Tamm'], ['Mari', 'Tamm'], ['Mari', 'Mari Tamm'], ['', '', 'Mari Tamm']]) {
    assert.deepEqual(personName(...names), { firstName: 'Mari', lastName: 'Tamm' }, names.join('|'));
  }
  assert.deepEqual(personName('Mari', 'Mari'), { firstName: 'Mari', lastName: '' });
  assert.deepEqual(guessColumns(['Ees- ja perekonnanimi', 'Lisainfo'], ['firstName', 'lastName', 'name', 'note']), { note: 1, name: 0 });
  assert.deepEqual(splitName('Tamm, Mari'), { firstName: 'Mari', lastName: 'Tamm' });
});

test('reads CSV with report title and finds the columns', () => {
  const fields = ['name', 'phone', 'email', 'birthDate'];
  const { header, rows } = splitHeader(parseCsv('\ufeffKlientide nimekiri\r\nKliendi nimi;Mobiil;E-post;Sünnipäev\r\n"Näidis; Ants";5550001;a@example.test;1.2.1990\r\n').rows, fields);
  assert.deepEqual(guessColumns(header, fields), { birthDate: 3, email: 2, phone: 1, name: 0 });
  assert.equal(rows[0][0], 'Näidis; Ants');
  const calendar = readCalendar('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:20261228T080000Z\r\nDTEND;TZID=Europe/Tallinn:20261228T110000\r\nSUMMARY:Mari\\, gee\r\n l\r\nBEGIN:VALARM\r\nDESCRIPTION:x\r\nEND:VALARM\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20261224\r\nEND:VEVENT\r\nEND:VCALENDAR');
  assert.deepEqual(calendar.rows[1], ['2026-12-28 10:00', '2026-12-28 11:00', 'Mari, geel', '', '', '']);
  assert.equal(calendar.rows.length, 2);
  assert.match(calendar.warning, /Terve päeva/);
});

test('imports clients and bookings once, previews without saving and keeps existing data', { timeout: 15000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ajora-import-'));
  const server = spawn(process.execPath, ['--input-type=module', '-e', "Date.now = () => Date.parse('2027-01-04T06:00:00Z'); await import('./server.js');"], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    env: { ...process.env, HOST: '127.0.0.1', PORT: '0', AJORA_ENV: 'test', AJORA_DEMO: '0', AJORA_DB: join(dir, 'test.sqlite'), AJORA_BACKUP_DIR: join(dir, 'backups') }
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
      const response = await fetch(`${base}/api/${path}?company=proov`, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), Cookie: cookie }, body: body && JSON.stringify(body) });
      const set = response.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: response.status, data: await response.json() };
    };
  };
  const owner = client(), staff = client(), password = 'proovi-parool-1';
  const ok = async promise => { const result = await promise; assert.equal(result.status, 200, JSON.stringify(result.data)); return result.data; };
  await ok(owner('company', { slug: 'proov', name: 'Proov', email: 'owner@example.test', password }));
  await ok(owner('service', { name: 'Hooldus', minutes: 60, cents: 3000 }));
  for (const name of ['Esimene', 'Teine']) await ok(owner('employee', { name }));
  await ok(owner('assignment', { employee: 1, service: 1 }));
  await ok(owner('staff-account', { employee: 1, email: 'staff@example.test', password }));
  await ok(staff('login', { slug: 'proov', email: 'staff@example.test', password }));
  const people = [
    { firstName: 'Mari', lastName: 'Näidis', phone: '+372 5555 0001', email: 'mari@example.test', birthDate: '1990-05-01' },
    { firstName: 'Mari', lastName: 'Näidis', phone: '5555 0002' },
    { firstName: 'Kati', lastName: '', phone: 'pole', email: 'vigane' }
  ];
  assert.equal((await staff('import', { kind: 'clients', rows: people })).status, 403);
  const all = { kind: 'clients', rows: people, regular: 1 };
  const preview = await ok(owner('import', { ...all, preview: true }));
  assert.deepEqual([preview.added, preview.dropped], [3, 2]);
  assert.equal((await ok(owner('clients'))).length, 0);
  await ok(owner('import', all));
  assert.ok(readdirSync(join(dir, 'backups')).length);
  assert.equal((await ok(staff('birthdays')))[0].name, 'Mari Näidis');
  const again = await ok(owner('import', all));
  assert.deepEqual([again.added, again.known, again.updated], [0, 3, 0]);

  const rows = [
    { firstName: 'Mari', lastName: 'Näidis', phone: '55550001', day: '2027-01-05', start: 600, end: 690, employee: 1, service: 1, cents: 3500 },
    { firstName: 'Uus', lastName: 'Inimene', day: '2027-01-05', start: 660, end: null, employee: 1, serviceName: 'Vana hooldus' },
    { firstName: 'Mari', lastName: 'Näidis', phone: '5555 0001', day: '2026-11-05', start: 600, end: 660, employee: 1, serviceName: 'Vana hooldus', cents: 2000 }
  ];
  const result = await ok(owner('import', { kind: 'bookings', rows }));
  assert.deepEqual([result.added, result.future, result.newClients, result.overlaps], [3, 2, 1, 1]);
  const repeat = await ok(owner('import', { kind: 'bookings', rows }));
  assert.deepEqual([repeat.added, repeat.known], [0, 3]);
  const bookings = await ok(staff('bookings'));
  assert.equal(bookings.length, 3);
  assert.deepEqual(bookings.filter(b => b.day < '2027').map(b => [b.visit, b.paid, b.paidCents]), [['done', 1, 0]]);
  assert.equal(bookings.find(b => b.cents === 3500).clientPhone, '+372 5555 0001');
  // Vana teenus on ainult ajaloo jaoks, klient seda ei näe. Üle toodud aega saab tavaliselt liigutada.
  assert.ok(!(await ok(owner('catalog'))).services.some(s => s.name === 'Vana hooldus'));
  await ok(owner('booking-action', { id: bookings.find(b => b.day === '2027-01-05' && b.start === 660).id, action: 'move', day: '2027-01-06', start: 720 }));
  assert.equal((await owner('import', { kind: 'bookings', rows: [{ ...rows[0], employee: 99 }] })).status, 404);
});
