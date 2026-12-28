import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { bookingStartAt, canChangeAsClient, DAY_MS, localNow, today } from './booking-time.js';
import { dateLabel } from './public/date-format.js';
import { runtimeConfig } from './runtime-config.js';

const config = runtimeConfig();
const db = new DatabaseSync(config.dbPath);
const SCHEMA_VERSION = 3;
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
function saveClientProfile(user, body, guest = false) {
  const firstName = label(body.firstName, 100);
  const lastName = label(body.lastName, 100);
  const phone = label(body.phone, 32);
  const digits = phone.replace(/\D/g, '');
  requireValue(/^\+?[\d\s().-]+$/.test(phone) && digits.length >= 5 && digits.length <= 15, 'Sisesta kehtiv telefoninumber.');
  const birthDate = guest && !body.birthDate ? '' : date(body.birthDate);
  requireValue(!birthDate || (birthDate <= today() && birthDate >= '0001-01-01'), 'Sisesta kehtiv sünnikuupäev.');
  run(`INSERT INTO client_profiles (user, firstName, lastName, phone, birthDate) VALUES (?,?,?,?,?)
    ON CONFLICT(user) DO UPDATE SET firstName=excluded.firstName, lastName=excluded.lastName,
    phone=excluded.phone, birthDate=excluded.birthDate`, user, firstName, lastName, phone, birthDate);
}
function createGuest(business, body, publicBooking = false) {
  requireValue(body && typeof body === 'object' && !Array.isArray(body), 'Sisesta kliendi andmed.');
  const email = publicBooking ? emailAddress(body.email) : optionalEmail(body.email);
  const loginId = randomBytes(24).toString('hex') + '@guest.invalid';
  const client = run("INSERT INTO users(business,email,password,role) VALUES (?,?,?,'client')", business, loginId, '!').lastInsertRowid;
  saveClientProfile(client, publicBooking ? { firstName: body.firstName, lastName: body.lastName, phone: body.phone } : body, true);
  run('INSERT INTO guest_clients VALUES (?,?)', client, email);
  return client;
}
function owned(table, business, id) {
  const item = one(`SELECT * FROM ${table} WHERE business=? AND id=?`, business, integer(id, 1, Number.MAX_SAFE_INTEGER));
  requireValue(item, 'Kirjet ei leitud.', 404);
  return item;
}

const demoPassword = config.demo && transaction(() => {
  if (one('SELECT id FROM businesses WHERE slug=?', 'stuudio-b')) return;
  const generated = randomBytes(18).toString('base64url');
  const business = run('INSERT INTO businesses(slug,name) VALUES (?,?)', 'stuudio-b', 'Stuudio B').lastInsertRowid;
  run('INSERT INTO users(business,email,password,role) VALUES (?,?,?,?)', business, demoOwnerEmail, passwordHash(generated), 'owner');
  for (const [name, service, minutes, cents] of [
    ['Spetsialist A', 'Geellakkimine', 60, 3000], ['Spetsialist B', 'Pediküür', 75, 4000],
    ['Spetsialist C', 'Lash lift', 60, 3500], ['Spetsialist D', 'Klassikaline massaaž', 50, 3000]
  ]) {
    const employee = run('INSERT INTO employees(business,name) VALUES (?,?)', business, name).lastInsertRowid;
    const serviceId = run('INSERT INTO services(business,name,minutes,cents) VALUES (?,?,?,?)', business, service, minutes, cents).lastInsertRowid;
    run('INSERT INTO assignments VALUES (?,?)', employee, serviceId);
    for (let day = 1; day <= 5; day++) run('INSERT INTO hours VALUES (?,?,?,?)', employee, day, 540, 1020);
  }
  run('INSERT INTO products(business,name,supplier,stock,minimum,cost,price) VALUES (?,?,?,?,?,?,?)', business, 'Küünenahaõli', 'Näidistarnija', 3, 5, 400, 900);
  return generated;
});

function canManageEmployee(user, employee) {
  return user?.role === 'owner' || (user?.role === 'staff' && user.employee === employee);
}
function slots(business, serviceId, employeeId, day, excludedBooking = 0, managed = false) {
  date(day);
  const service = owned('services', business, serviceId);
  const employee = owned('employees', business, employeeId);
  const now = Date.now();
  const currentDay = today(localNow(now));
  if (!service.active || !employee.active || day < currentDay) return [];
  if (!one('SELECT 1 FROM assignments WHERE employee=? AND service=?', employeeId, serviceId)) return [];
  if (!managed && employee.maxAdvanceDays !== null && (Date.parse(day) - Date.parse(currentDay)) / DAY_MS > employee.maxAdvanceDays) return [];

  const ranges = day === currentDay ? all('SELECT start,end FROM same_day_openings WHERE employee=? AND day=?', employeeId, day) : [];
  const normalHours = one('SELECT start,end FROM hours WHERE employee=? AND weekday=?', employeeId, new Date(day).getUTCDay());
  const rangesWithPolicy = ranges.map(range => ({ ...range, earliest: now }));
  if (normalHours && (managed || day !== currentDay || employee.allowSameDay)) {
    rangesWithPolicy.push({ ...normalHours, earliest: managed ? now : now + employee.minNoticeHours * 3600000 });
  }
  if (!rangesWithPolicy.length) return [];

  const previous = excludedBooking && owned('bookings', business, excludedBooking);
  const duration = previous ? previous.end - previous.start : service.minutes;
  const bookings = all("SELECT start,end FROM bookings WHERE business=? AND employee=? AND day=? AND status='confirmed' AND id<>?", business, employeeId, day, excludedBooking);
  const result = new Set();
  for (const range of rangesWithPolicy) {
    for (let start = Math.ceil(range.start / 15) * 15; start + duration <= range.end; start += 15) {
      if (result.has(start) || (previous && day === previous.day && start === previous.start)) continue;
      if (bookings.some(item => item.start < start + duration && item.end > start)) continue;
      const instant = bookingStartAt(day, start);
      if (instant !== null && instant > now && instant >= range.earliest) result.add(start);
    }
  }
  return [...result].sort((a, b) => a - b);
}
const bookingQuery = `SELECT b.*, e.name AS employeeName, s.name AS serviceName,
    CASE WHEN g.user IS NULL THEN u.email ELSE g.email END AS clientEmail,
    p.firstName || ' ' || p.lastName AS clientName
  FROM bookings b JOIN employees e ON e.id=b.employee JOIN services s ON s.id=b.service JOIN users u ON u.id=b.client
  LEFT JOIN guest_clients g ON g.user=u.id LEFT JOIN client_profiles p ON p.user=u.id`;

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
  const visit = `${dateLabel(b.day)} kell ${clockTime(b.start)}–${clockTime(b.end)}`;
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
  if (!job) return;
  try {
    const result = await fetch('https://api.resend.com/emails', {
      method:'POST', signal:AbortSignal.timeout(10000),
      headers:{ Authorization:`Bearer ${mailKey}`, 'Content-Type':'application/json', 'Idempotency-Key':id },
      body:JSON.stringify({ from:mailFrom, to:[job.recipient], subject:job.subject, text:job.body })
    });
    if (!result.ok) throw new Error(`HTTP ${result.status}`);
    finishEmail(id);
  } catch (error) {
    console.error('Broneeringu e-kirja saatmine ebaõnnestus:', error.message);
  }
}
function bookingChanges(business, user, body, guestToken) {
  const booking = owned('bookings', business, body.id);
  const canEdit = user.role === 'owner' || (user.role === 'staff' && user.employee === booking.employee) || user.id === booking.client;
  requireValue(canEdit, 'Juurdepääs puudub.', 403);
  requireValue(booking.status === 'confirmed', 'Broneering on juba tühistatud.', 409);
  if (body.action === 'paid') {
    requireValue(user.role !== 'client', 'Juurdepääs puudub.', 403);
    run('UPDATE bookings SET paid=? WHERE id=?', body.paid === true ? 1 : 0, booking.id);
    return;
  }
  requireValue(!booking.paid, 'Enne tasutud broneeringu muutmist vaata makse staatus üle.', 409);
  if (user.role === 'client') requireValue(canChangeAsClient(booking), 'Broneeringut saab muuta või tühistada vähemalt 24 tundi enne selle algust.', 409);
  if (body.action === 'cancel') {
    run("UPDATE bookings SET status='cancelled' WHERE id=?", booking.id);
    run('DELETE FROM booking_emails WHERE booking=?', booking.id);
    return;
  }
  requireValue(body.action === 'move', 'Tundmatu toiming.');
  const available = slots(business, booking.service, booking.employee, body.day, booking.id, user.role !== 'client');
  requireValue(available.includes(body.start), 'See aeg pole vaba.', 409);
  const duration = booking.end - booking.start;
  run('UPDATE bookings SET day=?,start=?,end=? WHERE id=?', body.day, body.start, body.start + duration, booking.id);
  run('DELETE FROM booking_emails WHERE booking=?', booking.id);
  scheduleBookingEmails(booking.id, { updated: true, guestToken });
}

async function bodyOf(req) {
  const parts = [];
  let length = 0;
  for await (const part of req) {
    length += part.length;
    requireValue(length <= 24576, 'Päring on liiga suur.', 413);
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
  const key = req.socket.remoteAddress;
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
    WHERE s.token=? AND s.expires>?`, tokenHash(token), Date.now());
  const post = req.method === 'POST';
  requireValue(post || req.method === 'GET', 'Meetod ei ole toetatud.', 405);
  if (post) requireValue(req.headers['content-type']?.split(';')[0] === 'application/json', 'Vajalik on JSON-päring.', 415);
  const body = post ? await bodyOf(req) : {};
  if (post && route === '/api/logout') {
    if (token) run('DELETE FROM sessions WHERE token=?', tokenHash(token));
    res.setHeader('Set-Cookie', cookie('', 0));
    return {};
  }
  if (post && ['/api/company', '/api/register', '/api/login'].includes(route)) {
    limitRequests(req, authAttempts, 30);
    const email = emailAddress(body.email);
    requireValue(!config.production || route !== '/api/company' || email !== demoOwnerEmail, 'Kasuta omaniku tegelikku e-posti aadressi.');
    const password = label(body.password, 128);
    requireValue(password.length >= 10, 'Parool peab olema vähemalt 10 märki.');
    const slug = label(body.slug, 64);
    requireValue(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug), 'Kasuta ettevõtte aadressis väiketähti, numbreid ja sidekriipse.');
    const user = transaction(() => {
      let business = one('SELECT * FROM businesses WHERE slug=?', slug);
      if (route === '/api/company') {
        requireValue(!business, 'See ettevõtte aadress on juba kasutusel.', 409);
        const id = run('INSERT INTO businesses(slug,name) VALUES (?,?)', slug, label(body.name)).lastInsertRowid;
        business = { id };
      }
      requireValue(business, 'Ettevõtet ei leitud.', 404);
      const existing = one('SELECT * FROM users WHERE business=? AND email=?', business.id, email);
      if (route === '/api/login') {
        requireValue(existing && passwordMatches(password, existing.password), 'E-post või parool on vale.', 401);
        return existing.id;
      }
      requireValue(!existing, 'See e-post on ettevõttes juba kasutusel.', 409);
      const id = run('INSERT INTO users(business,email,password,role) VALUES (?,?,?,?)',
        business.id, email, passwordHash(password), route === '/api/company' ? 'owner' : 'client').lastInsertRowid;
      if (route === '/api/register') saveClientProfile(id, body);
      return id;
    });
    const newToken = randomBytes(32).toString('hex');
    run('DELETE FROM sessions WHERE expires<=? OR token=?', Date.now(), token ? tokenHash(token) : '');
    run('INSERT INTO sessions VALUES (?,?,?)', tokenHash(newToken), user, Date.now() + 86400000);
    res.setHeader('Set-Cookie', cookie(newToken, 86400));
    return { slug };
  }

  const slug = url.searchParams.get('company') || 'stuudio-b';
  const business = one('SELECT * FROM businesses WHERE slug=?', slug);
  const user = session && session.business === business?.id ? session : null;
  if (!post && route === '/api/catalog') {
    if (!business) return { business: null, today: today() };
    return {
      business, today: today(), demo: config.demo && slug === 'stuudio-b',
      user: user && { role: user.role, email: user.email, employee: user.employee },
      services: all('SELECT * FROM services WHERE business=? AND active=1 ORDER BY id', business.id),
      employees: all(`SELECT id,name,minNoticeHours,allowSameDay,maxAdvanceDays FROM employees WHERE business=? AND active=1 ORDER BY id`, business.id),
      assignments: all('SELECT a.* FROM assignments a JOIN employees e ON e.id=a.employee WHERE e.business=?', business.id)
    };
  }
  requireValue(business, 'Ettevõtet ei leitud.', 404);
  const id = business.id;
  if (post && route === '/api/guest-book') {
    limitRequests(req, guestAttempts, 10);
    return transaction(() => {
      const service = owned('services', id, body.service);
      requireValue(slots(id, service.id, body.employee, body.day).includes(body.start), 'See aeg pole vaba.', 409);
      const client = createGuest(id, body.contact, true);
      const booking = run('INSERT INTO bookings(business,employee,service,client,day,start,end,cents) VALUES (?,?,?,?,?,?,?,?)',
        id, body.employee, service.id, client, body.day, body.start, body.start + service.minutes, service.cents).lastInsertRowid;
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
    const summary = ({ day, start, end, cents, status, paid, employeeName, serviceName }) => ({
      day, start, end, cents, status, paid, employeeName, serviceName, canChange: canChangeAsClient({ day, start, status, paid })
    });
    if (action === 'view') return summary(findBooking());
    if (action === 'slots') {
      const b = findBooking();
      requireValue(canChangeAsClient(b), 'Seda broneeringut ei saa enam muuta.', 409);
      return slots(id, b.service, b.employee, body.day, b.id);
    }
    requireValue(action === 'move' || action === 'cancel', 'Tundmatu toiming.');
    return transaction(() => {
      const b = findBooking();
      bookingChanges(id, { id: b.client, role: 'client' }, { ...body, id: b.id }, token);
      return summary(findBooking());
    });
  }
  if (!post && route === '/api/slots') {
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
    return slots(id, service, employee, url.searchParams.get('day'), bookingId || 0, managed);
  }
  requireValue(user, 'Logi jätkamiseks sisse.', 401);
  if (route === '/api/calendar-settings') {
    requireValue(user.role !== 'client', 'Juurdepääs puudub.', 403);
    if (!post) {
      const staffFilter = user.role === 'staff' ? ' AND id=?' : '';
      const args = staffFilter ? [id, user.employee] : [id];
      const currentDay = today();
      return { today: currentDay, employees: all(`SELECT * FROM employees WHERE business=?${staffFilter} ORDER BY name`, ...args)
        .map(employee => ({ ...employee, openings: all('SELECT id,start,end FROM same_day_openings WHERE employee=? AND day=? ORDER BY start', employee.id, currentDay) })) };
    }
    requireValue(canManageEmployee(user, body.employee), 'Juurdepääs puudub.', 403);
    return transaction(() => {
      const employee = owned('employees', id, body.employee);
      if (body.action === 'notification') {
        run('UPDATE employees SET notificationEmail=? WHERE id=?', optionalEmail(body.email), employee.id);
        return {};
      }
      if (body.action === 'policy') {
        const notice = integer(body.minNoticeHours, 0, 720);
        requireValue(typeof body.allowSameDay === 'boolean', 'Vali tänase broneerimise seade.');
        const advance = body.maxAdvanceDays === null ? null : integer(body.maxAdvanceDays, 0, 730);
        run('UPDATE employees SET minNoticeHours=?,allowSameDay=?,maxAdvanceDays=? WHERE id=?', notice, Number(body.allowSameDay), advance, employee.id);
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
    const staffFilter = user.role === 'staff'
      ? "AND EXISTS (SELECT 1 FROM bookings b WHERE b.business=u.business AND b.client=u.id AND b.employee=? AND b.status='confirmed')"
      : '';
    const args = user.role === 'staff' ? [id, user.employee] : [id];
    return all(`SELECT p.firstName || ' ' || p.lastName AS name, substr(p.birthDate, 6) AS monthDay
      FROM regular_clients r JOIN users u ON u.id=r.user JOIN client_profiles p ON p.user=u.id
      WHERE u.business=? AND u.role='client' AND p.birthDate<>'' ${staffFilter} ORDER BY p.firstName, p.lastName`, ...args);
  }
  if (!post && route === '/api/booking-clients') {
    requireValue(user.role !== 'client', 'Juurdepääs puudub.', 403);
    return all(`SELECT u.id, COALESCE(p.firstName || ' ' || p.lastName, u.email) AS name, p.phone
      FROM users u LEFT JOIN client_profiles p ON p.user=u.id
      WHERE u.business=? AND u.role='client' ORDER BY name`, id);
  }
  if (!post && route === '/api/bookings') {
    const condition = { owner: '', staff: ' AND b.employee=?', client: ' AND b.client=?' }[user.role];
    const args = { owner: [], staff: [user.employee], client: [user.id] }[user.role];
    const bookings = all(bookingQuery + ' WHERE b.business=?' + condition + ' ORDER BY b.day DESC,b.start', id, ...args);
    if (user.role === 'client') for (const booking of bookings) booking.canChange = canChangeAsClient(booking);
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
        } else {
          const account = body.clientId
            ? owned('users', id, body.clientId)
            : one("SELECT id,role FROM users WHERE business=? AND email=? AND role='client'", id, emailAddress(body.clientEmail));
          requireValue(account?.role === 'client', 'Kliendikaarti ei leitud.', 404);
          client = account.id;
        }
      }
      const service = owned('services', id, body.service);
      const repeats = integer(body.repeats ?? 1, 1, 12);
      const firstDay = new Date(date(body.day));
      for (let index = 0; index < repeats; index++) {
        const day = new Date(firstDay.getTime() + index * 604800000).toISOString().slice(0, 10);
        requireValue(slots(id, service.id, body.employee, day, 0, managed).includes(body.start), `Aeg pole vaba (${dateLabel(day)}).`, 409);
        const booking = run('INSERT INTO bookings(business,employee,service,client,day,start,end,cents) VALUES (?,?,?,?,?,?,?,?)',
          id, body.employee, service.id, client, day, body.start, body.start + service.minutes, service.cents).lastInsertRowid;
        scheduleBookingEmails(booking);
      }
      return { count: repeats };
    });
  }
  if (post && route === '/api/booking-action') return transaction(() => { bookingChanges(id, user, body); return {}; });
  requireValue(user.role === 'owner', 'Juurdepääs puudub.', 403);
  if (!post && route === '/api/manage') return {
    services: all('SELECT * FROM services WHERE business=? ORDER BY id', id),
    employees: all('SELECT * FROM employees WHERE business=? ORDER BY id', id),
    hours: all('SELECT h.* FROM hours h JOIN employees e ON e.id=h.employee WHERE e.business=? ORDER BY h.employee,(h.weekday+6)%7', id),
    products: all('SELECT * FROM products WHERE business=? ORDER BY name', id),
    movements: all('SELECT m.*,p.name FROM movements m JOIN products p ON p.id=m.product WHERE p.business=? ORDER BY m.id DESC', id),
    expenses: all('SELECT * FROM expenses WHERE business=? ORDER BY day DESC', id),
    clients: all(`SELECT u.id,CASE WHEN g.user IS NULL THEN u.email ELSE g.email END AS email,
        g.user IS NOT NULL AS guest,p.firstName,p.lastName,p.phone,p.birthDate,r.user IS NOT NULL AS regular,
        COUNT(b.id) AS visits, MAX(b.day) AS latest FROM users u
      LEFT JOIN client_profiles p ON p.user=u.id
      LEFT JOIN guest_clients g ON g.user=u.id
      LEFT JOIN regular_clients r ON r.user=u.id
      LEFT JOIN bookings b ON b.client=u.id AND b.status='confirmed'
      WHERE u.business=? AND u.role='client' GROUP BY u.id ORDER BY u.email`, id)
  };
  requireValue(post, 'Lehte ei leitud.', 404);
  return transaction(() => {
    switch (route) {
      case '/api/business-address': {
        const address = body.address === '' ? '' : label(body.address, 250);
        run('UPDATE businesses SET address=? WHERE id=?', address, id);
        break;
      }
      case '/api/edit-client': {
        const client = owned('users', id, body.id);
        requireValue(client.role === 'client', 'Vali kliendikonto.');
        const guest = one('SELECT email FROM guest_clients WHERE user=?', client.id);
        const email = guest ? optionalEmail(body.email) : emailAddress(body.email);
        if (!guest) requireValue(!one('SELECT id FROM users WHERE business=? AND email=? AND id<>?', id, email, client.id),
          'See e-post on ettevõttes juba kasutusel.', 409);
        saveClientProfile(client.id, body, Boolean(guest));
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
        requireValue(client.role === 'client', 'Vali kliendikonto.');
        requireValue(typeof body.regular === 'boolean', 'Vali püsikliendi staatus.');
        if (body.regular) run('INSERT OR IGNORE INTO regular_clients VALUES (?)', client.id);
        else run('DELETE FROM regular_clients WHERE user=?', client.id);
        break;
      }
      case '/api/service': {
        const values = [label(body.name), integer(body.minutes, 5, 720), integer(body.cents, 0, 10000000), body.active === false ? 0 : 1];
        if (body.id) {
          owned('services', id, body.id);
          run('UPDATE services SET name=?,minutes=?,cents=?,active=? WHERE id=?', ...values, body.id);
        } else run('INSERT INTO services(name,minutes,cents,active,business) VALUES (?,?,?,?,?)', ...values, id);
        break;
      }
      case '/api/employee': {
        if (body.id) {
          owned('employees', id, body.id);
          run('UPDATE employees SET name=?,active=? WHERE id=?', label(body.name), body.active === false ? 0 : 1, body.id);
        } else run('INSERT INTO employees(business,name) VALUES (?,?)', id, label(body.name));
        break;
      }
      case '/api/staff-account': {
        const employee = owned('employees', id, body.employee);
        const email = emailAddress(body.email);
        const password = label(body.password, 128);
        requireValue(password.length >= 10, 'Parool peab olema vähemalt 10 märki.');
        requireValue(!one('SELECT id FROM users WHERE business=? AND email=?', id, email), 'E-post on juba kasutusel.', 409);
        run("INSERT INTO users(business,email,password,role,employee) VALUES (?,?,?,'staff',?)", id, email, passwordHash(password), employee.id);
        break;
      }
      case '/api/assignment': {
        const employee = owned('employees', id, body.employee);
        const service = owned('services', id, body.service);
        if (body.remove) run('DELETE FROM assignments WHERE employee=? AND service=?', employee.id, service.id);
        else run('INSERT OR IGNORE INTO assignments VALUES (?,?)', employee.id, service.id);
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
      case '/api/product':
        run('INSERT INTO products(business,name,supplier,minimum,cost,price) VALUES (?,?,?,?,?,?)',
          id, label(body.name), label(body.supplier), integer(body.minimum, 0, 1000000), integer(body.cost, 0, 10000000), integer(body.price, 0, 10000000));
        break;
      case '/api/movement': {
        const product = owned('products', id, body.product);
        requireValue(['purchase','sale','consumption','count'].includes(body.type), 'Vali laoliikumise tüüp.');
        const quantity = integer(body.quantity, body.type === 'count' ? 0 : 1, 1000000);
        const delta = { purchase: quantity, sale: -quantity, consumption: -quantity, count: quantity - product.stock }[body.type];
        requireValue(product.stock + delta >= 0, 'Laos pole piisavalt ühikuid.', 409);
        const cents = { purchase: product.cost * quantity, sale: product.price * quantity, consumption: 0, count: 0 }[body.type];
        run('UPDATE products SET stock=stock+? WHERE id=?', delta, product.id);
        run('INSERT INTO movements(product,type,quantity,cents,day) VALUES (?,?,?,?,?)', product.id, body.type, delta, cents, today());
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

const assets = new Map([
  ['/', ['index.html', 'text/html']], ['/app.js', ['app.js', 'text/javascript']], ['/style.css', ['style.css', 'text/css']],
  ['/date-format.js', ['date-format.js', 'text/javascript']], ['/date-picker.js', ['date-picker.js', 'text/javascript']]
]);
http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; form-action 'self'");
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(await api(req, res, url)));
      if (req.method === 'POST' && emailWakeRoutes.has(url.pathname)) void deliverEmails();
    } else {
      const asset = assets.get(url.pathname);
      requireValue(asset && req.method === 'GET', 'Lehte ei leitud.', 404);
      res.setHeader('Content-Type', asset[1] + '; charset=utf-8');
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
const emailWakeRoutes = new Set(['/api/guest-book', '/api/guest-booking', '/api/bookings', '/api/booking-action', '/api/edit-client']);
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
    }
  } catch (error) { console.error('E-kirjade järjekorra viga:', error.message); }
  finally { sending = false; }
}
if (mailEnabled) {
  void deliverEmails();
  setInterval(deliverEmails, 15000).unref();
}
