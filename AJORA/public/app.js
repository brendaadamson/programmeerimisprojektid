const view = document.querySelector('#view');
const nav = document.querySelector('#nav');
const status = document.querySelector('#status');
const slug = new URLSearchParams(location.search).get('company') || 'stuudio-b';
let catalog;
let currentPage;
let renderVersion = 0;
const calendarSelection = { mode: 'day', day: '' };
const weekdays = ['Pühapäev','Esmaspäev','Teisipäev','Kolmapäev','Neljapäev','Reede','Laupäev'];
const calendarWeekdays = [...weekdays.slice(1), weekdays[0]];
const calendarDayInitials = 'ETKNRLP';
const movementNames = { purchase: 'Ost', sale: 'Müük', consumption: 'Teenuse kulu', count: 'Inventuur' };
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);
const money = cents => new Intl.NumberFormat('et-EE', { style: 'currency', currency: 'EUR' }).format(cents / 100);
const time = minute => [Math.floor(minute / 60), minute % 60].map(value => String(value).padStart(2, '0')).join(':');
const minutes = value => { const [hour, minute] = value.split(':').map(Number); return hour * 60 + minute; };
const dateLabel = day => new Date(day + 'T12:00:00').toLocaleDateString('et-EE');
const options = (items, selected) => items.map(([id, name]) => `<option value="${escape(id)}"${String(id) === String(selected) ? ' selected' : ''}>${escape(name)}</option>`).join('');
const field = (name, title, type = 'text', attrs = '') => `<label>${title}<input name="${name}" type="${type}" required ${attrs}></label>`;
const select = (name, title, items, selected) => `<label>${title}<select name="${name}" required>${options(items, selected)}</select></label>`;
const checkbox = (name, title, checked = false) => `<label class="check"><input name="${name}" type="checkbox" ${checked ? 'checked' : ''}>${title}</label>`;
const button = (text, css = '') => `<button class="${css}">${text}</button>`;
const names = items => items.map(item => [item.id, item.name]);
const table = (headers, rows, empty) => rows.length ? `<div class="scroll"><table><thead><tr>${headers.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<p class="muted">${empty}</p>`;
const intro = (eyebrow, title, copy = '') => `<section class="intro"><p class="eyebrow">${eyebrow}</p><h1>${title}</h1>${copy ? `<p>${copy}</p>` : ''}</section>`;
const card = (title, contents) => `<section class="card"><h2>${title}</h2>${contents}</section>`;
const form = (id, fields, action) => `<form id="${id}" class="stack">${fields}${button(action)}</form>`;

async function api(path, body, query = {}) {
  const params = new URLSearchParams({ company: slug, ...query });
  const result = await fetch('/api/' + path + '?' + params, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  } : undefined);
  const data = await result.json();
  if (!result.ok) throw new Error(data.error);
  return data;
}
function message(text, error = false) {
  status.textContent = text;
  status.className = text ? (error ? 'notice error' : 'notice') : '';
}
function wire(id, handler) {
  const element = document.getElementById(id);
  element.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = element.querySelector('button');
    submit.disabled = true;
    message('');
    try { await handler(Object.fromEntries(new FormData(element)), element); }
    catch (error) { message(error.message, true); }
    finally { submit.disabled = false; }
  });
}
async function refresh(path, body, text) {
  await api(path, body);
  catalog = await api('catalog');
  await show(currentPage, text);
}
function clientProfileFields(profile = {}, canChangeEmail = false) {
  const value = name => `value="${escape(profile[name])}"`;
  const emailAttrs = `autocomplete="email" maxlength="254" ${value('email')}`;
  const birthAttrs = `autocomplete="bday" min="0001-01-01" max="${catalog.today}" ${value('birthDate')}`;
  return field('firstName', 'Eesnimi', 'text', `autocomplete="given-name" maxlength="100" ${value('firstName')}`) +
    field('lastName', 'Perekonnanimi', 'text', `autocomplete="family-name" maxlength="100" ${value('lastName')}`) +
    (profile.guest ? `<label>E-post teavitusteks<input name="email" type="email" ${emailAttrs}></label>`
      : field('email', 'E-post', 'email', `${emailAttrs} ${profile.email && !canChangeEmail ? 'readonly' : ''}`)) +
    field('phone', 'Telefoninumber', 'tel', `autocomplete="tel" maxlength="32" ${value('phone')}`) +
    (profile.guest ? `<label>Sünnikuupäev<input name="birthDate" type="date" ${birthAttrs}></label>`
      : field('birthDate', 'Sünnikuupäev', 'date', birthAttrs));
}

async function clientProfilePage(version) {
  const profile = await api('client-profile');
  if (version !== renderVersion) return;
  view.innerHTML = intro('Konto', 'Minu andmed') +
    card('Kliendiandmed', form('client-profile', clientProfileFields(profile), 'Salvesta andmed'));
  wire('client-profile', async ({ firstName, lastName, phone, birthDate }) => {
    await api('client-profile', { firstName, lastName, phone, birthDate });
    message('Andmed salvestatud.');
  });
}

function authPage() {
  const entry = catalog.business ? card('Logi sisse', form('login',
    field('email','E-post','email','autocomplete="email"') + field('password','Parool','password','autocomplete="current-password"'), 'Logi sisse') +
    (catalog.demo ? '<p class="muted">Omaniku näidiskonto<br>demo@ajora.test · Ajora-demo-2026</p>' : '')) +
    card('Loo kliendikonto', form('register', clientProfileFields() + field('password','Parool','password','minlength="10" autocomplete="new-password"'), 'Loo kliendikonto')) : '';
  view.innerHTML = intro('Konto', catalog.business ? escape(catalog.business.name) : 'Alusta AJORAga') +
    `<div class="grid">${entry}${card('Lisa ettevõte', form('company',
    field('name','Ettevõtte nimi') + field('slug','Ettevõtte aadress','text','placeholder="nt stuudio-b" pattern="[a-z0-9]+(-[a-z0-9]+)*"') +
    field('email','Omaniku e-post','email') + field('password','Parool','password','minlength="10" autocomplete="new-password"'), 'Loo ettevõte'))}</div>`;
  for (const action of catalog.business ? ['login','register','company'] : ['company']) wire(action, async values => {
    const result = await api(action, { slug, ...values });
    const destination = '/?company=' + encodeURIComponent(result.slug) + (action === 'register' ? '#book' : '#bookings');
    if (result.slug === slug) {
      history.replaceState(null, '', destination);
      catalog = await api('catalog');
      await show();
    } else location.href = destination;
  });
}
function bookingPage() {
  const { business, services, employees, assignments, user, today } = catalog;
  view.innerHTML = intro('Veebibroneering', escape(business.name), 'Vali teenus, spetsialist ja sulle sobiv aeg.') +
    `<div class="booking-layout">${card('Broneeri aeg', services.length ? form('book',
      select('service','Teenus', services.map(s => [s.id, `${s.name} · ${s.minutes} min · ${money(s.cents)}`])) +
      select('employee','Spetsialist', []) + field('day','Kuupäev','date', `min="${today}" value="${today}"`) +
      select('start','Vabad kellaajad', []) + select('repeats','Kordused iga nädal', [[1,'Üks broneering'], ...Array.from({ length: 11 }, (_, i) => [i+2, i+2 + ' nädalat'])]),
      user?.role === 'client' ? 'Kinnita broneering' : 'Ava kliendikonto') : '<p>Ettevõte lisab peagi teenused.</p>')}
      ${card('Teenused', services.map(s => `<div class="service"><div><strong>${escape(s.name)}</strong><small>${s.minutes} min</small></div><b>${money(s.cents)}</b></div>`).join('') || '<p>Teenuseid veel pole.</p>')}</div>`;
  if (!services.length) return;
  const book = document.querySelector('#book');
  const controls = book.elements;
  let request = 0;
  async function updateSlots() {
    const sequence = ++request;
    controls.start.innerHTML = '<option value="">Aegu otsitakse…</option>';
    try {
      const values = controls.employee.value && controls.day.value ? await api('slots', null, {
        service: controls.service.value, employee: controls.employee.value, day: controls.day.value
      }) : [];
      if (sequence !== request) return;
      controls.start.innerHTML = values.length ? options(values.map(start => [start, time(start)])) : '<option value="">Vabu aegu pole</option>';
    } catch (error) {
      if (sequence === request && book.isConnected) message(error.message, true);
    }
  }
  function updateEmployees() {
    controls.employee.innerHTML = options(names(employees.filter(e => assignments.some(a => a.employee === e.id && a.service === Number(controls.service.value)))));
    updateSlots();
  }
  controls.service.addEventListener('change', updateEmployees);
  controls.employee.addEventListener('change', updateSlots);
  controls.day.addEventListener('change', updateSlots);
  updateEmployees();
  if (user?.role !== 'client') book.noValidate = true;
  wire('book', async values => {
    if (user?.role !== 'client') {
      if (user) throw new Error('Kliendikonto loomiseks logi halduskontost välja.');
      location.hash = 'account';
      return;
    }
    const result = await api('bookings', { service: Number(values.service), employee: Number(values.employee),
      start: Number(values.start), day: values.day, repeats: Number(values.repeats) });
    history.replaceState(null, '', '#bookings');
    await show('bookings', result.count === 1 ? 'Broneering kinnitatud.' : `Kinnitatud broneeringuid: ${result.count}.`);
  });
}

const calendarDate = day => new Date(day + 'T00:00:00Z');
const calendarDay = date => date.toISOString().slice(0, 10);
function addCalendarDays(day, amount) {
  const date = calendarDate(day);
  date.setUTCDate(date.getUTCDate() + amount);
  return calendarDay(date);
}
const mondayOf = day => addCalendarDays(day, -((calendarDate(day).getUTCDay() + 6) % 7));
const calendarMonthLabel = new Intl.DateTimeFormat('et-EE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const birthdayLabel = new Intl.DateTimeFormat('et-EE', { day: 'numeric', month: 'long', timeZone: 'UTC' });

function birthdayList(names) {
  return names.length ? `<ul class="calendar-birthdays">${names.map(name =>
    `<li><strong>Sünnipäev</strong> ${escape(name)}</li>`).join('')}</ul>` : '';
}

function monthCalendar(day, items, today, birthdaysOn) {
  const monthStart = day.slice(0, 7) + '-01';
  const dates = [];
  for (let date = mondayOf(monthStart); ; date = addCalendarDays(date, 1)) {
    if (dates.length % 7 === 0 && date > monthStart && date.slice(0, 7) !== monthStart.slice(0, 7)) break;
    dates.push(date);
  }
  const counts = new Map();
  for (const booking of items) counts.set(booking.day, (counts.get(booking.day) ?? 0) + 1);
  const rows = [];
  for (let index = 0; index < dates.length; index += 7) {
    rows.push(`<tr>${dates.slice(index, index + 7).map(date => {
      if (date.slice(0, 7) !== monthStart.slice(0, 7)) return '<td></td>';
      const count = counts.get(date) ?? 0;
      const label = count === 1 ? '1 broneering' : `${count} broneeringut`;
      const birthdays = birthdaysOn(date);
      const birthdayLabel = birthdays.length ? `, sünnipäev: ${birthdays.join(', ')}` : '';
      return `<td><button type="button" class="secondary" data-calendar-day="${date}"
        aria-label="${dateLabel(date)}, ${label}${escape(birthdayLabel)}" ${date === today ? 'aria-current="date"' : ''}>
        <strong>${Number(date.slice(-2))}</strong>${count ? `<span aria-hidden="true">${count}</span>` : ''}
        ${birthdays.length ? `<span class="birthday-mark" title="${escape(birthdayLabel.slice(2))}" aria-hidden="true">🎂 ${birthdays.length}</span>` : ''}
      </button></td>`;
    }).join('')}</tr>`);
  }
  return `<table class="month-calendar">
    <caption class="muted">Vali päev broneeringute ja sünnipäevade avamiseks.</caption>
    <thead><tr>${calendarWeekdays.map((name, index) => `<th scope="col" aria-label="${name}">${calendarDayInitials[index]}</th>`).join('')}</tr></thead>
    <tbody>${rows.join('')}</tbody></table>`;
}

function bookingCards(bookings) {
  return `<ul class="booking-cards" role="list">${bookings.map(([date, service, client, status, actions]) => `
    <li class="booking-card">
      <p class="booking-card-time">${date}</p>
      <p>${service}</p>
      <dl>
        <dt>Klient</dt><dd>${client}</dd>
        <dt>Olek</dt><dd>${status}</dd>
      </dl>
      ${actions === '—' ? '' : actions}
    </li>`).join('')}</ul>`;
}

function weekTimeline(days) {
  const bookings = days.flatMap(day => day.bookings);
  const firstHour = Math.floor(Math.min(360, ...bookings.map(b => b.start)) / 60);
  const lastHour = Math.ceil(Math.max(1200, ...bookings.map(b => b.end)) / 60);
  const hours = Array.from({ length: lastHour - firstHour }, (_, index) => time((firstHour + index) * 60));
  const duration = hours.length * 60;
  return `<div class="week-timeline-scroll" role="region" aria-label="Nädala ajaruudustik" tabindex="0">
    <div class="week-timeline" data-hours="${hours.length}">
    <div class="week-timeline-times" aria-hidden="true"><div class="week-timeline-heading">Aeg</div>
      <div></div><div class="week-timeline-hour-labels">${hours.map(hour => `<div>${hour}</div>`).join('')}</div>
    </div>
    ${days.map(({ date, name, initial, bookings, birthdays }) => {
      const laneEnds = [];
      const blocks = bookings.map(booking => {
        const available = laneEnds.findIndex(end => end <= booking.start);
        const lane = available === -1 ? laneEnds.length : available;
        laneEnds[lane] = booking.end;
        return { booking, lane };
      });
      return `<section class="week-timeline-day">
        <h3 class="week-timeline-heading"><button type="button" class="secondary" data-calendar-day="${date}"
          aria-label="${name} ${dateLabel(date)}">${initial} ${dateLabel(date)}</button></h3>
        <div>${birthdayList(birthdays)}</div>
        <div class="week-timeline-hours">
          <button type="button" class="week-timeline-add" data-booking-day="${date}" data-first-minute="${firstHour * 60}" data-duration="${duration}"
            aria-label="Lisa broneering, ${name} ${dateLabel(date)}"></button>
          ${blocks.map(({ booking: b, lane }) => {
            const client = escape(b.clientName || b.clientEmail);
            const label = `${time(b.start)}–${time(b.end)}, ${escape(b.serviceName)}, ${client}`;
            return `<button type="button" class="week-timeline-booking" data-calendar-day="${date}"
              data-top="${(b.start - firstHour * 60) / duration * 100}" data-height="${(b.end - b.start) / duration * 100}"
              data-left="${lane / laneEnds.length * 100}" data-width="${100 / laneEnds.length}"
              aria-label="${label}" title="${label}">
              <span>${time(b.start)}–${time(b.end)}</span><strong>${escape(b.serviceName)}</strong><span>${client}</span>
            </button>`;
          }).join('')}
        </div>
      </section>`;
    }).join('')}
  </div></div>`;
}

function calendarBookingEditor(day, clickedStart) {
  const { employees, services, assignments, user, today } = catalog;
  const availableEmployees = employees.filter(employee =>
    (user.role === 'owner' || employee.id === user.employee) &&
    assignments.some(assignment => assignment.employee === employee.id));
  const editor = document.querySelector('#booking-editor');
  editor.innerHTML = card('Uus broneering', availableEmployees.length ? form('calendar-booking',
    select('clientId', 'Klient', [['', 'Vali klient'], ['new', 'Lisa uus klient']]) +
    `<fieldset class="stack" id="new-client-fields" hidden disabled><legend>Uue kliendi andmed</legend>
      ${clientProfileFields({ guest: true })}</fieldset>` +
    select('employee', 'Spetsialist', names(availableEmployees)) +
    select('service', 'Teenus', []) +
    field('day', 'Kuupäev', 'date', `min="${today}" value="${day}"`) +
    select('start', 'Kellaaeg', []) +
    '<p class="muted" id="calendar-slot-message" role="status"></p>', 'Salvesta broneering')
    : '<p>Broneerimiseks on vaja teenusega seotud aktiivset spetsialisti.</p>');
  editor.scrollIntoView({ block: 'nearest' });
  const booking = editor.querySelector('form');
  if (!booking) return;
  const controls = booking.elements;
  const guestFields = booking.querySelector('#new-client-fields');
  const feedback = editor.querySelector('#calendar-slot-message');
  controls.clientId.addEventListener('change', () => {
    guestFields.hidden = guestFields.disabled = controls.clientId.value !== 'new';
  });
  api('booking-clients').then(clients => {
    if (!booking.isConnected) return;
    const selected = controls.clientId.value;
    controls.clientId.innerHTML = options([['', 'Vali klient'], ['new', 'Lisa uus klient'],
      ...clients.map(client => [client.id, client.phone ? `${client.name} · ${client.phone}` : client.name])], selected);
  }).catch(error => {
    if (booking.isConnected) message(error.message, true);
  });
  let request = 0;
  async function loadTimes(preferred) {
    const sequence = ++request;
    controls.start.innerHTML = '<option value="">Aegu otsitakse…</option>';
    feedback.textContent = '';
    if (!controls.day.value || !controls.day.validity.valid || !controls.service.value) {
      controls.start.innerHTML = '<option value="">Vali kuupäev ja teenus</option>';
      return;
    }
    try {
      const times = await api('slots', null, { employee: controls.employee.value, service: controls.service.value, day: controls.day.value });
      if (sequence !== request) return;
      const label = times.length ? 'Vali kellaaeg' : 'Vabu aegu pole';
      controls.start.innerHTML = options([['', label], ...times.map(start => [start, time(start)])], preferred);
      if (preferred !== undefined && !times.includes(preferred)) feedback.textContent = `Kell ${time(preferred)} pole valitud teenuse jaoks vaba.`;
    } catch (error) {
      if (sequence !== request) return;
      controls.start.innerHTML = '<option value="">Aegu ei õnnestunud laadida</option>';
      feedback.textContent = error.message;
    }
  }
  function loadServices() {
    controls.service.innerHTML = options(names(services.filter(service =>
      assignments.some(a => a.employee === Number(controls.employee.value) && a.service === service.id))));
    loadTimes(clickedStart);
  }
  controls.employee.addEventListener('change', loadServices);
  controls.service.addEventListener('change', () => loadTimes(clickedStart));
  controls.day.addEventListener('change', () => loadTimes());
  wire('calendar-booking', async values => {
    try {
      const { firstName, lastName, email, phone, birthDate, clientId, employee, service, start, day } = values;
      const client = clientId === 'new' ? { newClient: { firstName, lastName, email, phone, birthDate } }
        : { clientId: Number(clientId) };
      await api('bookings', { day, start: Number(start), employee: Number(employee), service: Number(service), ...client });
      calendarSelection.day = values.day;
      await show('bookings', 'Broneering kinnitatud.');
    } catch (error) {
      if (error.message.startsWith('Aeg pole vaba')) {
        await loadTimes(Number(values.start));
        return;
      }
      feedback.textContent = error.message;
    }
  });
  loadServices();
  controls.clientId.focus({ preventScroll: true });
}

async function bookingList(version) {
  const management = catalog.user.role !== 'client';
  const [items, birthdays] = await Promise.all([api('bookings'), management ? api('birthdays') : []]);
  if (version !== renderVersion) return;
  const birthdaysByDate = new Map();
  for (const { monthDay, name } of birthdays) {
    if (!birthdaysByDate.has(monthDay)) birthdaysByDate.set(monthDay, []);
    birthdaysByDate.get(monthDay).push(name);
  }
  const birthdaysOn = day => birthdaysByDate.get(day.slice(5)) ?? [];
  const headers = ['Aeg','Teenus ja spetsialist', ...(management ? ['Klient'] : []), 'Olek','Toimingud'];
  const controls = management ? `<div class="calendar-controls">
    ${select('calendar-mode', 'Vaade', [['day','Päev'], ['week','Nädal'], ['month','Kuu']], calendarSelection.mode)}
    <label>Kuupäev<input type="date" id="day-filter" required value="${calendarSelection.day || catalog.today}"></label>
  </div>
  <div class="calendar-navigation">
    <button type="button" class="secondary" id="calendar-prev" aria-label="Eelmine periood">‹</button>
    <button type="button" class="secondary" id="calendar-today">Täna</button>
    <button type="button" class="secondary" id="calendar-next" aria-label="Järgmine periood">›</button>
  </div>
  <button type="button" id="calendar-add">Uus broneering</button>
  <h2 id="calendar-period" tabindex="-1" aria-live="polite"></h2>`
    : '<label>Filtreeri kuupäeva järgi<input type="date" id="day-filter"></label>';
  view.innerHTML = intro('Kalender', management ? 'Broneeringud' : 'Minu broneeringud') +
    `<section class="card">${controls}<div id="booking-rows"></div></section><div id="booking-editor"></div>`;
  const list = document.querySelector('#booking-rows');
  const dateInput = document.querySelector('#day-filter');
  function bookingCells(b) {
    return [
        `<strong>${dateLabel(b.day)}</strong><br>${time(b.start)}–${time(b.end)}`,
        `<strong>${escape(b.serviceName)}</strong><br>${escape(b.employeeName)} · ${money(b.cents)}`,
        ...(management ? [escape(b.clientName || b.clientEmail)] : []),
        b.status === 'cancelled' ? 'Tühistatud' : b.paid ? 'Tasutud' : 'Kinnitatud',
        b.status === 'cancelled' ? '—' : `<div class="actions">
          ${!b.paid ? `<button class="secondary" data-action="move" data-id="${b.id}">Muuda aega</button><button class="secondary" data-action="cancel" data-id="${b.id}">Tühista</button>` : ''}
          ${management ? `<button class="secondary" data-action="paid" data-id="${b.id}">${b.paid ? 'Märgi tasumata' : 'Märgi tasutuks'}</button>` : ''}</div>`
    ];
  }
  function bookingsOn(day) {
    return items.filter(b => b.day === day).sort((a, b) => a.start - b.start);
  }
  function rows(day) {
    const bookings = (management ? bookingsOn(day) : items.filter(b => !day || b.day === day)).map(b => bookingCells(b));
    const tableMarkup = table(headers, bookings, 'Selle valiku jaoks broneeringuid pole.');
    list.innerHTML = management && bookings.length
      ? `<div class="owner-booking-table">${tableMarkup}</div>${bookingCards(bookings)}`
      : tableMarkup;
  }
  if (management) {
    const modeInput = view.querySelector('[name="calendar-mode"]');
    const period = document.querySelector('#calendar-period');
    function renderCalendar(day) {
      calendarSelection.day = day;
      dateInput.value = day;
      document.querySelector('#booking-editor').replaceChildren();
      if (calendarSelection.mode === 'month') {
        period.textContent = calendarMonthLabel.format(calendarDate(day));
        list.innerHTML = monthCalendar(day, items, catalog.today, birthdaysOn);
        return;
      }
      if (calendarSelection.mode === 'week') {
        const monday = mondayOf(day);
        period.textContent = `${dateLabel(monday)} – ${dateLabel(addCalendarDays(monday, 6))}`;
        const days = calendarWeekdays.map((name, index) => {
          const date = addCalendarDays(monday, index);
          return { date, name, initial: calendarDayInitials[index], birthdays: birthdaysOn(date),
            bookings: bookingsOn(date).filter(b => b.status !== 'cancelled') };
        });
        list.innerHTML = weekTimeline(days);
        const timeline = list.querySelector('.week-timeline');
        timeline.style.setProperty('--hours', timeline.dataset.hours);
        for (const block of timeline.querySelectorAll('.week-timeline-booking')) {
          for (const property of ['top', 'height', 'left', 'width']) {
            block.style.setProperty(`--${property}`, `${block.dataset[property]}%`);
          }
        }
        return;
      }
      period.textContent = dateLabel(day);
      rows(day);
      list.insertAdjacentHTML('afterbegin', birthdayList(birthdaysOn(day)));
    }
    function shiftPeriod(amount) {
      const { day, mode } = calendarSelection;
      if (mode === 'month') {
        const month = calendarDate(day.slice(0, 7) + '-01');
        month.setUTCMonth(month.getUTCMonth() + amount);
        renderCalendar(calendarDay(month));
      } else {
        renderCalendar(addCalendarDays(day, mode === 'week' ? amount * 7 : amount));
      }
    }
    modeInput.addEventListener('change', () => {
      calendarSelection.mode = modeInput.value;
      renderCalendar(calendarSelection.day);
    });
    dateInput.addEventListener('change', () => renderCalendar(dateInput.value || calendarSelection.day));
    document.querySelector('#calendar-prev').addEventListener('click', () => shiftPeriod(-1));
    document.querySelector('#calendar-next').addEventListener('click', () => shiftPeriod(1));
    document.querySelector('#calendar-today').addEventListener('click', () => renderCalendar(catalog.today));
    document.querySelector('#calendar-add').addEventListener('click', () => calendarBookingEditor(calendarSelection.day));
    list.addEventListener('click', event => {
      const slot = event.target.closest('button[data-booking-day]');
      if (slot) {
        const bounds = slot.getBoundingClientRect();
        const offset = (event.clientY - bounds.top) / bounds.height * Number(slot.dataset.duration);
        const start = event.detail ? Number(slot.dataset.firstMinute) + 15 * Math.floor(offset / 15) : undefined;
        calendarBookingEditor(slot.dataset.bookingDay, start);
        return;
      }
      const dayButton = event.target.closest('button[data-calendar-day]');
      if (!dayButton) return;
      modeInput.value = calendarSelection.mode = 'day';
      renderCalendar(dayButton.dataset.calendarDay);
      period.focus();
    });
    renderCalendar(calendarSelection.day || catalog.today);
  } else {
    rows('');
    dateInput.addEventListener('change', () => rows(dateInput.value));
  }
  list.addEventListener('click', async event => {
    const trigger = event.target.closest('button[data-action]');
    if (!trigger) return;
    const booking = items.find(b => b.id === Number(trigger.dataset.id));
    const action = trigger.dataset.action;
    if (action === 'cancel' && !confirm('Kas tühistad selle broneeringu?')) return;
    if (action === 'move') {
      const editor = document.querySelector('#booking-editor');
      editor.innerHTML = card('Muuda broneeringu aega', form('move',
        field('day','Uus kuupäev','date', `min="${catalog.today}" value="${booking.day < catalog.today ? catalog.today : booking.day}"`) +
        select('start','Uus kellaaeg', []), 'Salvesta uus aeg'));
      const elements = document.querySelector('#move').elements;
      let request = 0;
      async function load() {
        const version = ++request;
        elements.start.innerHTML = '<option value="">Aegu otsitakse…</option>';
        try {
          const values = await api('slots', null, { service: booking.service, employee: booking.employee, day: elements.day.value, booking: booking.id });
          if (version === request) elements.start.innerHTML = values.length ? options(values.map(s => [s,time(s)])) : '<option value="">Vabu aegu pole</option>';
        } catch (error) { if (version === request) message(error.message, true); }
      }
      elements.day.addEventListener('change', load);
      wire('move', values => refresh('booking-action', { id: booking.id, action, day: values.day, start: Number(values.start) }, 'Broneering muudetud.'));
      editor.scrollIntoView();
      await load();
      return;
    }
    trigger.disabled = true;
    try { await refresh('booking-action', { id: booking.id, action, paid: !booking.paid }, action === 'cancel' ? 'Broneering tühistatud.' : 'Makseolek salvestatud.'); }
    catch (error) { message(error.message, true); }
    finally { trigger.disabled = false; }
  });
}

const numberField = (name, title, min = 0, step = 1, value = '') =>
  field(name, title, 'number', `min="${min}" step="${step}"${value === '' ? '' : ` value="${escape(value)}"`}`);
const amount = value => Math.round(Number(value) * 100);
async function manage(page, version) {
  const data = await api('manage');
  if (version !== renderVersion) return;
  const { services, employees, hours, products, movements, expenses, clients } = data;
  const forms = [];
  const bind = (id, route, convert) => forms.push([id, route, convert]);
  const employeeSelect = () => select('employee','Spetsialist', names(employees));
  const serviceSelect = () => select('service','Teenus', names(services));
  let content = '';
  if (page === 'manage') {
    const serviceForm = (s = {}) => form('service' + (s.id || 'new'),
      field('name','Nimi','text',`maxlength="100" value="${escape(s.name)}"`) +
      numberField('minutes','Kestus minutites',5,1,s.minutes) +
      numberField('price','Hind eurodes',0,0.01,s.cents === undefined ? '' : s.cents/100) +
      checkbox('active','Teenust saab broneerida',s.active !== 0), s.id ? 'Salvesta' : 'Lisa teenus');
    for (const s of [{}, ...services]) bind('service' + (s.id || 'new'),'service', v =>
      ({ id:s.id,name:v.name,minutes:Number(v.minutes),cents:amount(v.price),active:Boolean(v.active) }));
    const employeeForm = (e = {}) => form('staff' + (e.id || 'new'),
      field('name','Nimi','text',`maxlength="100" value="${escape(e.name)}"`) +
      (e.id ? checkbox('active','Spetsialisti saab broneerida',Boolean(e.active)) : ''), e.id ? 'Salvesta' : 'Lisa spetsialist');
    for (const e of [{}, ...employees]) bind('staff' + (e.id || 'new'),'employee', v =>
      ({ id:e.id,name:v.name,active:Boolean(v.active) }));
    content = `<div class="grid">${card('Teenused', serviceForm() + services.map(s =>
      `<details><summary>${escape(s.name)} · ${money(s.cents)}</summary>${serviceForm(s)}</details>`).join(''))}
      ${card('Spetsialistid', employeeForm() + employees.map(e =>
      `<details><summary>${escape(e.name)}</summary>${employeeForm(e)}</details>`).join(''))}
      ${employees.length && services.length ? card('Spetsialisti teenused', form('assignment', employeeSelect() +
      serviceSelect() + checkbox('remove','Eemalda seos'), 'Salvesta seos') +
      catalog.assignments.map(a => `<p class="muted">${escape(employees.find(e => e.id === a.employee)?.name)} · ${escape(services.find(s => s.id === a.service)?.name)}</p>`).join('')) : ''}
      ${employees.length ? card('Tööaeg', form('hours', employeeSelect() +
      select('weekday','Nädalapäev',weekdays.map((day,index)=>[index,day]),1) +
      field('start','Algus','time','value="09:00"') + field('end','Lõpp','time','value="17:00"') +
      checkbox('closed','Vaba päev'), 'Salvesta tööaeg') +
      table(['Spetsialist','Päev','Aeg'], hours.map(h => [escape(employees.find(e => e.id === h.employee)?.name),weekdays[h.weekday],time(h.start)+'–'+time(h.end)]), 'Tööaegu pole.')) : ''}
      ${employees.length ? card('Töötaja konto', form('staff-account', employeeSelect() +
      field('email','E-post','email') + field('password','Parool','password','minlength="10" autocomplete="new-password"'), 'Loo konto')) : ''}</div>`;
    if (employees.length && services.length) bind('assignment','assignment',v=>({employee:Number(v.employee),service:Number(v.service),remove:Boolean(v.remove)}));
    if (employees.length) {
      bind('hours','hours',v=>({employee:Number(v.employee),weekday:Number(v.weekday),start:minutes(v.start),end:minutes(v.end),closed:Boolean(v.closed)}));
      bind('staff-account','staff-account',v=>({...v,employee:Number(v.employee)}));
    }
  } else if (page === 'stock') {
    content = card('Tooted', table(['Toode','Tarnija','Laos','Miinimum','Ostuhind','Müügihind'], products.map(p => [
      escape(p.name),escape(p.supplier),p.stock < p.minimum ? `<strong class="low">${p.stock} · madal laoseis</strong>` : p.stock,
      p.minimum,money(p.cost),money(p.price)
    ]),'Tooteid pole.')) + `<div class="grid">${card('Lisa toode', form('product',
      field('name','Nimi') + field('supplier','Tarnija') + numberField('minimum','Miinimumkogus') +
      numberField('cost','Ostuhind',0,0.01) + numberField('price','Müügihind',0,0.01), 'Lisa toode'))}
      ${products.length ? card('Registreeri laoliikumine', form('movement', select('product','Toode',names(products)) +
      select('type','Toiming',Object.entries(movementNames)) + numberField('quantity','Kogus (inventuuril loendatud kogus)'), 'Salvesta')) : ''}</div>` +
      card('Laoliikumised', table(['Kuupäev','Toode','Toiming','Muutus','Summa'], movements.map(m =>
        [dateLabel(m.day),escape(m.name),movementNames[m.type],m.quantity,money(m.cents)]), 'Laoliikumisi pole.'));
    bind('product','product',v=>({...v,minimum:Number(v.minimum),cost:amount(v.cost),price:amount(v.price)}));
    if (products.length) bind('movement','movement',v=>({...v,product:Number(v.product),quantity:Number(v.quantity)}));
  } else if (page === 'clients') {
    const bookings = await api('bookings');
    if (version !== renderVersion) return;
    content = card('Kliendikaardid', clients.length ? clients.map(c =>
      `<details><summary>${escape(c.firstName ? c.firstName + ' ' + c.lastName : c.email)} · ${c.visits} kinnitatud aega${c.birthDate ? ` · Sünnipäev ${birthdayLabel.format(calendarDate(c.birthDate))}` : ''}</summary>
      <dl>
        <dt>E-post</dt><dd>${escape(c.email ?? '—')}</dd>
        <dt>Telefoninumber</dt><dd>${escape(c.phone ?? '—')}</dd>
        <dt>Sünnikuupäev</dt><dd>${c.birthDate ? dateLabel(c.birthDate) : '—'}</dd>
      </dl>
      <details><summary>Muuda kliendiandmeid</summary>
        ${form('edit-client-' + c.id, clientProfileFields(c, true), 'Salvesta kliendiandmed')}
      </details>
      ${form('regular-client-' + c.id, checkbox('regular', 'Püsiklient', c.regular), 'Salvesta püsikliendi staatus')}${table(['Aeg','Teenus','Olek'],
        bookings.filter(b=>b.client === c.id).map(b=>[dateLabel(b.day)+' '+time(b.start),escape(b.serviceName),b.status === 'cancelled' ? 'Tühistatud' : 'Kinnitatud']), 'Broneeringuid pole.')}</details>`).join('') : '<p>Kliendikontosid veel pole.</p>');
    for (const client of clients) {
      bind('edit-client-' + client.id, 'edit-client', values => ({ ...values, id: client.id }));
      bind('regular-client-' + client.id, 'regular-client', values => ({ id: client.id, regular: Boolean(values.regular) }));
    }
  } else {
    const bookings = await api('bookings');
    if (version !== renderVersion) return;
    const paid = bookings.filter(b=>b.paid && b.status === 'confirmed');
    const net = (items, check) => items.filter(check).reduce((sum, item)=>sum+item.cents,0);
    const periods = new Set([...bookings,...expenses,...movements].map(item=>item.day.slice(0,7)));
    periods.add(catalog.today.slice(0,7));
    content = card('Kuude ülevaade', table(['Kuu','Kinnitatud ajad','Tasutud teenused','Tootemüük','Kulud ja laoostud','Vahe'],
      [...periods].sort().reverse().map(month => {
        const same = item=>item.day.startsWith(month);
        const services = net(paid,same);
        const sales = net(movements,m=>same(m) && m.type==='sale');
        const costs = net(expenses,same)+net(movements,m=>same(m) && m.type==='purchase');
        return [month, bookings.filter(b=>same(b) && b.status==='confirmed').length,money(services),money(sales),money(costs),money(services+sales-costs)];
      }), 'Andmeid pole.')) + `<div class="grid">${card('Lisa kulu',form('expense',
      field('name','Kirjeldus') + numberField('price','Summa eurodes',0.01,0.01) + field('day','Kuupäev','date',`value="${catalog.today}"`), 'Salvesta kulu'))}
      ${card('Muud kulud',table(['Kuupäev','Kirjeldus','Summa'],expenses.map(e=>[dateLabel(e.day),escape(e.name),money(e.cents)]),'Kulusid pole.'))}</div>`;
    bind('expense','expense',v=>({...v,cents:amount(v.price)}));
  }
  view.innerHTML = intro(escape(catalog.business.name), { manage:'Teenused ja meeskond',stock:'Ladu',clients:'Kliendid',reports:'Aruanded' }[page]) + content;
  for (const [id, route, convert] of forms) wire(id, v => refresh(route, convert(v), 'Salvestatud.'));
}

async function show(page = location.hash.slice(1), feedback = '') {
  const version = ++renderVersion;
  const allowed = { account:'Konto' };
  if (catalog.business) allowed.book = 'Broneeri';
  if (catalog.user) {
    delete allowed.account;
    allowed.bookings = catalog.user.role === 'client' ? 'Minu ajad' : 'Kalender';
    if (catalog.user.role === 'client') allowed.profile = 'Minu andmed';
    if (catalog.user.role === 'owner') Object.assign(allowed,{manage:'Haldus',clients:'Kliendid',stock:'Ladu',reports:'Aruanded'});
  }
  currentPage = Object.hasOwn(allowed,page) ? page : catalog.user && catalog.user.role !== 'client' ? 'bookings' : catalog.business ? 'book' : 'account';
  message(feedback);
  nav.innerHTML = Object.entries(allowed).map(([id,title]) =>
    `<a href="#${id}" ${id === currentPage ? 'aria-current="page"' : ''}>${title}</a>`).join('') +
    (catalog.user ? '<button id="logout" class="secondary">Logi välja</button>' : '');
  document.querySelector('#logout')?.addEventListener('click', async () => {
    try { await api('logout', {}); history.replaceState(null, '', '/?company=' + encodeURIComponent(slug)); catalog = await api('catalog'); await show(); }
    catch (error) { message(error.message, true); }
  });
  document.querySelector('.brand').href = '/?company=' + encodeURIComponent(slug);
  try {
    if (currentPage === 'account') authPage();
    else if (currentPage === 'book') bookingPage();
    else {
      view.innerHTML = '<p>Laen andmeid…</p>';
      if (currentPage === 'bookings') await bookingList(version);
      else if (currentPage === 'profile') await clientProfilePage(version);
      else await manage(currentPage, version);
    }
  } catch (error) {
    if (version === renderVersion) { view.innerHTML = ''; message(error.message, true); }
  }
}
try {
  catalog = await api('catalog');
  addEventListener('hashchange', () => show());
  await show();
} catch (error) { view.innerHTML = ''; message(error.message, true); }
