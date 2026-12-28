import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { bookingStartAt, canChangeAsClient, DAY_MS, localNow, today } from './booking-time.js';
import { dateLabel } from './public/date-format.js';
import { runtimeConfig } from './runtime-config.js';
import { holidayName } from './holidays.js';
import { frenchAddon, serviceGroups } from './service-list.js';

const config = runtimeConfig();
const db = new DatabaseSync(config.dbPath);
const SCHEMA_VERSION = 12;
const THEMES = ['kirss', 'kohv', 'salvei', 'meri', 'lavendel', 'grafiit'];
const demoOwnerEmail = 'demo@ajora.test';
db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON');
const run = (sql, ...args) => db.prepare(sql).run(...args);
const one = (sql, ...args) => db.prepare(sql).get(...args);
const all = (sql, ...args) => db.prepare(sql).all(...args);
function transaction(work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
transaction(() => {
  const { user_version: version } = one('PRAGMA user_version');
  if (version > SCHEMA_VERSION) throw new Error('Andmebaas vajab AJORA uuemat versiooni.');
  if (version < SCHEMA_VERSION && !config.allowMigration) {
    throw new Error('Pärisandmebaas vajab migratsiooni. Tee ja kontrolli varukoopia, seejärel käivita AJORA_MIGRATE=1.');
  }
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  if (config.production && one("SELECT id FROM users WHERE lower(email)=? AND role='owner'", demoOwnerEmail)) {
    throw new Error('Päriskeskkond ei tohi kasutada omaniku näidiskontot sisaldavat andmebaasi.');
  }
  if (version === 0) {
    db.exec(readFileSync(new URL('./migrations/001-guest-booking.sql', import.meta.url), 'utf8'));
    for (const job of all('SELECT id,due FROM booking_emails WHERE finished=0')) {
      const [day, clock] = job.due.split('T');
      const [hour, minute] = (clock || '').split(':').map(Number);
      run('UPDATE booking_emails SET dueAt=? WHERE id=?', bookingStartAt(day, hour * 60 + minute), job.id);
    }
  }
  if (version < 2) db.exec(readFileSync(new URL('./migrations/002-calendar-settings.sql', import.meta.url), 'utf8'));
  if (version < 3) db.exec(readFileSync(new URL('./migrations/003-booking-notifications.sql', import.meta.url), 'utf8'));
  if (version < 4) db.exec(readFileSync(new URL('./migrations/004-time-off.sql', import.meta.url), 'utf8'));
  if (version < 5) db.exec(readFileSync(new URL('./migrations/005-business-tools.sql', import.meta.url), 'utf8'));
  if (version < 6) db.exec(readFileSync(new URL('./migrations/006-experience.sql', import.meta.url), 'utf8'));
  if (version < 7) db.exec(readFileSync(new URL('./migrations/007-services-and-calendar.sql', import.meta.url), 'utf8'));
  if (version < 8) db.exec(readFileSync(new URL('./migrations/008-employee-rooms.sql', import.meta.url), 'utf8'));
  if (version < 9) db.exec(readFileSync(new URL('./migrations/009-employee-photos.sql', import.meta.url), 'utf8'));
  if (version < 10) db.exec(readFileSync(new URL('./migrations/010-employee-prices.sql', import.meta.url), 'utf8'));
  if (version < 11) db.exec(readFileSync(new URL('./migrations/011-service-profile.sql', import.meta.url), 'utf8'));
  if (version < 12) db.exec(readFileSync(new URL('./migrations/012-employee-regulars.sql', import.meta.url), 'utf8'));
});
function requireValue(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status });
}
function label(value, max = 100) {
  requireValue(typeof value === 'string' && value.trim() && value.trim().length <= max, 'Kontrolli tekstivälju.');
  return value.trim();
}
function integer(value, low, high) {
  requireValue(Number.isInteger(value) && value >= low && value <= high, 'Kontrolli arvulisi välju.');
  return value;
}
function date(value) {
  const valid = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));
  requireValue(valid && new Date(value).toISOString().slice(0, 10) === value, 'Vali kehtiv kuupäev.');
  return value;
}
function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}
function passwordMatches(password, stored) {
  if (!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored)) return false;
  const hash = passwordHash(password, stored.split(':')[0]);
  return timingSafeEqual(Buffer.from(hash), Buffer.from(stored));
}
const tokenHash = token => createHash('sha256').update(token).digest('hex');
function emailAddress(value) {
  const email = label(value, 254).toLowerCase();
  requireValue(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Sisesta kehtiv e-posti aadress.');
  return email;
}
function optionalEmail(value) {
  return value == null || (typeof value === 'string' && !value.trim()) ? null : emailAddress(value);
}
function newPassword(value) {
  const password = label(value, 128);
  requireValue(password.length >= 10, 'Parool peab olema vähemalt 10 märki.');
  return password;
}
const optionalText = (value, max) => value == null || value === '' ? '' : label(value, max);
function phoneNumber(value) {
  const phone = label(value, 32);
  const digits = phone.replace(/\D/g, '');
  requireValue(/^\+?[\d\s().-]+$/.test(phone) && digits.length >= 5 && digits.length <= 15, 'Sisesta kehtiv telefoninumber.');
  return phone;
}
function saveClientProfile(user, body) {
  const firstName = label(body.firstName, 100);
  const lastName = label(body.lastName, 100);
  const phone = phoneNumber(body.phone);
  const birthDate = !body.birthDate ? '' : date(body.birthDate);
  requireValue(!birthDate || (birthDate <= today() && birthDate >= '0001-01-01'), 'Sisesta kehtiv sünnikuupäev.');
  run(`INSERT INTO client_profiles (user, firstName, lastName, phone, birthDate) VALUES (?,?,?,?,?)
    ON CONFLICT(user) DO UPDATE SET firstName=excluded.firstName, lastName=excluded.lastName,
    phone=excluded.phone, birthDate=excluded.birthDate`, user, firstName, lastName, phone, birthDate);
}
function createGuest(business, body, publicBooking = false) {
  requireValue(body && typeof body === 'object' && !Array.isArray(body), 'Sisesta kliendi andmed.');
  const email = publicBooking ? emailAddress(body.email) : optionalEmail(body.email);
  if (publicBooking) {
    // Kontota tuttav klient saab uue broneeringu oma senisele kaardile, kui nimi, telefon ja e-post on samad.
    const same = value => String(value ?? '').trim().toLowerCase(), number = value => String(value ?? '').replace(/\D/g, '').replace(/^(00)?372/, '');
    const known = all(`SELECT u.id,p.firstName,p.lastName,p.phone,p.birthDate FROM users u JOIN guest_clients g ON g.user=u.id JOIN client_profiles p ON p.user=u.id
      WHERE u.business=? AND u.deleted=0 AND lower(g.email)=lower(?)`, business, email)
      .find(c => same(c.firstName) === same(body.firstName) && same(c.lastName) === same(body.lastName) && number(c.phone) === number(body.phone));
    if (known) {
      if (body.birthDate && !known.birthDate) saveClientProfile(known.id, { ...known, birthDate: body.birthDate });
      return known.id;
    }
  }
  const loginId = randomBytes(24).toString('hex') + '@guest.invalid';
  const client = run("INSERT INTO users(business,email,password,role) VALUES (?,?,?,'client')", business, loginId, '!').lastInsertRowid;
  saveClientProfile(client, body);
  run('INSERT INTO guest_clients VALUES (?,?)', client, email);
  return client;
}
function owned(table, business, id) {
  const item = one(`SELECT * FROM ${table} WHERE business=? AND id=?`, business, integer(id, 1, Number.MAX_SAFE_INTEGER));
  requireValue(item, 'Kirjet ei leitud.', 404);
  return item;
}

// Lisab puuduvad teenused failist service-list.js. Sama nimega olemasolevat teenust ei muudeta.
function importServices(business, people = {}, hideOthers = false) {
  const existing = new Map(all('SELECT id,name FROM services WHERE business=? AND deleted=0', business).map(service => [service.name.toLowerCase(), service.id]));
  let position = one('SELECT COALESCE(MAX(position),0) AS last FROM services WHERE business=?', business).last;
  let added = 0;
  const kept = [], french = [];
  for (const [category, services] of serviceGroups) for (const [name, minutes, description = '', addon = false] of services) {
    let service = existing.get(name.toLowerCase());
    if (!service) {
      service = run('INSERT INTO services(business,name,minutes,cents,priced,description,category,position) VALUES (?,?,?,0,0,?,?,?)', business, name, minutes, description, category, ++position).lastInsertRowid;
      saveLinks('assignments', 'service', service, 'employee', people[category] ?? [], business);
      if (addon) french.push(service);
      added++;
    }
    kept.push(service);
  }
  if (french.length) {
    const addon = one('SELECT id FROM addons WHERE business=? AND name=?', business, frenchAddon[0])?.id ?? run('INSERT INTO addons(business,name,minutes) VALUES (?,?,?)', business, ...frenchAddon).lastInsertRowid;
    for (const service of french) run('INSERT OR IGNORE INTO service_addons VALUES (?,?)', service, addon);
  }
  if (hideOthers) for (const service of existing.values()) if (!kept.includes(service)) run('UPDATE services SET active=0 WHERE id=?', service);
  return added;
}
const demoPassword = config.demo && transaction(() => {
  if (one('SELECT id FROM businesses WHERE slug=?', 'stuudio-b')) return;
  const generated = randomBytes(18).toString('base64url');
  const business = run('INSERT INTO businesses(slug,name,closeOnHolidays) VALUES (?,?,1)', 'stuudio-b', 'Stuudio B').lastInsertRowid;
  run('INSERT INTO users(business,email,password,role) VALUES (?,?,?,?)', business, demoOwnerEmail, passwordHash(generated), 'owner');
  for (const [name, service, minutes, cents] of [
    ['Spetsialist A', 'Geellakkimine', 60, 3000], ['Spetsialist B', 'Pediküür', 75, 4000],
    ['Spetsialist C', 'Lash lift', 60, 3500], ['Spetsialist D', 'Klassikaline massaaž', 50, 3000]
  ]) {
    const employee = run('INSERT INTO employees(business,name) VALUES (?,?)', business, name).lastInsertRowid;
    const serviceId = run('INSERT INTO services(business,name,minutes,cents) VALUES (?,?,?,?)', business, service, minutes, cents).lastInsertRowid;
    run('INSERT INTO assignments(employee,service) VALUES (?,?)', employee, serviceId);
    for (let day = 1; day <= 5; day++) run('INSERT INTO hours VALUES (?,?,?,?)', employee, day, 540, 1020);
  }
  const supplier = run('INSERT INTO suppliers(business,name) VALUES (?,?)', business, 'Näidistarnija').lastInsertRowid;
  run('INSERT INTO products(business,name,supplier,supplierId,stock,minimum,cost,price) VALUES (?,?,?,?,?,?,?,?)', business, 'Küünenahaõli', 'Näidistarnija', supplier, 3, 5, 400, 900);
  return generated;
});
// Demo vanad näidisteenused asendatakse ühe korra päris nimekirjaga. Tegijad võetakse vanade teenuste järgi.
if (config.demo) transaction(() => {
  const business = one('SELECT id FROM businesses WHERE slug=?', 'stuudio-b').id;
  const staff = all('SELECT id FROM employees WHERE business=? AND active=1 ORDER BY id', business).map(employee => employee.id);
  const doing = name => all('SELECT a.employee AS id FROM assignments a JOIN services s ON s.id=a.service JOIN employees e ON e.id=a.employee WHERE s.business=? AND s.name=? AND e.active=1', business, name).map(row => row.id);
  // Kui vanu näidisteenuseid enam ei pakuta, on nimekiri juba omaniku käes ja seda ei muudeta.
  if (!one("SELECT 1 FROM services WHERE business=? AND active=1 AND category='' AND name IN ('Geellakkimine','Pediküür','Lash lift','Klassikaline massaaž')", business)
    || one("SELECT 1 FROM services WHERE business=? AND category<>''", business)) return;
  const old = { Küüned: 'Geellakkimine', Pediküür: 'Pediküür', 'Ripsmed ja kulmud': 'Lash lift', Massaaž: 'Klassikaline massaaž' };
  importServices(business, Object.fromEntries(serviceGroups.map(([category]) => {
    const people = old[category] ? doing(old[category]) : [];
    return [category, people.length ? people : staff.slice(0, 1)];
  })), true);
});

function setRegular(business, employee, client, regular) {
  owned('employees', business, employee);
  if (regular) run('INSERT OR IGNORE INTO employee_regulars VALUES (?,?)', employee, client);
  else run('DELETE FROM employee_regulars WHERE employee=? AND client=?', employee, client);
}
// Teenindaja klient on see, kes on tema püsiklient või kellel on tema juures olnud aeg.
const isClientOf = (employee, client) => Boolean(one(`SELECT 1 AS yes WHERE EXISTS (SELECT 1 FROM employee_regulars WHERE employee=? AND client=?)
  OR EXISTS (SELECT 1 FROM bookings WHERE employee=? AND client=? AND status='confirmed')`, employee, client, employee, client));
function canManageEmployee(user, employee) {
  return user?.role === 'owner' || (user?.role === 'staff' && user.employee === employee);
}
// Tagastab funktsiooni, mis leiab vahemikuks vaba ruumi: ruumi id, null (ruumi pole vaja) või undefined (kõik hõivatud).
// Sobivad ruumid tulevad töötaja ja teenuse järgi. Kui neil ühist ruumi pole, otsustab teenus.
function roomFinder(business, service, employee, day, excludedBooking = 0) {
  const own = all('SELECT r.* FROM employee_rooms er JOIN rooms r ON r.id=er.room WHERE er.employee=? AND r.active=1 ORDER BY r.id', employee);
  const needed = all('SELECT r.* FROM service_rooms sr JOIN rooms r ON r.id=sr.room WHERE sr.service=? ORDER BY r.id', service);
  const both = needed.filter(room => own.some(item => item.id === room.id));
  const rooms = both.length ? both : needed.length ? needed : own;
  if (!rooms.length) return () => null;
  const taken = all("SELECT room,employee,start,end FROM bookings WHERE business=? AND day=? AND status='confirmed' AND room IS NOT NULL AND id<>?", business, day, excludedBooking);
  // Eelistatakse ruumi, kus töötaja sel päeval juba on.
  const used = room => taken.some(item => item.room === room.id && item.employee === employee);
  rooms.sort((a, b) => used(b) - used(a));
  return (start, end) => rooms.find(room => room.active && !taken.some(item => item.room === room.id
    && (item.start < end && item.end > start || room.daily && item.employee !== employee)))?.id;
}
// Selgitab meeskonnale, kelle käes ruum sel päeval on. Kliendile seda ei näidata.
function roomTakenBy(business, service, employee, day, excludedBooking = 0) {
  if (roomFinder(business, service, employee, day, excludedBooking)(0, 0) !== undefined) return null;
  const rooms = all(`SELECT DISTINCT r.name AS room,e.name AS employee FROM bookings b JOIN rooms r ON r.id=b.room JOIN employees e ON e.id=b.employee
    WHERE b.business=? AND b.day=? AND b.status='confirmed' AND b.id<>? AND b.employee<>? AND r.daily=1
    AND (r.id IN (SELECT room FROM employee_rooms WHERE employee=?) OR r.id IN (SELECT room FROM service_rooms WHERE service=?))`, business, day, excludedBooking, employee, employee, service);
  return rooms.length ? `${rooms.map(item => `${item.room}: sel päeval töötab seal ${item.employee}`).join('. ')}.` : null;
}
// Paneb töötaja tulevastele aegadele ruumi. Tagastab aegade arvu, millele ruumi ei jätkunud.
function assignRooms(business, employee) {
  const upcoming = all("SELECT * FROM bookings WHERE business=? AND employee=? AND status='confirmed' AND visit IS NULL AND day>=? ORDER BY day,start", business, employee, today());
  for (const booking of upcoming) run('UPDATE bookings SET room=NULL WHERE id=?', booking.id);
  let missing = 0;
  for (const booking of upcoming) {
    const room = roomFinder(business, booking.service, employee, booking.day, booking.id)(booking.start, booking.end);
    // Kui vaba ruumi pole, jääb alles senine. Teenusele määratud ruum pole viga ja seda ei loeta puuduvaks.
    if (room === undefined && !one('SELECT 1 FROM service_rooms WHERE service=? AND room=?', booking.service, booking.room)) missing++;
    run('UPDATE bookings SET room=? WHERE id=?', room === undefined ? booking.room : room, booking.id);
  }
  return missing;
}
// Kontrollib, et valitud lisad kuuluvad selle teenuse juurde.
function chosenAddons(business, service, ids = [], employee = 0) {
  requireValue(Array.isArray(ids) && ids.length <= 20, 'Kontrolli lisavalikuid.');
  return [...new Set(ids)].map(id => {
    const addon = one(`SELECT a.id,a.name,COALESCE(ea.minutes,a.minutes) AS minutes,COALESCE(ea.cents,a.cents) AS cents FROM addons a
      JOIN service_addons sa ON sa.addon=a.id LEFT JOIN employee_addons ea ON ea.addon=a.id AND ea.employee=?
      WHERE a.id=? AND a.business=? AND sa.service=? AND a.active=1`, employee, id, business, service);
    requireValue(addon, 'Lisavalik pole selle teenuse juures saadaval.', 409);
    return addon;
  });
}
const addonMinutes = addons => addons.reduce((total, addon) => total + addon.minutes, 0);
// Teenus selle inimese kestuse ja hinnaga.
function serviceBy(business, service, employee) {
  const base = owned('services', business, service);
  const own = one('SELECT minutes,work,cents FROM assignments WHERE service=? AND employee=?', base.id, integer(employee, 1, Number.MAX_SAFE_INTEGER));
  const minutes = own?.minutes ?? base.minutes;
  // minutes on aeg kliendile, work on aeg, mis kalendris kinni läheb.
  return { ...base, minutes, work: Math.max(own?.work ?? minutes, minutes), cents: own?.cents ?? base.cents, priced: own?.cents != null ? 1 : base.priced };
}
function insertBooking(business, service, employee, client, day, start, note = '', addons = []) {
  const end = start + service.work + addonMinutes(addons);
  const clientEnd = service.work > service.minutes ? end - service.work + service.minutes : null;
  const cents = service.cents + addons.reduce((total, addon) => total + (addon.cents ?? 0), 0);
  const priced = Number(Boolean(service.priced) && addons.every(addon => addon.cents !== null));
  const booking = run('INSERT INTO bookings(business,employee,service,client,day,start,end,cents,room,note,priced,clientEnd) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    business, employee, service.id, client, day, start, end, cents, roomFinder(business, service.id, employee, day)(start, end) ?? null, optionalText(note, 500), priced, clientEnd).lastInsertRowid;
  for (const addon of addons) run('INSERT INTO booking_addons(booking,name,minutes,cents) VALUES (?,?,?,?)', booking, addon.name, addon.minutes, addon.cents);
  return booking;
}
// Toob üle teise süsteemi kliendid või ajad. Sama faili teist korda lisades midagi ei kahekordistu.
function importRows(business, { kind, rows, regular }) {
  requireValue(['clients', 'bookings'].includes(kind) && Array.isArray(rows) && rows.length > 0 && rows.length <= 20000, 'Korraga saab üle tuua kuni 20 000 rida.');
  if (regular) owned('employees', business, regular);
  const sum = { added: 0, known: 0, updated: 0, dropped: 0, newClients: 0, future: 0, overlaps: 0 };
  // Vigane telefon või e-post ei takista inimest lisamast, see väli jääb tühjaks.
  const soft = (value, read) => { if (!value) return ''; try { return read(value); } catch { sum.dropped++; return ''; } };
  const plain = value => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  const digits = value => String(value ?? '').replace(/\D/g, '').replace(/^(00)?372(?=\d{7})/, '');
  const byName = Map.groupBy(all(`SELECT u.id,u.email AS login,g.user IS NOT NULL AS guest,g.email,p.firstName,p.lastName,p.phone,p.birthDate FROM users u JOIN client_profiles p ON p.user=u.id LEFT JOIN guest_clients g ON g.user=u.id
    WHERE u.business=? AND u.role='client' AND u.deleted=0`, business).map(c => ({ ...c, email: c.guest ? c.email ?? '' : c.login })), c => plain(`${c.firstName} ${c.lastName}`));
  const isRegular = new Set(all('SELECT client FROM employee_regulars WHERE employee=?', regular || 0).map(row => row.client));
  function clientFor(row) {
    const firstName = optionalText(row.firstName, 100) || 'Nimeta', lastName = optionalText(row.lastName, 100) || (row.firstName ? '' : 'klient');
    const phone = soft(row.phone, phoneNumber), email = soft(row.email, emailAddress);
    const birthDate = soft(row.birthDate, value => { requireValue(date(value) <= today() && value >= '1900-01-01', ''); return value; });
    const key = plain(`${firstName} ${lastName}`), list = byName.get(key) ?? [];
    // Sama inimene: nimi klapib ja telefon või e-post on sama või ühel poolel puudu. Kahe nimekaimu vahel ei arvata.
    const fits = list.filter(c => phone && digits(c.phone) === digits(phone) || email && plain(c.email) === email);
    const loose = list.filter(c => !(phone && c.phone) && !(email && c.email));
    let client = fits[0] ?? (loose.length === 1 && (list.length === 1 || !phone && !email) ? loose[0] : null);
    const isNew = !client;
    let changed = false;
    if (isNew) {
      const id = run("INSERT INTO users(business,email,password,role) VALUES (?,?,'!','client')", business, randomBytes(24).toString('hex') + '@guest.invalid').lastInsertRowid;
      run('INSERT INTO client_profiles(user,firstName,lastName,phone,birthDate) VALUES (?,?,?,?,?)', id, firstName, lastName, phone, birthDate);
      run('INSERT INTO guest_clients VALUES (?,?)', id, email || null);
      client = { id, guest: 1, firstName, lastName, phone, email, birthDate };
      byName.set(key, [...list, client]);
    } else {
      // Olemasolevaid andmeid ei kirjutata üle, täidetakse ainult tühjad väljad.
      if (phone && !client.phone || birthDate && !client.birthDate) {
        client.phone ||= phone; client.birthDate ||= birthDate; changed = true;
        run('UPDATE client_profiles SET phone=?,birthDate=? WHERE user=?', client.phone, client.birthDate, client.id);
      }
      if (email && client.guest && !client.email) { client.email = email; changed = true; run('UPDATE guest_clients SET email=? WHERE user=?', email, client.id); }
    }
    return { id: client.id, isNew, changed };
  }
  if (kind === 'clients') {
    for (const row of rows) {
      requireValue(row && typeof row === 'object', 'Vigane rida.');
      const client = clientFor(row);
      if (regular && !isRegular.has(client.id)) { setRegular(business, regular, client.id, true); isRegular.add(client.id); client.changed = true; }
      if (client.isNew) sum.added++; else { sum.known++; if (client.changed) sum.updated++; }
    }
    return sum;
  }
  const currentDay = today(), services = new Map(), people = new Set();
  // Vana teenuse nimi jääb alles peidetud teenusena, mida klient valida ei saa.
  const oldService = (name, minutes) => {
    const key = plain(name);
    if (!services.has(key)) services.set(key, all('SELECT id,name FROM services WHERE business=? AND deleted=0', business).find(s => plain(s.name) === key)?.id
      ?? run('INSERT INTO services(name,minutes,cents,priced,active,category,business,position) VALUES (?,?,0,0,0,?,?,(SELECT COALESCE(MAX(position),0)+1 FROM services WHERE business=?))', name, Math.min(720, Math.max(5, minutes)), 'Vanast süsteemist', business, business).lastInsertRowid);
    return services.get(key);
  };
  for (const row of rows) {
    requireValue(row && typeof row === 'object', 'Vigane rida.');
    const day = date(row.day), start = integer(row.start, 0, 1439);
    requireValue(day >= '2000-01-01' && day <= '2100-01-01', `Kontrolli kuupäeva ${dateLabel(day)}.`);
    if (!people.has(row.employee)) { owned('employees', business, row.employee); people.add(row.employee); }
    const service = serviceBy(business, row.service || oldService(optionalText(row.serviceName, 100) || 'Broneering', row.end ? row.end - start : 60), row.employee);
    const end = row.end == null ? Math.min(1440, start + service.work) : integer(row.end, start + 1, 1440);
    const client = clientFor(row);
    if (client.isNew) sum.newClients++;
    if (one("SELECT 1 FROM bookings WHERE business=? AND employee=? AND client=? AND day=? AND start=? AND status='confirmed'", business, row.employee, client.id, day, start)) { sum.known++; continue; }
    const past = day < currentDay, clash = !past && one("SELECT 1 FROM bookings WHERE business=? AND employee=? AND day=? AND status='confirmed' AND start<? AND end>?", business, row.employee, day, end, start);
    const cents = row.cents == null ? service.cents : integer(row.cents, 0, 10000000), priced = row.cents == null ? service.priced : 1;
    // Möödunud aeg on ajalugu: külastus toimus ja selle raha AJORA aruannetesse ei lisata.
    run('INSERT INTO bookings(business,employee,service,client,day,start,end,cents,priced,room,note,visit,paid) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', business, row.employee, service.id, client.id, day, start, end, cents, priced,
      past ? null : roomFinder(business, service.id, row.employee, day)(start, end) ?? null, optionalText(row.note, 500), row.noshow === true && past ? 'noshow' : past ? 'done' : null, Number(past));
    run('INSERT OR IGNORE INTO assignments(employee,service) SELECT ?,id FROM services WHERE id=? AND active=0', row.employee, service.id);
    sum.added++;
    if (!past) sum.future++;
    if (clash) sum.overlaps++;
  }
  return sum;
}
// Meeskonna aegade vahemik, kui tööaega pole määratud: kella 6–23.
const TEAM_RANGE = { start: 360, end: 1380 };
// Spetsialisti avalik tööaeg sel päeval või null, kui ta ei tööta (vaba päev, puhkus, riigipüha).
function publicHours(business, employee, day) {
  if (one('SELECT 1 FROM time_off WHERE business=? AND (employee IS NULL OR employee=?) AND ? BETWEEN firstDay AND lastDay', business, employee, day)) return null;
  if (one('SELECT closeOnHolidays FROM businesses WHERE id=?', business).closeOnHolidays && holidayName(day)) return null;
  const weekday = new Date(day).getUTCDay();
  const hours = one('SELECT start,end FROM hours WHERE employee=? AND weekday=?', employee, weekday);
  return hours && { ...hours, pause: one('SELECT start,end FROM breaks WHERE employee=? AND weekday=?', employee, weekday) };
}
function slots(business, serviceId, employeeId, day, excludedBooking = 0, managed = false, extra = 0, past = false) {
  date(day);
  const service = serviceBy(business, serviceId, employeeId);
  const employee = owned('employees', business, employeeId);
  const now = Date.now();
  const currentDay = today(localNow(now));
  const previous = excludedBooking && owned('bookings', business, excludedBooking);
  const keepsPlace = managed && previous && previous.employee === employeeId;
  if (day < currentDay && !past) return [];
  // Olemasolevat aega saab meeskond tõsta ka siis, kui teenus on vahepeal peidetud.
  if (!keepsPlace && (!employee.active || (!service.active && !(managed && previous)) || !one('SELECT 1 FROM assignments WHERE employee=? AND service=?', employeeId, serviceId))) return [];
  const duration = previous ? previous.end - previous.start : service.work + extra;

  let ranges;
  if (managed) {
    // Tööaeg, pausid ja puhkus piiravad ainult kliente. Meeskond otsustab ise, millal ta töötab.
    const hours = one('SELECT start,end FROM hours WHERE employee=? AND weekday=?', employeeId, new Date(day).getUTCDay());
    ranges = [{ start: Math.min(TEAM_RANGE.start, hours?.start ?? 1440), end: Math.max(TEAM_RANGE.end, hours?.end ?? 0), earliest: now }];
  } else {
    if (employee.maxAdvanceDays !== null && (Date.parse(day) - Date.parse(currentDay)) / DAY_MS > employee.maxAdvanceDays) return [];
    // Puhkus või suletud ettevõte peatab kogu päeva, ka tänaseks eraldi avatud ajad.
    if (one('SELECT 1 FROM time_off WHERE business=? AND (employee IS NULL OR employee=?) AND ? BETWEEN firstDay AND lastDay', business, employeeId, day)) return [];
    // Tänaseks eraldi avatud vahemik on teadlik erand tööajast, pausist ja veebibroneerimise seadest.
    ranges = (day === currentDay ? all('SELECT start,end FROM same_day_openings WHERE employee=? AND day=?', employeeId, day) : []).map(range => ({ ...range, earliest: now }));
    const hours = employee.online && publicHours(business, employeeId, day);
    if (hours && (day !== currentDay || employee.allowSameDay)) ranges.push({ ...hours, earliest: now + employee.minNoticeHours * 3600000 });
  }
  if (!ranges.length) return [];

  const bookings = all("SELECT start,end FROM bookings WHERE business=? AND employee=? AND day=? AND status='confirmed' AND id<>?", business, employeeId, day, excludedBooking);
  const freeRoom = roomFinder(business, serviceId, employeeId, day, excludedBooking);
  const result = new Set();
  for (const range of ranges) {
    for (let start = Math.ceil(range.start / 15) * 15; start + duration <= range.end; start += 15) {
      if (result.has(start) || (previous && previous.employee === employeeId && day === previous.day && start === previous.start)) continue;
      if (bookings.some(item => item.start < start + duration && item.end > start)) continue;
      if (range.pause && range.pause.start < start + duration && range.pause.end > start) continue;
      if (freeRoom(start, start + duration) === undefined) continue;
      const instant = bookingStartAt(day, start);
      if (instant !== null && (past || (instant > now && instant >= range.earliest))) result.add(start);
    }
  }
  return [...result].sort((a, b) => a - b);
}
// Vabad ajad mitme päeva kohta korraga: [{ day, times: [{ start, employees }] }].
function availability(business, service, employees, from, { excluded = 0, managed = false, addons = [], days = 14 } = {}) {
  date(from);
  const minutes = excluded ? (({ start, end }) => end - start)(owned('bookings', business, excluded)) : serviceBy(business, service, employees[0] ?? 1).work + addonMinutes(chosenAddons(business, service, addons, employees[0]));
  const extra = new Map(employees.map(employee => [employee, excluded ? 0 : addonMinutes(chosenAddons(business, service, addons, employee))]));
  return Array.from({ length: days }, (_, index) => {
    const day = new Date(Date.parse(from) + index * DAY_MS).toISOString().slice(0, 10);
    const times = new Map();
    const hours = managed ? publicHours(business, employees[0], day) : null;
    const outside = start => managed && !(hours && start >= hours.start && start + minutes <= hours.end && !(hours.pause && hours.pause.start < start + minutes && hours.pause.end > start));
    for (const employee of employees) for (const start of slots(business, service, employee, day, excluded, managed, extra.get(employee))) {
      if (!times.has(start)) times.set(start, []);
      times.get(start).push(employee);
    }
    const note = managed && !times.size ? roomTakenBy(business, service, employees[0], day, excluded) : null;
    return { day, ...(note ? { note } : {}), times: [...times].sort((a, b) => a[0] - b[0]).map(([start, ids]) => ({ start, employees: ids, ...(outside(start) ? { outside: true } : {}) })) };
  });
}
const startsAt = booking => { const at = bookingStartAt(booking.day, booking.start); return at === null ? null : new Date(at).toISOString(); };
const bookingQuery = `SELECT b.*, e.name AS employeeName, s.name AS serviceBase,
    s.name || COALESCE((SELECT ' + ' || group_concat(name, ' + ') FROM booking_addons WHERE booking=b.id), '') AS serviceName,
    CASE WHEN g.user IS NULL THEN u.email ELSE g.email END AS clientEmail,
    p.firstName || ' ' || p.lastName AS clientName, p.phone AS clientPhone, p.birthDate AS clientBirthDate, r.name AS roomName,
    EXISTS (SELECT 1 FROM employee_regulars er WHERE er.employee=b.employee AND er.client=b.client) AS regular,
    (SELECT COALESCE(SUM(cents),0) FROM payments WHERE booking=b.id) AS paidCents
  FROM bookings b JOIN employees e ON e.id=b.employee JOIN services s ON s.id=b.service JOIN users u ON u.id=b.client
  LEFT JOIN guest_clients g ON g.user=u.id LEFT JOIN client_profiles p ON p.user=u.id LEFT JOIN rooms r ON r.id=b.room`;

const { mailKey, mailFrom, mailEnabled, publicUrl } = config;
if (mailEnabled && !publicUrl) console.warn('AJORA_PUBLIC_URL puudub: külalise halduslinki näidatakse ainult brauseris.');
const clockTime = minute => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
const guestPath = (slug, token) => `/?company=${encodeURIComponent(slug)}#guest=${token}`;
const newGuestLink = booking => {
  const token = randomBytes(32).toString('hex');
  run('INSERT INTO guest_booking_links (tokenHash,booking) VALUES (?,?)', tokenHash(token), booking);
  return token;
};
function scheduleBookingEmails(bookingId, { updated = false, guestToken, notifyStaff = true } = {}) {
  if (!mailEnabled) return;
  const b = one(bookingQuery + ' WHERE b.id=?', bookingId);
  if (b.status !== 'confirmed') return;
  const business = one('SELECT name,slug,address FROM businesses WHERE id=?', b.business);
  const staffEmail = notifyStaff && one('SELECT notificationEmail FROM employees WHERE id=? AND business=?', b.employee, b.business)?.notificationEmail;
  const now = Date.now();
  const start = bookingStartAt(b.day, b.start);
  if (start === null || start <= now) return;
  const reminder = start - DAY_MS;
  const link = guestToken && publicUrl ? `\n\nPrivaatne broneeringu halduslink (ära jaga):\n${new URL(guestPath(business.slug, guestToken), publicUrl)}` : '';
  const visit = `${dateLabel(b.day)} kell ${clockTime(b.start)}–${clockTime(b.clientEnd ?? b.end)}`;
  const details = [business.name, business.address && `Aadress: ${business.address}`, `Spetsialist: ${b.employeeName}`, `Teenus: ${b.serviceName}`, visit].filter(Boolean).join('\n');
  const enqueue = (kind, recipient, title, dueAt, body) => run(
    `INSERT INTO booking_emails (id,booking,recipient,subject,body,due,dueAt,kind) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(booking,kind) WHERE kind <> 'legacy-client' DO NOTHING`,
    randomBytes(16).toString('hex'), b.id, recipient, title, `${title}\n\n${body}`, new Date(dueAt).toISOString(), dueAt, kind);
  if (b.clientEmail) {
    enqueue('client-confirmation', b.clientEmail, updated ? 'Broneeringu aeg on muudetud' : 'Broneering kinnitatud', now, details + link);
    if (reminder >= now) enqueue('client-reminder', b.clientEmail, 'Meeldetuletus: sinu broneering', reminder, details);
  }
  if (staffEmail) {
    enqueue('staff-booking', staffEmail, updated ? 'Broneeringu aeg on muudetud' : 'Uus broneering', now,
      `Klient: ${b.clientName || b.clientEmail || 'Nimi puudub'}\nTeenus: ${b.serviceName}\n${visit}`);
  }
}
function enqueueMail(recipient, subject, body) {
  if (mailEnabled && recipient) run('INSERT INTO outbox(id,recipient,subject,body) VALUES (?,?,?,?)', randomBytes(16).toString('hex'), recipient, subject, `${subject}\n\n${body}`);
}
// Teadet tühistamisest saavad klient ja, kui tühistas klient, ka spetsialist.
function sendCancellation(booking, byClient) {
  const b = one(bookingQuery + ' WHERE b.id=?', booking.id);
  if ((bookingStartAt(b.day, b.start) ?? 0) <= Date.now()) return;
  const business = one('SELECT name,phone,email FROM businesses WHERE id=?', b.business);
  const visit = `Teenus: ${b.serviceName}\nSpetsialist: ${b.employeeName}\n${dateLabel(b.day)} kell ${clockTime(b.start)}–${clockTime(b.clientEnd ?? b.end)}`;
  const contact = [business.phone, business.email].filter(Boolean).join(', ');
  enqueueMail(b.clientEmail, 'Broneering on tühistatud', `${business.name}\n${visit}${contact ? `\n\nKontakt: ${contact}` : ''}`);
  if (byClient) enqueueMail(one('SELECT notificationEmail FROM employees WHERE id=?', b.employee).notificationEmail, 'Klient tühistas broneeringu', `Klient: ${b.clientName || b.clientEmail}\n${visit}`);
}
function resetLink(user, slug, hours) {
  const token = randomBytes(32).toString('hex');
  run('DELETE FROM password_resets WHERE user=? OR expires<=?', user, Date.now());
  run('INSERT INTO password_resets VALUES (?,?,?)', tokenHash(token), user, Date.now() + hours * 3600000);
  return `/?company=${encodeURIComponent(slug)}#reset=${token}`;
}
// Muudab laoseisu ja teavitab omanikku üks kord, kui kogus langeb alla miinimumi.
function changeStock(product, delta, type, cents, { cost = null, booking = null } = {}) {
  run('UPDATE products SET stock=stock+? WHERE id=?', delta, product.id);
  run('INSERT INTO movements(product,type,quantity,cents,day,cost,booking) VALUES (?,?,?,?,?,?,?)', product.id, type, delta, cents, today(), cost, booking);
  refreshLowStock(product.id);
  return product.stock + delta;
}
function refreshLowStock(id) {
  const product = one('SELECT * FROM products WHERE id=?', id);
  const low = product.active === 1 && product.stock < product.minimum;
  if (low && !product.lowNotified) {
    for (const owner of all("SELECT email FROM users WHERE business=? AND role='owner'", product.business)) {
      enqueueMail(owner.email, `Laoseis on madal: ${product.name}`, `Laos: ${product.stock}\nMiinimum: ${product.minimum}`);
    }
  }
  run('UPDATE products SET lowNotified=? WHERE id=?', Number(low), id);
}
function setVisit(booking, visit) {
  requireValue([null, 'done', 'noshow'].includes(visit), 'Vali külastuse olek.');
  requireValue(visit === null || booking.day <= today(), 'Tulevast külastust ei saa veel toimunuks märkida.', 409);
  if (booking.visit === visit) return {};
  if (booking.visit === 'done') {
    for (const used of all("SELECT * FROM movements WHERE booking=? AND type='consumption'", booking.id)) {
      run('UPDATE products SET stock=stock-? WHERE id=?', used.quantity, used.product);
      run('DELETE FROM movements WHERE id=?', used.id);
      refreshLowStock(used.product);
    }
  }
  run('UPDATE bookings SET visit=? WHERE id=?', visit, booking.id);
  if (visit !== 'done') return {};
  // Teenus on juba tehtud, seega ei peata puudujääk märkimist, vaid palub laoseisu üle vaadata.
  const shortages = [];
  for (const { quantity, ...product } of all('SELECT p.*,sp.quantity FROM service_products sp JOIN products p ON p.id=sp.product WHERE sp.service=? AND p.active=1', booking.service)) {
    if (changeStock(product, -quantity, 'consumption', 0, { cost: product.cost * quantity, booking: booking.id }) < 0) shortages.push(product.name);
  }
  return { shortages };
}
function finishEmail(id) {
  run("UPDATE booking_emails SET finished=1,body='' WHERE id=?", id);
}

async function sendBookingEmails() {
  const now = Date.now();
  const jobs = all('SELECT id FROM booking_emails WHERE finished=0 AND dueAt<=? AND nextAttempt<=? ORDER BY dueAt LIMIT 20', now, now);
  for (let index = 0; index < jobs.length; index += 2) {
    await Promise.all(jobs.slice(index, index + 2).map(({ id }) => sendBookingEmail(id)));
  }
}
async function sendBookingEmail(id) {
  const job = transaction(() => {
    const current = one('SELECT m.*,b.day,b.start,b.status FROM booking_emails m JOIN bookings b ON b.id=m.booking WHERE m.id=? AND m.finished=0', id);
    const time = Date.now();
    if (!current || current.nextAttempt > time) return;
    if (current.status !== 'confirmed' || (bookingStartAt(current.day, current.start) ?? 0) <= time ||
        (current.firstAttempt !== null && time - current.firstAttempt >= 23 * 60 * 60 * 1000)) {
      finishEmail(id);
      return;
    }
    run('UPDATE booking_emails SET firstAttempt=COALESCE(firstAttempt,?),nextAttempt=? WHERE id=?', time, time + 60000, id);
    return current;
  });
  if (job) await postMail(job, () => finishEmail(id));
}
async function postMail(job, finish) {
  try {
    const result = await fetch('https://api.resend.com/emails', {
      method:'POST', signal:AbortSignal.timeout(10000),
      headers:{ Authorization:`Bearer ${mailKey}`, 'Content-Type':'application/json', 'Idempotency-Key':job.id },
      body:JSON.stringify({ from:mailFrom, to:[job.recipient], subject:job.subject, text:job.body })
    });
    if (!result.ok) throw new Error(`HTTP ${result.status}`);
    finish();
  } catch (error) {
    console.error('E-kirja saatmine ebaõnnestus:', error.message);
  }
}
async function sendOutbox() {
  const now = Date.now();
  const finish = id => run("UPDATE outbox SET finished=1,body='' WHERE id=?", id);
  for (const job of all('SELECT * FROM outbox WHERE finished=0 AND nextAttempt<=? LIMIT 20', now)) {
    if (job.firstAttempt !== null && now - job.firstAttempt >= 23 * 60 * 60 * 1000) { finish(job.id); continue; }
    run('UPDATE outbox SET firstAttempt=COALESCE(firstAttempt,?),nextAttempt=? WHERE id=?', now, now + 60000, job.id);
    await postMail(job, () => finish(job.id));
  }
}
function imageData(value) {
  const data = Buffer.from(label(value, 280000), 'base64');
  // Faili tüüp tuvastatakse sisu, mitte nime järgi. SVG-d ei lubata, sest see võib sisaldada skripti.
  const type = data.subarray(0, 4).toString('hex') === '89504e47' ? 'image/png' : data.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'image/jpeg'
    : data.subarray(0, 4).toString() === 'RIFF' && data.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : null;
  requireValue(type, 'Pilt peab olema PNG, JPG või WebP.');
  return { type, data };
}
// Asendab spetsialisti kõik pausid: [{ weekday, start, end }].
function saveBreaks(employee, days) {
  requireValue(Array.isArray(days) && days.length <= 7, 'Kontrolli pause.');
  run('DELETE FROM breaks WHERE employee=?', employee);
  for (const pause of days) {
    const start = integer(pause?.start, 0, 1439);
    run('INSERT OR REPLACE INTO breaks(employee,weekday,start,end) VALUES (?,?,?,?)', employee, integer(pause.weekday, 0, 6), start, integer(pause.end, start + 1, 1440));
  }
}
function saveLinks(table, ownColumn, own, column, ids, business) {
  requireValue(Array.isArray(ids), 'Kontrolli valikuid.');
  const chosen = new Set(ids);
  // Alles jäävaid seoseid ei puudutata, sest nende küljes võib olla teenindaja oma hind.
  for (const row of all(`SELECT ${column} AS id FROM ${table} WHERE ${ownColumn}=?`, own)) if (!chosen.has(row.id)) run(`DELETE FROM ${table} WHERE ${ownColumn}=? AND ${column}=?`, own, row.id);
  for (const other of chosen) run(`INSERT OR IGNORE INTO ${table}(${ownColumn},${column}) VALUES (?,?)`, own, owned(`${column}s`, business, other).id);
}
function addPayment(booking, cents, method) {
  requireValue(['cash', 'card', 'transfer', 'other'].includes(method), 'Vali makseviis.');
  run('INSERT INTO payments(booking,cents,method,day) VALUES (?,?,?,?)', booking.id, cents, method, today());
}
function bookingChanges(business, user, body, guestToken) {
  const booking = owned('bookings', business, body.id);
  const canEdit = user.role === 'owner' || (user.role === 'staff' && user.employee === booking.employee) || user.id === booking.client;
  requireValue(canEdit, 'Juurdepääs puudub.', 403);
  requireValue(booking.status === 'confirmed', 'Broneering on juba tühistatud.', 409);
  if (body.action === 'paid') {
    requireValue(user.role !== 'client', 'Juurdepääs puudub.', 403);
    // Tasutuks märkimine lisab puuduoleva summa maksena, tasumata märkimine eemaldab kõik maksed.
    const received = one('SELECT COALESCE(SUM(cents),0) AS total FROM payments WHERE booking=?', booking.id).total;
    if (body.paid !== true) run('DELETE FROM payments WHERE booking=?', booking.id);
    else requireValue(booking.priced, 'Määra enne broneeringu hind.', 409);
    if (body.paid === true && received < booking.cents) addPayment(booking, booking.cents - received, body.method ?? 'other');
    run('UPDATE bookings SET paid=? WHERE id=?', body.paid === true ? 1 : 0, booking.id);
    return;
  }
  if (body.action === 'payment') {
    requireValue(user.role !== 'client', 'Juurdepääs puudub.', 403);
    const received = one('SELECT COALESCE(SUM(cents),0) AS total FROM payments WHERE booking=?', booking.id).total;
    const amount = integer(body.cents, 1, 10000000);
    requireValue(!booking.priced || received + amount <= booking.cents, 'Makse on suurem kui tasumata summa.', 409);
    addPayment(booking, amount, body.method);
    run('UPDATE bookings SET paid=? WHERE id=?', Number(Boolean(booking.priced) && received + amount >= booking.cents), booking.id);
    return;
  }
  if (body.action === 'price') {
    requireValue(user.role !== 'client', 'Juurdepääs puudub.', 403);
    const received = one('SELECT COALESCE(SUM(cents),0) AS total FROM payments WHERE booking=?', booking.id).total;
    const cents = integer(body.cents, 0, 10000000);
    requireValue(cents >= received, 'Hind ei saa olla väiksem kui juba tasutud summa.', 409);
    run('UPDATE bookings SET cents=?,priced=1,paid=? WHERE id=?', cents, Number(received > 0 && received >= cents), booking.id);
    return;
  }
  if (body.action === 'visit') {
    requireValue(user.role !== 'client', 'Juurdepääs puudub.', 403);
    return setVisit(booking, body.visit);
  }
  requireValue(!booking.visit, 'Toimunud või mitteilmumisega külastust ei saa muuta.', 409);
  requireValue(!booking.paid || (body.action === 'move' && user.role !== 'client'), 'Enne tasutud broneeringu muutmist vaata makse staatus üle.', 409);
  if (user.role === 'client') requireValue(canChangeAsClient(booking), 'Broneeringut saab muuta või tühistada vähemalt 24 tundi enne selle algust.', 409);
  if (body.action === 'cancel') {
    requireValue(!one('SELECT id FROM payments WHERE booking=?', booking.id), user.role === 'client'
      ? 'Broneeringul on ettemaks. Tühistamiseks võta ühendust ettevõttega.' : 'Broneeringul on registreeritud makse. Lahenda enne tagasimakse ja märgi broneering tasumata.', 409);
    run("UPDATE bookings SET status='cancelled' WHERE id=?", booking.id);
    run('DELETE FROM booking_emails WHERE booking=?', booking.id);
    sendCancellation(booking, user.role === 'client');
    return;
  }
  requireValue(body.action === 'move', 'Tundmatu toiming.');
  const employee = body.employee ?? booking.employee;
  requireValue(employee === booking.employee || user.role === 'owner', 'Teise inimese kalendrisse saab aja tõsta ainult omanik.', 403);
  const available = slots(business, booking.service, employee, body.day, booking.id, user.role !== 'client', 0, user.role !== 'client');
  requireValue(available.includes(body.start), user.role !== 'client' && roomTakenBy(business, booking.service, employee, body.day, booking.id) || 'See aeg pole vaba.', 409);
  const duration = booking.end - booking.start;
  const room = roomFinder(business, booking.service, employee, body.day, booking.id)(body.start, body.start + duration) ?? null;
  run('UPDATE bookings SET employee=?,day=?,start=?,end=?,clientEnd=?,room=? WHERE id=?', employee, body.day, body.start, body.start + duration,
    booking.clientEnd === null ? null : body.start + booking.clientEnd - booking.start, room, booking.id);
  run('DELETE FROM booking_emails WHERE booking=?', booking.id);
  scheduleBookingEmails(booking.id, { updated: true, guestToken });
}

async function bodyOf(req, limit = 24576) {
  const parts = [];
  let length = 0;
  for await (const part of req) {
    length += part.length;
    requireValue(length <= limit, 'Päring on liiga suur.', 413);
    parts.push(part);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(parts).toString()); }
  catch { requireValue(false, 'Vigane päring.'); }
  requireValue(body && typeof body === 'object' && !Array.isArray(body), 'Vigane päring.');
  return body;
}
const authAttempts = new Map();
const guestAttempts = new Map();
function limitRequests(req, attempts, max) {
  const now = Date.now();
  for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
  // Pöördpuhverserveri taga on kliendi aadress päise viimane kirje, mille lisas meie enda puhverserver.
  const key = config.trustProxy && req.headers['x-forwarded-for']?.split(',').at(-1).trim() || req.socket.remoteAddress;
  const entry = attempts.get(key) || { count: 0, until: now + 600000 };
  requireValue(entry.count < max, 'Liiga palju katseid. Proovi mõne minuti pärast.', 429);
  entry.count++;
  attempts.set(key, entry);
}
const cookie = (token, maxAge) => `ajora=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${config.secure ? '; Secure' : ''}`;

async function api(req, res, url) {
  const route = url.pathname;
  const token = (req.headers.cookie || '').match(/(?:^|; )ajora=([a-f0-9]{64})(?:;|$)/)?.[1];
  const session = token && one(`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user
    LEFT JOIN employees e ON e.id=u.employee
    WHERE s.token=? AND s.expires>? AND (u.role<>'staff' OR e.active=1)`, tokenHash(token), Date.now());
  const post = req.method === 'POST';
  requireValue(post || req.method === 'GET', 'Meetod ei ole toetatud.', 405);
  if (post) requireValue(req.headers['content-type']?.split(';')[0] === 'application/json', 'Vajalik on JSON-päring.', 415);
  const body = post ? await bodyOf(req, route === '/api/import' ? 8_000_000 : ['/api/branding', '/api/employee-photo'].includes(route) ? 300000 : undefined) : {};
  if (post && route === '/api/logout') {
    if (token) run('DELETE FROM sessions WHERE token=?', tokenHash(token));
    res.setHeader('Set-Cookie', cookie('', 0));
    return {};
  }
  if (post && ['/api/company', '/api/register', '/api/login'].includes(route)) {
    limitRequests(req, authAttempts, 30);
    const email = emailAddress(body.email);
    requireValue(!config.production || route !== '/api/company' || email !== demoOwnerEmail, 'Kasuta omaniku tegelikku e-posti aadressi.');
    requireValue(route !== '/api/company' || config.openSignup, 'Uute ettevõtete lisamine on selles serveris suletud.', 403);
    const password = newPassword(body.password);
    const slug = label(body.slug, 64);
    requireValue(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug), 'Kasuta ettevõtte aadressis väiketähti, numbreid ja sidekriipse.');
    const user = transaction(() => {
      let business = one('SELECT * FROM businesses WHERE slug=?', slug);
      if (route === '/api/company') {
        requireValue(!business, 'See ettevõtte aadress on juba kasutusel.', 409);
        const id = run('INSERT INTO businesses(slug,name,closeOnHolidays) VALUES (?,?,1)', slug, label(body.name)).lastInsertRowid;
        business = { id };
      }
      requireValue(business, 'Ettevõtet ei leitud.', 404);
      const existing = one('SELECT * FROM users WHERE business=? AND email=?', business.id, email);
      if (route === '/api/login') {
        requireValue(existing && passwordMatches(password, existing.password), 'E-post või parool on vale.', 401);
        requireValue(existing.role !== 'staff' || one('SELECT active FROM employees WHERE id=?', existing.employee)?.active,
          'Sinu töötajakonto on suletud. Pöördu ettevõtte omaniku poole.', 403);
        return existing.id;
      }
      requireValue(!existing, 'See e-post on ettevõttes juba kasutusel.', 409);
      const id = run('INSERT INTO users(business,email,password,role) VALUES (?,?,?,?)',
        business.id, email, passwordHash(password), route === '/api/company' ? 'owner' : 'client').lastInsertRowid;
      if (route === '/api/register') {
        requireValue(body.birthDate, 'Lisa oma sünnikuupäev.');
        saveClientProfile(id, body);
      }
      return id;
    });
    const newToken = randomBytes(32).toString('hex');
    run('DELETE FROM sessions WHERE expires<=? OR token=?', Date.now(), token ? tokenHash(token) : '');
    run('INSERT INTO sessions VALUES (?,?,?)', tokenHash(newToken), user, Date.now() + 86400000);
    res.setHeader('Set-Cookie', cookie(newToken, 86400));
    return { slug };
  }

  if (post && route === '/api/reset-password') {
    limitRequests(req, authAttempts, 30);
    requireValue(typeof body.token === 'string' && /^[a-f0-9]{64}$/.test(body.token), 'Link ei kehti.', 404);
    return transaction(() => {
      const reset = one('SELECT user FROM password_resets WHERE tokenHash=? AND expires>?', tokenHash(body.token), Date.now());
      requireValue(reset, 'Link on aegunud või juba kasutatud. Küsi uus link.', 404);
      run('UPDATE users SET password=? WHERE id=?', passwordHash(newPassword(body.password)), reset.user);
      run('DELETE FROM password_resets WHERE user=?', reset.user);
      run('DELETE FROM sessions WHERE user=?', reset.user);
      return {};
    });
  }

  // Ilma ettevõtte tunnuseta avaleht näitab serveri ainsat ettevõtet.
  const known = all('SELECT slug FROM businesses LIMIT 2');
  const slug = url.searchParams.get('company') || (known.length === 1 ? known[0].slug : 'stuudio-b');
  const business = one('SELECT * FROM businesses WHERE slug=?', slug);
  const user = session && session.business === business?.id ? session : null;
  if (!post && route === '/api/catalog') {
    if (!business) return { business: null, today: today(), signup: config.openSignup };
    return {
      business, today: today(), demo: config.demo && slug === 'stuudio-b',
      signup: config.openSignup, passwordEmail: Boolean(mailEnabled && publicUrl),
      user: user && { role: user.role, email: user.email, employee: user.employee,
        name: user.role === 'client' ? one('SELECT firstName FROM client_profiles WHERE user=?', user.id)?.firstName : one('SELECT name FROM employees WHERE id=?', user.employee)?.name },
      logo: one('SELECT updated FROM business_logos WHERE business=?', business.id)?.updated ?? null,
      lowStock: user?.role === 'owner' ? one('SELECT COUNT(*) AS total FROM products WHERE business=? AND active=1 AND stock<minimum', business.id).total : 0,
      services: all('SELECT * FROM services WHERE business=? AND active=1 ORDER BY position,id', business.id),
      addons: all('SELECT id,name,minutes,cents FROM addons WHERE business=? AND active=1 ORDER BY id', business.id),
      serviceAddons: all('SELECT sa.* FROM service_addons sa JOIN addons a ON a.id=sa.addon WHERE a.business=? AND a.active=1', business.id),
      employees: all(`SELECT id,name,title,photo,minNoticeHours,allowSameDay,maxAdvanceDays,
        (online OR EXISTS (SELECT 1 FROM same_day_openings o WHERE o.employee=employees.id AND o.day=?)) AS online
        FROM employees WHERE business=? AND active=1 ORDER BY id`, today(), business.id),
      employeeAddons: all('SELECT ea.* FROM employee_addons ea JOIN employees e ON e.id=ea.employee WHERE e.business=?', business.id),
      assignments: all('SELECT a.* FROM assignments a JOIN employees e ON e.id=a.employee WHERE e.business=?', business.id)
    };
  }
  requireValue(business, 'Ettevõtet ei leitud.', 404);
  const id = business.id;
  if (post && route === '/api/forgot-password') {
    limitRequests(req, authAttempts, 30);
    requireValue(mailEnabled && publicUrl, 'Parooli taastamiseks pöördu ettevõtte poole.', 409);
    const email = emailAddress(body.email);
    // Vastus on alati sama, et selle kaudu ei saaks kontrollida, kellel on konto.
    transaction(() => {
      const account = one("SELECT id FROM users WHERE business=? AND email=? AND deleted=0 AND password<>'!'", id, email);
      if (account) enqueueMail(email, 'Parooli lähtestamine', `${business.name}\n\nUue parooli saad määrata siin. Link kehtib ühe tunni:\n${new URL(resetLink(account.id, slug, 1), publicUrl)}\n\nKui sina seda ei soovinud, jäta kiri tähelepanuta.`);
    });
    return {};
  }
  if (post && route === '/api/guest-book') {
    limitRequests(req, guestAttempts, 10);
    return transaction(() => {
      const service = serviceBy(id, body.service, body.employee);
      const addons = chosenAddons(id, service.id, body.addons, body.employee);
      requireValue(slots(id, service.id, body.employee, body.day, 0, false, addonMinutes(addons)).includes(body.start), 'See aeg pole vaba.', 409);
      const client = createGuest(id, body.contact, true);
      const booking = insertBooking(id, service, body.employee, client, body.day, body.start, body.note, addons);
      const token = newGuestLink(booking);
      scheduleBookingEmails(booking, { guestToken: token });
      return { link: guestPath(slug, token) };
    });
  }
  if (post && route === '/api/guest-booking') {
    const { token, action = 'view' } = body;
    requireValue(typeof token === 'string' && /^[a-f0-9]{64}$/.test(token), 'Broneeringu link ei kehti.', 404);
    const findBooking = () => {
      const booking = one(bookingQuery + ' JOIN guest_booking_links l ON l.booking=b.id WHERE l.tokenHash=? AND b.business=?', tokenHash(token), id);
      requireValue(booking && (bookingStartAt(booking.day, booking.start) ?? 0) > Date.now(), 'Broneeringu link ei kehti enam.', 404);
      return booking;
    };
    const summary = ({ day, start, end, clientEnd, cents, status, paid, priced, employeeName, serviceName }) => ({
      priced,
      startsAt: startsAt({ day, start }), day, start, end: clientEnd ?? end, cents, status, paid, employeeName, serviceName, canChange: canChangeAsClient({ day, start, status, paid })
    });
    if (action === 'view') return summary(findBooking());
    if (action === 'slots' || action === 'availability') {
      const b = findBooking();
      requireValue(canChangeAsClient(b), 'Seda broneeringut ei saa enam muuta.', 409);
      if (action === 'availability') return availability(id, b.service, [b.employee], body.from, { excluded: b.id });
      return slots(id, b.service, b.employee, body.day, b.id);
    }
    requireValue(action === 'move' || action === 'cancel', 'Tundmatu toiming.');
    return transaction(() => {
      const b = findBooking();
      bookingChanges(id, { id: b.client, role: 'client' }, { ...body, id: b.id }, token);
      return summary(findBooking());
    });
  }
  if (!post && (route === '/api/slots' || route === '/api/availability')) {
    const service = Number(url.searchParams.get('service'));
    const employee = Number(url.searchParams.get('employee'));
    const bookingId = Number(url.searchParams.get('booking'));
    const managed = url.searchParams.get('team') === '1';
    if (managed) requireValue(canManageEmployee(user, employee), 'Juurdepääs puudub.', 403);
    if (bookingId) {
      requireValue(user, 'Logi jätkamiseks sisse.', 401);
      const booking = owned('bookings', id, bookingId);
      const canMove = user.role === 'owner' || (user.role === 'staff' && user.employee === booking.employee) || user.id === booking.client;
      requireValue(canMove && booking.service === service && booking.employee === employee, 'Juurdepääs puudub.', 403);
      if (user.role === 'client') requireValue(canChangeAsClient(booking), 'Seda broneeringut ei saa enam muuta.', 409);
    }
    if (route === '/api/slots') return slots(id, service, employee, url.searchParams.get('day'), bookingId || 0, managed);
    const addons = (url.searchParams.get('addons') || '').split(',').filter(Boolean).map(Number);
    // Ilma spetsialistita otsitakse aegu kõigi seast, kes seda teenust teevad.
    const employees = employee ? [employee] : all('SELECT e.id FROM employees e JOIN assignments a ON a.employee=e.id WHERE e.business=? AND e.active=1 AND a.service=? ORDER BY e.id', id, service).map(row => row.id);
    return availability(id, service, employees, url.searchParams.get('from'), { excluded: bookingId || 0, managed, addons });
  }
  requireValue(user, 'Logi jätkamiseks sisse.', 401);
  if (post && route === '/api/password') {
    limitRequests(req, authAttempts, 30);
    requireValue(passwordMatches(label(body.current, 128), user.password), 'Praegune parool on vale.', 403);
    const password = newPassword(body.password);
    return transaction(() => {
      run('UPDATE users SET password=? WHERE id=?', passwordHash(password), user.id);
      run('DELETE FROM password_resets WHERE user=?', user.id);
      run('DELETE FROM sessions WHERE user=? AND token<>?', user.id, tokenHash(token));
      return {};
    });
  }
  if (!post && route === '/api/my-data') {
    requireValue(user.role === 'client', 'Juurdepääs puudub.', 403);
    return { ettevote: business.name, epost: user.email,
      andmed: one('SELECT firstName,lastName,phone,birthDate FROM client_profiles WHERE user=?', user.id) ?? null,
      pusiklient: all('SELECT e.name FROM employee_regulars er JOIN employees e ON e.id=er.employee WHERE er.client=? ORDER BY e.name', user.id).map(e => e.name),
      broneeringud: all(bookingQuery + ' WHERE b.client=? ORDER BY b.day,b.start', user.id).map(({ day, start, end, clientEnd, serviceName, employeeName, cents, paidCents, status, visit, note }) =>
        ({ day, start: clockTime(start), end: clockTime(clientEnd ?? end), serviceName, employeeName, cents, paidCents, status, visit, note })) };
  }
  if (post && route === '/api/my-employee') {
    // Omanik, kes ise ka teenuseid teeb, seob oma konto endaga meeskonnas.
    requireValue(user.role === 'owner', 'Juurdepääs puudub.', 403);
    run('UPDATE users SET employee=? WHERE id=?', body.employee === null ? null : owned('employees', id, body.employee).id, user.id);
    return {};
  }
  if (post && route === '/api/week-hours') {
    // Kogu nädal korraga: [{ weekday, start, end, pause?: { start, end } }]. Puuduv päev on vaba päev.
    requireValue(canManageEmployee(user, body.employee), 'Juurdepääs puudub.', 403);
    return transaction(() => {
      const employee = owned('employees', id, body.employee);
      requireValue(Array.isArray(body.days) && body.days.length <= 7, 'Kontrolli tööaegu.');
      run('DELETE FROM hours WHERE employee=?', employee.id);
      for (const day of body.days) {
        const start = integer(day?.start, 0, 1439);
        const end = integer(day.end, start + 1, 1440);
        requireValue(!day.pause || (day.pause.start >= start && day.pause.end <= end), 'Paus peab jääma tööaja sisse.');
        run('INSERT OR REPLACE INTO hours VALUES (?,?,?,?)', employee.id, integer(day.weekday, 0, 6), start, end);
      }
      saveBreaks(employee.id, body.days.filter(day => day.pause).map(day => ({ weekday: day.weekday, ...day.pause })));
      return {};
    });
  }
  if (post && route === '/api/employee-services') {
    // Teenindaja profiil: mida ta teeb, aeg kliendile, tegelik tööaeg ja hind. null = üldine väärtus.
    requireValue(canManageEmployee(user, body.employee), 'Juurdepääs puudub.', 403);
    return transaction(() => {
      const employee = owned('employees', id, body.employee);
      const value = (item, low, high) => item === null ? null : integer(item, low, high);
      for (const list of [body.services, body.addons]) requireValue(Array.isArray(list) && list.length <= 500, 'Kontrolli teenuseid.');
      // Peidetud teenuseid profiilis ei näe, seega jäävad need seosed puutumata.
      const hidden = all('SELECT a.service FROM assignments a JOIN services s ON s.id=a.service WHERE a.employee=? AND s.active=0', employee.id).map(row => row.service);
      saveLinks('assignments', 'employee', employee.id, 'service', [...body.services.map(item => item.id), ...hidden], id);
      for (const item of body.services) {
        const service = owned('services', id, item.id);
        const minutes = value(item.minutes, 5, 720), work = value(item.work, 5, 960);
        requireValue(work === null || work >= (minutes ?? service.minutes), `${service.name}: sinu tööaeg ei saa olla lühem kui aeg kliendile.`);
        run('UPDATE assignments SET minutes=?,work=?,cents=? WHERE employee=? AND service=?', minutes, work, value(item.cents, 0, 10000000), employee.id, service.id);
      }
      for (const item of body.addons) run('INSERT OR REPLACE INTO employee_addons VALUES (?,?,?,?)', employee.id, owned('addons', id, item.id).id, value(item.minutes, 0, 240), value(item.cents, 0, 10000000));
      return {};
    });
  }
  if (post && route === '/api/employee-prices') {
    // Inimese oma hinnakiri. Tühi (null) kestus või hind tähendab üldist hinnakirja.
    requireValue(canManageEmployee(user, body.employee), 'Juurdepääs puudub.', 403);
    return transaction(() => {
      const employee = owned('employees', id, body.employee);
      const value = (item, low, high) => item === null ? null : integer(item, low, high);
      for (const list of [body.services, body.addons]) requireValue(Array.isArray(list) && list.length <= 500, 'Kontrolli hinnakirja.');
      for (const item of body.services) {
        const changed = run('UPDATE assignments SET minutes=?,cents=? WHERE employee=? AND service=?', value(item.minutes, 5, 720), value(item.cents, 0, 10000000), employee.id, owned('services', id, item.id).id);
        requireValue(changed.changes, 'See inimene seda teenust ei tee.', 409);
      }
      for (const item of body.addons) run('INSERT OR REPLACE INTO employee_addons VALUES (?,?,?,?)', employee.id, owned('addons', id, item.id).id, value(item.minutes, 0, 240), value(item.cents, 0, 10000000));
      return {};
    });
  }
  if (post && route === '/api/employee-photo') {
    requireValue(canManageEmployee(user, body.employee), 'Juurdepääs puudub.', 403);
    return transaction(() => {
      const employee = owned('employees', id, body.employee);
      run('DELETE FROM employee_photos WHERE employee=?', employee.id);
      if (body.photo !== null) {
        const { type, data } = imageData(body.photo);
        run('INSERT INTO employee_photos VALUES (?,?,?)', employee.id, type, data);
      }
      run('UPDATE employees SET photo=? WHERE id=?', body.photo === null ? null : Date.now(), employee.id);
      return {};
    });
  }
  if (!post && route === '/api/today') {
    requireValue(user.role !== 'client', 'Juurdepääs puudub.', 403);
    const staff = user.role === 'staff';
    const paid = one(`SELECT COALESCE(SUM(p.cents),0) AS total FROM payments p JOIN bookings b ON b.id=p.booking
      WHERE b.business=? AND p.day=? AND (? OR b.employee=?)`, id, today(), Number(!staff), user.employee).total;
    const sales = staff ? 0 : one("SELECT COALESCE(SUM(m.cents),0) AS total FROM movements m JOIN products p ON p.id=m.product WHERE p.business=? AND m.type='sale' AND m.day=?", id, today()).total;
    return { paid, sales };
  }
  if (route === '/api/calendar-settings') {
    requireValue(user.role !== 'client', 'Juurdepääs puudub.', 403);
    if (!post) {
      const staffFilter = user.role === 'staff' ? ' AND id=?' : '';
      const args = staffFilter ? [id, user.employee] : [id];
      const currentDay = today();
      return { today: currentDay, employees: all(`SELECT * FROM employees WHERE business=?${staffFilter} ORDER BY name`, ...args)
        .map(employee => ({ ...employee, openings: all('SELECT id,start,end FROM same_day_openings WHERE employee=? AND day=? ORDER BY start', employee.id, currentDay),
          rooms: all('SELECT room FROM employee_rooms WHERE employee=?', employee.id).map(row => row.room),
          hours: all('SELECT weekday,start,end FROM hours WHERE employee=?', employee.id),
          workdays: all('SELECT weekday FROM hours WHERE employee=? ORDER BY (weekday+6)%7', employee.id).map(row => row.weekday),
          breaks: all('SELECT weekday,start,end FROM breaks WHERE employee=? ORDER BY (weekday+6)%7', employee.id),
          timeOff: all('SELECT id,firstDay,lastDay FROM time_off WHERE employee=? AND lastDay>=? ORDER BY firstDay', employee.id, currentDay) })),
        closures: all('SELECT id,firstDay,lastDay FROM time_off WHERE business=? AND employee IS NULL AND lastDay>=? ORDER BY firstDay', id, currentDay),
        rooms: all('SELECT id,name,active,daily FROM rooms WHERE business=? ORDER BY name', id),
        // Kalender näitab riigipühi suletud päevana: eelmine kuni ülejärgmine aasta.
        holidays: business.closeOnHolidays ? Array.from({ length: 1461 }, (_, index) => new Date(Date.UTC(Number(currentDay.slice(0, 4)) - 1, 0, 1) + index * DAY_MS).toISOString().slice(0, 10))
          .filter(holidayName).map(day => ({ day, name: holidayName(day) })) : [],
        closeOnHolidays: Boolean(business.closeOnHolidays) };
    }
    // employee: null tähendab kogu ettevõtet ja seda saab muuta ainult omanik.
    const wholeBusiness = body.employee === null;
    requireValue(wholeBusiness ? user.role === 'owner' : canManageEmployee(user, body.employee), 'Juurdepääs puudub.', 403);
    return transaction(() => {
      if (body.action === 'time-off') {
        const employee = wholeBusiness ? null : owned('employees', id, body.employee).id;
        const firstDay = date(body.firstDay);
        const lastDay = date(body.lastDay);
        requireValue(lastDay >= firstDay, 'Viimane päev ei saa olla enne esimest päeva.');
        requireValue(lastDay >= today(), 'Vali tänane või tulevane ajavahemik.');
        requireValue((Date.parse(lastDay) - Date.parse(firstDay)) / DAY_MS <= 366, 'Ühe korraga saab märkida kuni aasta.');
        run('INSERT INTO time_off(business,employee,firstDay,lastDay) VALUES (?,?,?,?)', id, employee, firstDay, lastDay);
        // Olemasolevaid aegu ei tühistata vaikimisi, vaid öeldakse, mitu neist vajab lahendamist.
        return { conflicts: one(`SELECT COUNT(*) AS total FROM bookings WHERE business=? AND (? IS NULL OR employee=?)
          AND status='confirmed' AND day BETWEEN ? AND ? AND day>=?`, id, employee, employee, firstDay, lastDay, today()).total };
      }
      if (body.action === 'remove-time-off') {
        const removed = run('DELETE FROM time_off WHERE id=? AND business=? AND employee IS ?', integer(body.timeOff, 1, Number.MAX_SAFE_INTEGER), id, body.employee);
        requireValue(removed.changes, 'Puhkust ei leitud.', 404);
        return {};
      }
      if (wholeBusiness) {
        requireValue(body.action === 'holidays', 'Tundmatu toiming.');
        requireValue(typeof body.closeOnHolidays === 'boolean', 'Vali riigipühade seade.');
        run('UPDATE businesses SET closeOnHolidays=? WHERE id=?', Number(body.closeOnHolidays), id);
        return {};
      }
      const employee = owned('employees', id, body.employee);
      if (body.action === 'rooms') {
        saveLinks('employee_rooms', 'employee', employee.id, 'room', body.rooms, id);
        return { missing: assignRooms(id, employee.id) };
      }
      if (body.action === 'breaks') {
        saveBreaks(employee.id, body.days);
        return {};
      }
      if (body.action === 'break') {
        const start = integer(body.start, 0, 1439);
        const end = integer(body.end, start + 1, 1440);
        requireValue(Array.isArray(body.weekdays) && body.weekdays.length > 0 && body.weekdays.length <= 7, 'Vali nädalapäev.');
        for (const weekday of body.weekdays) run(`INSERT INTO breaks(employee,weekday,start,end) VALUES (?,?,?,?)
          ON CONFLICT(employee,weekday) DO UPDATE SET start=excluded.start,end=excluded.end`, employee.id, integer(weekday, 0, 6), start, end);
        return {};
      }
      if (body.action === 'remove-break') {
        requireValue(run('DELETE FROM breaks WHERE employee=? AND weekday=?', employee.id, integer(body.weekday, 0, 6)).changes, 'Pausi ei leitud.', 404);
        return {};
      }
      if (body.action === 'notification') {
        run('UPDATE employees SET notificationEmail=? WHERE id=?', optionalEmail(body.email), employee.id);
        return {};
      }
      if (body.action === 'policy') {
        const notice = integer(body.minNoticeHours, 0, 720);
        requireValue(typeof body.allowSameDay === 'boolean', 'Vali tänase broneerimise seade.');
        const advance = body.maxAdvanceDays === null ? null : integer(body.maxAdvanceDays, 0, 730);
        run('UPDATE employees SET minNoticeHours=?,allowSameDay=?,maxAdvanceDays=? WHERE id=?', notice, Number(body.allowSameDay), advance, employee.id);
        if (body.online !== undefined) {
          requireValue(typeof body.online === 'boolean', 'Vali veebibroneerimise seade.');
          run('UPDATE employees SET online=? WHERE id=?', Number(body.online), employee.id);
        }
        return {};
      }
      const now = Date.now();
      const currentDay = today(localNow(now));
      requireValue(date(body.day) === currentDay, 'Kuupäev on vahetunud. Värskenda kalendriseadeid.', 409);
      if (body.action === 'open-today') {
        requireValue(employee.active, 'Mitteaktiivse spetsialisti aegu ei saa avada.', 409);
        const start = integer(body.start, 0, 1439);
        const end = integer(body.end, start + 1, 1440);
        requireValue((bookingStartAt(currentDay, end - 1) ?? 0) + 60000 > now, 'Ajavahemik peab ulatuma tulevikku.');
        requireValue(!one('SELECT id FROM same_day_openings WHERE employee=? AND day=? AND start<? AND end>?', employee.id, currentDay, end, start),
          'See vahemik kattub juba avatud vahemikuga.', 409);
        run('INSERT INTO same_day_openings(employee,day,start,end) VALUES (?,?,?,?)', employee.id, currentDay, start, end);
      } else {
        requireValue(body.action === 'close-today', 'Tundmatu toiming.');
        const opening = integer(body.opening, 1, Number.MAX_SAFE_INTEGER);
        requireValue(run('DELETE FROM same_day_openings WHERE id=? AND employee=? AND day=?', opening, employee.id, currentDay).changes, 'Ajavahemikku ei leitud.', 404);
      }
      return {};
    });
  }
  if (route === '/api/client-profile') {
    requireValue(user.role === 'client', 'Juurdepääs puudub.', 403);
    if (post) {
      saveClientProfile(user.id, body);
      return {};
    }
    return { email: user.email, ...one('SELECT firstName,lastName,phone,birthDate FROM client_profiles WHERE user=?', user.id) };
  }
  if (!post && route === '/api/birthdays') {
    requireValue(user.role !== 'client', 'Juurdepääs puudub.', 403);
    // Üks rida iga püsikliendi ja tema teenindaja kohta. Töötaja näeb ainult oma püsikliente.
    return all(`SELECT r.client,r.employee,e.name AS employeeName,p.firstName,p.firstName || ' ' || p.lastName AS name,p.phone,p.birthDate,
        CASE WHEN g.user IS NULL THEN u.email ELSE g.email END AS email
      FROM employee_regulars r JOIN employees e ON e.id=r.employee JOIN users u ON u.id=r.client JOIN client_profiles p ON p.user=u.id LEFT JOIN guest_clients g ON g.user=u.id
      WHERE u.business=? AND u.deleted=0 AND p.birthDate<>'' ${user.role === 'staff' ? 'AND r.employee=?' : ''} ORDER BY p.firstName,p.lastName,e.id`, ...(user.role === 'staff' ? [id, user.employee] : [id]));
  }
  if (!post && route === '/api/clients') {
    requireValue(user.role !== 'client', 'Juurdepääs puudub.', 403);
    const only = user.role === 'staff' ? user.employee : null;
    // Kelle juures klient käib: toimunud külastused ja püsikliendi märge teenindaja kaupa.
    const links = all(`SELECT x.client,x.employee,e.name,SUM(x.visit) AS visits,MAX(x.day) AS latest,MAX(x.regular) AS regular FROM (
        SELECT client,employee,day<=? AND visit IS NOT 'noshow' AS visit,CASE WHEN day<=? AND visit IS NOT 'noshow' THEN day END AS day,0 AS regular FROM bookings WHERE business=? AND status='confirmed'
        UNION ALL SELECT client,employee,0,NULL,1 FROM employee_regulars
      ) x JOIN employees e ON e.id=x.employee WHERE e.business=? AND (? IS NULL OR x.employee=?) GROUP BY x.client,x.employee ORDER BY regular DESC,visits DESC,e.id`, today(), today(), id, id, only, only);
    const byClient = Map.groupBy(links, link => link.client);
    return all(`SELECT u.id,CASE WHEN g.user IS NULL THEN u.email ELSE g.email END AS email,g.user IS NOT NULL AS guest,p.firstName,p.lastName,p.phone,p.birthDate
      FROM users u LEFT JOIN client_profiles p ON p.user=u.id LEFT JOIN guest_clients g ON g.user=u.id WHERE u.business=? AND u.role='client' AND u.deleted=0`, id)
      .map(client => { const own = byClient.get(client.id) ?? []; return { ...client, visits: own.reduce((sum, link) => sum + link.visits, 0), links: own.map(({ client: _, ...link }) => link) }; })
      .filter(client => only === null || client.links.length);
  }
  if (!post && route === '/api/booking-clients') {
    requireValue(user.role !== 'client', 'Juurdepääs puudub.', 403);
    return all(`SELECT u.id, COALESCE(p.firstName || ' ' || p.lastName, u.email) AS name, p.phone
      FROM users u LEFT JOIN client_profiles p ON p.user=u.id
      WHERE u.business=? AND u.role='client' AND u.deleted=0 ORDER BY name`, id);
  }
  if (!post && route === '/api/bookings') {
    const condition = { owner: '', staff: ' AND b.employee=?', client: ' AND b.client=?' }[user.role];
    const args = { owner: [], staff: [user.employee], client: [user.id] }[user.role];
    const bookings = all(bookingQuery + ' WHERE b.business=?' + condition + ' ORDER BY b.day DESC,b.start', id, ...args);
    // Püsikliendi märge on meeskonna enda info.
    if (user.role === 'client') for (const booking of bookings) delete booking.regular;
    if (user.role === 'client') for (const booking of bookings) Object.assign(booking, { end: booking.clientEnd ?? booking.end, canChange: canChangeAsClient(booking), startsAt: startsAt(booking) });
    return bookings;
  }
  if (post && route === '/api/bookings') {
    return transaction(() => {
      const managed = user.role !== 'client';
      requireValue(user.role !== 'staff' || body.employee === user.employee, 'Saad broneerida ainult oma kalendrisse.', 403);
      let client = user.id;
      if (managed) {
        if (body.newClient) {
          client = createGuest(id, body.newClient);
          if (body.regular === true) setRegular(id, body.employee, client, true);
        } else {
          const account = body.clientId
            ? owned('users', id, body.clientId)
            : one("SELECT id,role FROM users WHERE business=? AND email=? AND role='client'", id, emailAddress(body.clientEmail));
          requireValue(account?.role === 'client', 'Kliendikaarti ei leitud.', 404);
          client = account.id;
        }
      }
      const service = serviceBy(id, body.service, body.employee);
      const addons = chosenAddons(id, service.id, body.addons, body.employee);
      const repeats = integer(body.repeats ?? 1, 1, 12);
      const firstDay = new Date(date(body.day));
      for (let index = 0; index < repeats; index++) {
        const day = new Date(firstDay.getTime() + index * 604800000).toISOString().slice(0, 10);
        requireValue(slots(id, service.id, body.employee, day, 0, managed, addonMinutes(addons)).includes(body.start), managed && roomTakenBy(id, service.id, body.employee, day) || `Aeg pole vaba (${dateLabel(day)}).`, 409);
        const booking = insertBooking(id, service, body.employee, client, day, body.start, body.note, addons);
        scheduleBookingEmails(booking);
      }
      return { count: repeats };
    });
  }
  if (post && route === '/api/booking-action') return transaction(() => bookingChanges(id, user, body) ?? {});
  // Töötaja haldab oma kliente ise, kõik muu siit edasi on ainult omanikule.
  const staffAllowed = user.role === 'staff' && ['/api/client', '/api/edit-client', '/api/regular-client'].includes(route);
  requireValue(user.role === 'owner' || staffAllowed, 'Juurdepääs puudub.', 403);
  if (!post && route === '/api/manage') return {
    services: all('SELECT * FROM services WHERE business=? AND deleted=0 ORDER BY position,id', id),
    addons: all('SELECT * FROM addons WHERE business=? ORDER BY id', id),
    serviceAddons: all('SELECT sa.* FROM service_addons sa JOIN addons a ON a.id=sa.addon WHERE a.business=?', id),
    employees: all('SELECT * FROM employees WHERE business=? ORDER BY id', id),
    hours: all('SELECT h.* FROM hours h JOIN employees e ON e.id=h.employee WHERE e.business=? ORDER BY h.employee,(h.weekday+6)%7', id),
    products: all('SELECT p.*,s.name AS supplierName FROM products p LEFT JOIN suppliers s ON s.id=p.supplierId WHERE p.business=? ORDER BY p.active DESC,p.name', id),
    suppliers: all('SELECT * FROM suppliers WHERE business=? ORDER BY name', id),
    serviceProducts: all('SELECT sp.* FROM service_products sp JOIN services s ON s.id=sp.service WHERE s.business=?', id),
    rooms: all('SELECT * FROM rooms WHERE business=? ORDER BY name', id),
    employeeRooms: all('SELECT er.* FROM employee_rooms er JOIN rooms r ON r.id=er.room WHERE r.business=?', id),
    serviceRooms: all('SELECT sr.* FROM service_rooms sr JOIN rooms r ON r.id=sr.room WHERE r.business=?', id),
    payments: all('SELECT p.* FROM payments p JOIN bookings b ON b.id=p.booking WHERE b.business=? ORDER BY p.day', id),
    accounts: all("SELECT id,email,employee FROM users WHERE business=? AND role='staff' ORDER BY email", id),
    movements: all('SELECT m.*,p.name FROM movements m JOIN products p ON p.id=m.product WHERE p.business=? ORDER BY m.id DESC', id),
    expenses: all('SELECT * FROM expenses WHERE business=? ORDER BY day DESC', id),
    clients: all(`SELECT u.id,CASE WHEN g.user IS NULL THEN u.email ELSE g.email END AS email,
        g.user IS NOT NULL AS guest,p.firstName,p.lastName,p.phone,p.birthDate,EXISTS (SELECT 1 FROM employee_regulars er WHERE er.client=u.id) AS regular,
        COUNT(b.id) AS visits, MAX(b.day) AS latest FROM users u
      LEFT JOIN client_profiles p ON p.user=u.id
      LEFT JOIN guest_clients g ON g.user=u.id
      LEFT JOIN bookings b ON b.client=u.id AND b.status='confirmed'
      WHERE u.business=? AND u.role='client' AND u.deleted=0 GROUP BY u.id ORDER BY u.email`, id)
  };
  requireValue(post, 'Lehte ei leitud.', 404);
  if (route === '/api/import') {
    // Eelvaade teeb kõik läbi ja võtab siis tagasi, nii on numbrid täpselt samad.
    const undo = new Error('eelvaade');
    let sum;
    if (body.preview !== true) {
      try {
        const folder = process.env.AJORA_BACKUP_DIR || 'backups';
        mkdirSync(folder, { recursive: true, mode: 0o700 });
        db.prepare('VACUUM INTO ?').run(join(folder, `enne-toomist-${new Date().toISOString().slice(0, 23).replace(/[:T.]/g, '-')}.sqlite`));
      } catch (error) { console.error(error); requireValue(false, 'Varukoopiat ei saanud teha, seega ei lisatud midagi. Kontrolli kausta „backups“.', 500); }
    }
    try { transaction(() => { sum = importRows(id, body); if (body.preview === true) throw undo; }); } catch (error) { if (error !== undo) throw error; }
    return sum;
  }
  return transaction(() => {
    switch (route) {
      case '/api/business-address': {
        const address = body.address === '' ? '' : label(body.address, 250);
        run('UPDATE businesses SET address=?,phone=?,email=?,privacy=? WHERE id=?', address,
          body.phone === undefined ? business.phone : body.phone ? phoneNumber(body.phone) : '',
          body.email === undefined ? business.email : optionalEmail(body.email) ?? '',
          body.privacy === undefined ? business.privacy : optionalText(body.privacy, 5000), id);
        break;
      }
      case '/api/client': {
        const client = createGuest(id, body);
        // Töötaja lisatud klient on alati tema enda püsiklient, muidu ei näeks ta teda oma nimekirjas.
        const employee = user.role === 'staff' ? user.employee : body.employee;
        if (employee) setRegular(id, employee, client, true);
        return { id: client };
      }
      case '/api/edit-client': {
        const client = owned('users', id, body.id);
        requireValue(client.role === 'client' && !client.deleted, 'Vali kliendikonto.');
        requireValue(user.role === 'owner' || isClientOf(user.employee, client.id), 'Saad muuta ainult oma kliente.', 403);
        const guest = one('SELECT email FROM guest_clients WHERE user=?', client.id);
        // Kliendi konto e-post on ka sisselogimise nimi, seda saab muuta ainult omanik.
        if (user.role === 'staff' && !guest) body.email = client.email;
        const email = guest ? optionalEmail(body.email) : emailAddress(body.email);
        if (!guest) requireValue(!one('SELECT id FROM users WHERE business=? AND email=? AND id<>?', id, email, client.id),
          'See e-post on ettevõttes juba kasutusel.', 409);
        saveClientProfile(client.id, body);
        if (guest) run('UPDATE guest_clients SET email=? WHERE user=?', email, client.id);
        else run('UPDATE users SET email=? WHERE id=?', email, client.id);
        const previousEmail = guest ? guest.email : client.email;
        if (email !== previousEmail) {
          const pending = all(`SELECT m.* FROM booking_emails m JOIN bookings b ON b.id=m.booking WHERE b.client=? AND m.finished=0 AND m.kind<>'staff-booking'`, client.id);
          const linked = all(`SELECT b.id FROM bookings b JOIN guest_booking_links l ON l.booking=b.id WHERE b.client=?`, client.id);
          const linkedIds = new Set(linked.map(b => b.id));
          for (const job of pending) {
            run('DELETE FROM booking_emails WHERE id=?', job.id);
            if (email && !linkedIds.has(job.booking)) run('INSERT INTO booking_emails (id,booking,recipient,subject,body,due,dueAt,kind) VALUES (?,?,?,?,?,?,?,?)',
              randomBytes(16).toString('hex'), job.booking, email, job.subject, job.body, job.due, job.dueAt, job.kind);
          }
          for (const { id: booking } of linked) {
            run('DELETE FROM guest_booking_links WHERE booking=?', booking);
            run("DELETE FROM booking_emails WHERE booking=? AND kind<>'staff-booking'", booking);
            if (email && mailEnabled) scheduleBookingEmails(booking, { guestToken: publicUrl ? newGuestLink(booking) : undefined, notifyStaff: false });
          }
        }
        break;
      }
      case '/api/regular-client': {
        const client = owned('users', id, body.id);
        requireValue(client.role === 'client' && !client.deleted, 'Vali kliendikonto.');
        requireValue(typeof body.regular === 'boolean', 'Vali püsikliendi staatus.');
        requireValue(canManageEmployee(user, body.employee), 'Saad muuta ainult oma püsikliente.', 403);
        setRegular(id, body.employee, client.id, body.regular);
        break;
      }
      case '/api/reset-link': {
        const account = owned('users', id, body.user);
        requireValue(account.role !== 'owner' && !account.deleted && account.password !== '!', 'Sellele kontole ei saa linki luua.', 409);
        return { link: resetLink(account.id, slug, 24) };
      }
      case '/api/delete-client': {
        const client = owned('users', id, body.id);
        requireValue(client.role === 'client' && !client.deleted, 'Vali kliendikonto.');
        requireValue(!one("SELECT id FROM bookings WHERE client=? AND status='confirmed' AND visit IS NULL AND day>=?", client.id, today()),
          'Kliendil on tulevasi broneeringuid. Tühista need enne.', 409);
        // Broneeringu ja makse kirjed jäävad arvestuse jaoks alles, isikuandmed kustutatakse.
        run("UPDATE users SET email=?,password='!',deleted=1 WHERE id=?", randomBytes(24).toString('hex') + '@deleted.invalid', client.id);
        run("UPDATE client_profiles SET firstName='Kustutatud',lastName='klient',phone='',birthDate='' WHERE user=?", client.id);
        const contactEmail = one('SELECT email FROM guest_clients WHERE user=?', client.id)?.email ?? client.email;
        run('INSERT INTO guest_clients VALUES (?,NULL) ON CONFLICT(user) DO UPDATE SET email=NULL', client.id);
        run('DELETE FROM employee_regulars WHERE client=?', client.id);
        for (const table of ['sessions', 'password_resets']) run(`DELETE FROM ${table} WHERE user=?`, client.id);
        run("UPDATE bookings SET note='' WHERE client=?", client.id);
        for (const table of ['booking_emails', 'guest_booking_links']) run(`DELETE FROM ${table} WHERE booking IN (SELECT id FROM bookings WHERE client=?)`, client.id);
        run('DELETE FROM outbox WHERE recipient=?', contactEmail);
        break;
      }
      case '/api/addon': {
        const values = [label(body.name), integer(body.minutes, 0, 240), body.cents === null ? null : integer(body.cents, 0, 10000000), body.active === false ? 0 : 1];
        let addon = body.id;
        if (addon) {
          owned('addons', id, addon);
          run('UPDATE addons SET name=?,minutes=?,cents=?,active=? WHERE id=?', ...values, addon);
        } else addon = run('INSERT INTO addons(name,minutes,cents,active,business) VALUES (?,?,?,?,?)', ...values, id).lastInsertRowid;
        if (body.services !== undefined) saveLinks('service_addons', 'addon', addon, 'service', body.services, id);
        return { id: addon };
      }
      case '/api/delete-service': {
        const service = owned('services', id, body.id).id;
        requireValue(!one("SELECT id FROM bookings WHERE service=? AND status='confirmed' AND visit IS NULL AND day>=?", service, today()), 'Sellel teenusel on tulevasi broneeringuid. Tühista need enne või peida teenus.', 409);
        for (const table of ['assignments', 'service_rooms', 'service_addons', 'service_products']) run(`DELETE FROM ${table} WHERE service=?`, service);
        // Varasemate broneeringutega teenus jääb aruannete jaoks andmebaasi, aga pole enam kuskil näha.
        if (one('SELECT id FROM bookings WHERE service=?', service)) run('UPDATE services SET active=0,deleted=1 WHERE id=?', service);
        else run('DELETE FROM services WHERE id=?', service);
        break;
      }
      case '/api/delete-addon': {
        const addon = owned('addons', id, body.id).id;
        for (const table of ['service_addons', 'employee_addons']) run(`DELETE FROM ${table} WHERE addon=?`, addon);
        run('DELETE FROM addons WHERE id=?', addon);
        break;
      }
      case '/api/price-list': {
        // Hinnakiri korraga: cents null tähendab, et hind on täpsustamisel.
        for (const table of ['services', 'addons']) {
          requireValue(Array.isArray(body[table]) && body[table].length <= 500, 'Kontrolli hinnakirja.');
          for (const item of body[table]) {
            const cents = item.cents === null ? null : integer(item.cents, 0, 10000000);
            owned(table, id, item.id);
            if (table === 'services') run('UPDATE services SET minutes=?,cents=?,priced=? WHERE id=?', integer(item.minutes, 5, 720), cents ?? 0, Number(cents !== null), item.id);
            else run('UPDATE addons SET minutes=?,cents=? WHERE id=?', integer(item.minutes, 0, 240), cents, item.id);
          }
        }
        break;
      }
      case '/api/import-services': {
        return { added: importServices(id, body.people, body.hideOthers === true) };
      }
      case '/api/room': {
        const values = [label(body.name), body.active === false ? 0 : 1];
        const room = body.id ? owned('rooms', id, body.id).id : run('INSERT INTO rooms(name,active,business) VALUES (?,?,?)', ...values, id).lastInsertRowid;
        run('UPDATE rooms SET name=?,active=? WHERE id=?', ...values, room);
        if (body.daily !== undefined) run('UPDATE rooms SET daily=? WHERE id=?', Number(body.daily === true), room);
        if (body.employees === undefined) return { id: room, missing: 0 };
        const before = all('SELECT employee FROM employee_rooms WHERE room=?', room).map(row => row.employee);
        saveLinks('employee_rooms', 'room', room, 'employee', body.employees, id);
        return { id: room, missing: [...new Set([...before, ...body.employees])].reduce((total, employee) => total + assignRooms(id, employee), 0) };
      }
      case '/api/supplier': {
        const values = [label(body.name), optionalText(body.contact, 100), optionalEmail(body.email), body.phone ? phoneNumber(body.phone) : ''];
        requireValue(!one('SELECT id FROM suppliers WHERE business=? AND name=? AND id<>?', id, values[0], body.id ?? 0), 'Selle nimega tarnija on juba olemas.', 409);
        if (body.id) {
          owned('suppliers', id, body.id);
          run('UPDATE suppliers SET name=?,contact=?,email=?,phone=? WHERE id=?', ...values, body.id);
        } else run('INSERT INTO suppliers(name,contact,email,phone,business) VALUES (?,?,?,?,?)', ...values, id);
        break;
      }
      case '/api/service-product': {
        const service = owned('services', id, body.service);
        const product = owned('products', id, body.product);
        const quantity = integer(body.quantity, 0, 1000);
        if (quantity) run('INSERT INTO service_products VALUES (?,?,?) ON CONFLICT(service,product) DO UPDATE SET quantity=excluded.quantity', service.id, product.id, quantity);
        else run('DELETE FROM service_products WHERE service=? AND product=?', service.id, product.id);
        break;
      }
      case '/api/service': {
        const values = [label(body.name), integer(body.minutes, 5, 720), integer(body.cents ?? 0, 0, 10000000), Number(body.cents !== null), body.active === false ? 0 : 1];
        let service = body.id;
        if (service) {
          owned('services', id, service);
          run('UPDATE services SET name=?,minutes=?,cents=?,priced=?,active=? WHERE id=?', ...values, service);
        } else service = run('INSERT INTO services(name,minutes,cents,priced,active,business,position) VALUES (?,?,?,?,?,?,(SELECT COALESCE(MAX(position),0)+1 FROM services WHERE business=?))', ...values, id, id).lastInsertRowid;
        if (body.description !== undefined) run('UPDATE services SET description=? WHERE id=?', optionalText(body.description, 500), service);
        if (body.category !== undefined) run('UPDATE services SET category=? WHERE id=?', optionalText(body.category, 60), service);
        if (body.rooms !== undefined) saveLinks('service_rooms', 'service', service, 'room', body.rooms, id);
        if (body.addons !== undefined) saveLinks('service_addons', 'service', service, 'addon', body.addons, id);
        if (body.employees !== undefined) saveLinks('assignments', 'service', service, 'employee', body.employees, id);
        if (body.products !== undefined) {
          requireValue(Array.isArray(body.products), 'Kontrolli materjale.');
          run('DELETE FROM service_products WHERE service=?', service);
          for (const { product, quantity } of body.products) run('INSERT OR REPLACE INTO service_products VALUES (?,?,?)', service, owned('products', id, product).id, integer(quantity, 1, 1000));
        }
        return { id: service };
      }
      case '/api/employee': {
        if (body.id) {
          owned('employees', id, body.id);
          run('UPDATE employees SET name=?,active=? WHERE id=?', label(body.name), body.active === false ? 0 : 1, body.id);
          if (body.active === false) run("DELETE FROM sessions WHERE user IN (SELECT id FROM users WHERE role='staff' AND employee=?)", body.id);
        }
        const employee = body.id ?? run('INSERT INTO employees(business,name) VALUES (?,?)', id, label(body.name)).lastInsertRowid;
        if (body.title !== undefined) run('UPDATE employees SET title=? WHERE id=?', optionalText(body.title, 100), employee);
        if (body.services !== undefined) saveLinks('assignments', 'employee', employee, 'service', body.services, id);
        return { id: employee };
      }
      case '/api/branding': {
        if (body.theme !== undefined) {
          requireValue(THEMES.includes(body.theme), 'Vali värviteema.');
          run('UPDATE businesses SET theme=? WHERE id=?', body.theme, id);
        }
        if (body.logo === null) run('DELETE FROM business_logos WHERE business=?', id);
        else if (body.logo !== undefined) {
          const { type, data } = imageData(body.logo);
          run('INSERT OR REPLACE INTO business_logos VALUES (?,?,?,?)', id, type, data, Date.now());
        }
        break;
      }
      case '/api/staff-account': {
        const employee = owned('employees', id, body.employee);
        const email = emailAddress(body.email);
        const password = newPassword(body.password);
        requireValue(!one('SELECT id FROM users WHERE business=? AND email=?', id, email), 'E-post on juba kasutusel.', 409);
        run("INSERT INTO users(business,email,password,role,employee) VALUES (?,?,?,'staff',?)", id, email, passwordHash(password), employee.id);
        break;
      }
      case '/api/assignment': {
        const employee = owned('employees', id, body.employee);
        const service = owned('services', id, body.service);
        if (body.remove) run('DELETE FROM assignments WHERE employee=? AND service=?', employee.id, service.id);
        else run('INSERT OR IGNORE INTO assignments(employee,service) VALUES (?,?)', employee.id, service.id);
        break;
      }
      case '/api/hours': {
        const employee = owned('employees', id, body.employee);
        const weekday = integer(body.weekday, 0, 6);
        if (body.closed) run('DELETE FROM hours WHERE employee=? AND weekday=?', employee.id, weekday);
        else {
          const start = integer(body.start, 0, 1439);
          const end = integer(body.end, start + 1, 1440);
          run('INSERT INTO hours VALUES (?,?,?,?) ON CONFLICT(employee,weekday) DO UPDATE SET start=excluded.start,end=excluded.end', employee.id, weekday, start, end);
        }
        break;
      }
      case '/api/product': {
        const supplier = body.supplier ? owned('suppliers', id, body.supplier) : null;
        const values = [label(body.name), supplier?.name ?? '', supplier?.id ?? null, integer(body.minimum, 0, 1000000),
          integer(body.cost, 0, 10000000), integer(body.price, 0, 10000000), body.active === false ? 0 : 1];
        if (body.id) {
          owned('products', id, body.id);
          run('UPDATE products SET name=?,supplier=?,supplierId=?,minimum=?,cost=?,price=?,active=? WHERE id=?', ...values, body.id);
          refreshLowStock(body.id);
        } else run('INSERT INTO products(name,supplier,supplierId,minimum,cost,price,active,business) VALUES (?,?,?,?,?,?,?,?)', ...values, id);
        break;
      }
      case '/api/movement': {
        const product = owned('products', id, body.product);
        requireValue(['purchase','sale','consumption','count'].includes(body.type), 'Vali laoliikumise tüüp.');
        const quantity = integer(body.quantity, body.type === 'count' ? 0 : 1, 1000000);
        const delta = { purchase: quantity, sale: -quantity, consumption: -quantity, count: quantity - product.stock }[body.type];
        requireValue(product.active, 'Toode on arhiivis.', 409);
        requireValue(delta >= 0 || body.type === 'count' || product.stock + delta >= 0, 'Laos pole piisavalt ühikuid.', 409);
        const cents = { purchase: product.cost * quantity, sale: product.price * quantity, consumption: 0, count: 0 }[body.type];
        changeStock(product, delta, body.type, cents, { cost: ['sale', 'consumption'].includes(body.type) ? product.cost * quantity : null });
        break;
      }
      case '/api/expense':
        run('INSERT INTO expenses(business,name,cents,day) VALUES (?,?,?,?)', id, label(body.name), integer(body.cents, 1, 10000000), date(body.day));
        break;
      default:
        requireValue(false, 'Lehte ei leitud.', 404);
    }
    return {};
  });
}

// Serveeritakse ainult public-kausta faile, mis on serveri käivitamisel olemas.
const types = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', woff: 'font/woff' };
const assets = new Map(readdirSync(new URL('./public/', import.meta.url)).filter(name => types[name.split('.').at(-1)])
  .map(name => ['/' + name, [name, types[name.split('.').at(-1)]]]));
assets.set('/', assets.get('/index.html'));
http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; form-action 'self'");
  if (config.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(await api(req, res, url)));
      if (req.method === 'POST') void deliverEmails();
    } else if (['/logo', '/photo'].includes(url.pathname) && req.method === 'GET') {
      const logo = url.pathname === '/photo' ? one('SELECT type,data FROM employee_photos WHERE employee=?', Number(url.searchParams.get('employee')) || 0) : one('SELECT l.type,l.data FROM business_logos l JOIN businesses b ON b.id=l.business WHERE b.slug=?', url.searchParams.get('company') || '');
      requireValue(logo, 'Pilti ei leitud.', 404);
      res.setHeader('Content-Type', logo.type);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.end(logo.data);
    } else {
      const asset = assets.get(url.pathname);
      requireValue(asset && req.method === 'GET', 'Lehte ei leitud.', 404);
      res.setHeader('Content-Type', asset[1]);
      // Pärast uuendust peab brauser alati küsima uue versiooni.
      res.setHeader('Cache-Control', 'no-cache');
      res.end(readFileSync(new URL('./public/' + asset[0], import.meta.url)));
    }
  } catch (error) {
    if (!error.status) console.error(error);
    res.statusCode = error.status || 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: error.status ? error.message : 'Serveris tekkis viga.' }));
  }
}).listen(config.port, config.host, function () {
  const host = config.host.includes(':') ? `[${config.host}]` : config.host;
  console.log(`AJORA töötab aadressil http://${host}:${this.address().port}`);
  if (demoPassword) console.log(`Kohaliku demo omaniku konto: ${demoOwnerEmail}\nÜhekordselt kuvatav demoparool: ${demoPassword}`);
});
let sending = false;
let wakeRequested = false;
async function deliverEmails() {
  if (!mailEnabled) return;
  wakeRequested = true;
  if (sending) return;
  sending = true;
  try {
    while (wakeRequested) {
      wakeRequested = false;
      await sendBookingEmails();
      await sendOutbox();
    }
  } catch (error) { console.error('E-kirjade järjekorra viga:', error.message); }
  finally { sending = false; }
}
if (mailEnabled) {
  void deliverEmails();
  setInterval(deliverEmails, 15000).unref();
}
