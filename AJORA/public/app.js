import { dateLabel, calendarDate, calendarDay, addCalendarDays, mondayOf, calendarMonthLabel } from './date-format.js';
import { dateValue, setDateValue, setDateBounds, mountDates } from './date-picker.js';

const view = document.querySelector('#view');
const nav = document.querySelector('#nav');
const status = document.querySelector('#status');
let slug = new URLSearchParams(location.search).get('company') || '';
let catalog;
let currentPage;
let renderVersion = 0;
const calendarSelection = { mode: 'day', day: '' };
const weekdays = ['Pühapäev','Esmaspäev','Teisipäev','Kolmapäev','Neljapäev','Reede','Laupäev'];
const calendarWeekdays = [...weekdays.slice(1), weekdays[0]];
const calendarDayInitials = 'ETKNRLP';
const methodNames = { card: 'Kaart', cash: 'Sularaha', transfer: 'Ülekanne', other: 'Muu' };
const visitNames = { done: 'Toimunud', noshow: 'Klient ei ilmunud' };
const movementNames = { purchase: 'Ost', sale: 'Müük', consumption: 'Teenuse kulu', count: 'Inventuur' };
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);
const money = cents => new Intl.NumberFormat('et-EE', { style: 'currency', currency: 'EUR' }).format(cents / 100);
const time = minute => [Math.floor(minute / 60), minute % 60].map(value => String(value).padStart(2, '0')).join(':');
const minutes = value => { const [hour, minute] = value.split(':').map(Number); return hour * 60 + minute; };
let datePickerSequence = 0;
function dateField(name, title, { min = '', max = '', value = '', required = true, id, autocomplete = 'off' } = {}) {
  const popup = `date-popup-${++datePickerSequence}`;
  return `<div class="date-field"><label>${title} (PP.KK.AAAA)<input type="text" name="${name}"${id ? ` id="${id}"` : ''}
    data-date data-min="${min}" data-max="${max}" maxlength="10" placeholder="PP.KK.AAAA" autocomplete="${autocomplete}"
    value="${escape(dateLabel(value))}" ${required ? 'required' : ''}></label>
    <button type="button" class="secondary date-opener" aria-label="Ava kalender: ${title}" aria-controls="${popup}" aria-expanded="false">Kalender</button>
    <div id="${popup}" class="date-popup" hidden></div></div>`;
}
const options = (items, selected) => items.map(([id, name]) => `<option value="${escape(id)}"${String(id) === String(selected) ? ' selected' : ''}>${escape(name)}</option>`).join('');
const field = (name, title, type = 'text', attrs = '') => `<label>${title}<input name="${name}" type="${type}" required ${attrs}></label>`;
const optionalField = (name, title, type = 'text', attrs = '') => `<label>${title}<input name="${name}" type="${type}" ${attrs}></label>`;
const select = (name, title, items, selected) => `<label>${title}<select name="${name}" required>${options(items, selected)}</select></label>`;
const checkbox = (name, title, checked = false) => `<label class="check"><input name="${name}" type="checkbox" ${checked ? 'checked' : ''}>${title}</label>`;
const button = (text, css = '') => `<button type="submit" class="${css}">${text}</button>`;
const names = items => items.map(item => [item.id, item.name]);
const table = (headers, rows, empty) => rows.length ? `<div class="scroll"><table><thead><tr>${headers.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<p class="muted">${empty}</p>`;
const intro = (eyebrow, title, copy = '') => `<section class="intro"><p class="eyebrow">${eyebrow}</p><h1>${title}</h1>${copy ? `<p>${copy}</p>` : ''}</section>`;
const card = (title, contents) => `<section class="card"><h2>${title}</h2>${contents}</section>`;
const form = (id, fields, action) => `<form id="${id}" class="stack">${fields}${button(action)}</form>`;

async function api(path, body, query = {}) {
  const params = new URLSearchParams({ ...(slug ? { company: slug } : {}), ...query });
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
  mountDates(element, catalog.today);
  element.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = element.querySelector('button[type="submit"]');
    submit.disabled = true;
    message('');
    try {
      const values = Object.fromEntries(new FormData(element));
      for (const input of element.querySelectorAll('[data-date]')) if (Object.hasOwn(values, input.name)) values[input.name] = dateValue(input);
      await handler(values, element);
    }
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
  const birth = dateField('birthDate', 'Sünnikuupäev, soovi korral', { autocomplete: 'bday', min: '0001-01-01', max: catalog.today, value: profile.birthDate, required: false });
  return field('firstName', 'Eesnimi', 'text', `autocomplete="given-name" maxlength="100" ${value('firstName')}`) +
    field('lastName', 'Perekonnanimi', 'text', `autocomplete="family-name" maxlength="100" ${value('lastName')}`) +
    (profile.guest ? `<label>E-post teavitusteks<input name="email" type="email" ${emailAttrs}></label>`
      : field('email', 'E-post', 'email', `${emailAttrs} ${profile.email && !canChangeEmail ? 'readonly' : ''}`)) +
    field('phone', 'Telefoninumber', 'tel', `autocomplete="tel" maxlength="32" ${value('phone')}`) + birth;
}

function download(name, content, type) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
const newPasswordField = (title = 'Uus parool (vähemalt 10 märki)') => field('password', title, 'password', 'minlength="10" maxlength="128" autocomplete="new-password"');
const passwordCard = () => card('Muuda parooli', form('password-form',
  field('current', 'Praegune parool', 'password', 'autocomplete="current-password"') + newPasswordField(), 'Salvesta uus parool') +
  '<p class="muted">Teistes seadmetes logitakse sind välja.</p>');
function wirePassword() {
  wire('password-form', async (values, element) => {
    await api('password', values);
    element.reset();
    message('Parool on muudetud.');
  });
}
function accountSettingsPage() {
  view.innerHTML = intro('Konto', 'Minu konto', escape(catalog.user.email)) + passwordCard();
  wirePassword();
}
function resetPage(token) {
  view.innerHTML = intro('Konto', 'Uus parool') + card('Määra uus parool', form('reset-form', newPasswordField(), 'Salvesta parool'));
  wire('reset-form', async ({ password }) => {
    await api('reset-password', { token, password });
    history.replaceState(null, '', '/?company=' + encodeURIComponent(slug) + '#account');
    catalog = await api('catalog');
    await show('account', 'Parool on salvestatud. Logi uue parooliga sisse.');
  });
}
function forgotPage() {
  view.innerHTML = intro('Konto', 'Unustasid parooli?') + (catalog.passwordEmail
    ? card('Saada taastamise link', form('forgot-form', field('email', 'E-post', 'email', 'autocomplete="email"'), 'Saada link'))
    : card('Parooli taastamine', `<p>Võta ühendust ettevõttega. Nad saavad sulle saata lingi uue parooli määramiseks.</p>${contactLines()}`));
  if (catalog.passwordEmail) wire('forgot-form', async values => {
    await api('forgot-password', values);
    message('Kui sellel aadressil on konto, saatsime sinna lingi. See kehtib ühe tunni.');
  });
}
function contactLines() {
  const { address, phone, email } = catalog.business;
  return [address && escape(address), phone && `<a href="tel:${escape(phone.replace(/[^+\d]/g, ''))}">${escape(phone)}</a>`,
    email && `<a href="mailto:${escape(email)}">${escape(email)}</a>`].filter(Boolean).map(line => `<p>${line}</p>`).join('');
}
function privacyPage() {
  const { name, privacy } = catalog.business;
  view.innerHTML = intro('Andmekaitse', 'Sinu andmed', escape(name)) + `<div class="grid">${card('Milliseid andmeid kogutakse',
    `<p>Broneerimiseks salvestatakse sinu nimi, e-post, telefon ja broneeringud. Sünnikuupäeva lisamine on vabatahtlik.</p>
    <p>Andmeid näevad ettevõtte omanik ja töötajad. Broneeringu teated saadetakse sinu e-postile.</p>
    <p>AJORA kasutab ühte küpsist, mis hoiab sind sisse logituna. Jälgimisküpsiseid ei ole.</p>`)}
    ${card('Kontakt ja lisainfo', (privacy ? `<p class="preserve-lines">${escape(privacy)}</p>` : '') + (contactLines() || '<p>Küsimuste korral pöördu ettevõtte poole.</p>'))}</div>`;
}

async function clientProfilePage(version) {
  const profile = await api('client-profile');
  if (version !== renderVersion) return;
  view.innerHTML = intro('Konto', 'Minu andmed') +
    `<div class="grid">${card('Kliendiandmed', form('client-profile', clientProfileFields(profile), 'Salvesta andmed'))}
    <div>${passwordCard()}${card('Minu andmete koopia', `<p>Laadi alla kõik andmed, mida ${escape(catalog.business.name)} sinu konto kohta AJORAs hoiab. Andmete kustutamiseks võta ettevõttega ühendust.</p>
      <button type="button" class="secondary" id="my-data">Laadi andmed alla</button>`)}</div></div>`;
  wirePassword();
  document.querySelector('#my-data').addEventListener('click', async () => {
    try { download('minu-andmed.json', JSON.stringify(await api('my-data'), null, 2), 'application/json'); }
    catch (error) { message(error.message, true); }
  });
  wire('client-profile', async ({ firstName, lastName, phone, birthDate }) => {
    await api('client-profile', { firstName, lastName, phone, birthDate });
    message('Andmed salvestatud.');
  });
}

function authPage() {
  const entry = catalog.business ? card('Logi sisse', form('login',
    field('email','E-post','email','autocomplete="email"') + field('password','Parool','password','autocomplete="current-password"'), 'Logi sisse') +
    (catalog.demo ? '<p class="muted">Näidiskonto: demo@ajora.test. AJORA kuvab genereeritud parooli terminalis ainult konto loomisel.</p>' : '') + '<p><a href="#forgot">Unustasid parooli?</a></p>') +
    card('Loo kliendikonto', form('register', clientProfileFields() + field('password','Parool','password','minlength="10" autocomplete="new-password"'), 'Loo kliendikonto')) : '';
  view.innerHTML = intro('Konto', catalog.business ? escape(catalog.business.name) : catalog.signup ? 'Alusta AJORAga' : 'Ettevõtet ei leitud') +
    `<div class="grid">${entry}${!catalog.signup ? '' : card('Lisa ettevõte', form('company',
    field('name','Ettevõtte nimi') + field('slug','Ettevõtte aadress','text','placeholder="nt stuudio-b" pattern="[a-z0-9]+(-[a-z0-9]+)*"') +
    field('email','Omaniku e-post','email') + field('password','Parool','password','minlength="10" autocomplete="new-password"'), 'Loo ettevõte'))}</div>`;
  for (const action of [...(catalog.business ? ['login','register'] : []), ...(catalog.signup ? ['company'] : [])]) wire(action, async values => {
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
  const guest = !user;
  const eligible = employees.filter(e => assignments.some(a => a.employee === e.id && services.some(s => s.id === a.service)));
  const contact = guest ? `<fieldset class="stack guest-contact"><legend>Kontaktandmed</legend>
    ${field('firstName', 'Eesnimi', 'text', 'autocomplete="given-name" maxlength="100"')}
    ${field('lastName', 'Perekonnanimi', 'text', 'autocomplete="family-name" maxlength="100"')}
    ${field('email', 'E-post broneeringu teavitusteks', 'email', 'autocomplete="email" maxlength="254"')}
    ${field('phone', 'Telefon', 'tel', 'autocomplete="tel" maxlength="32"')}</fieldset>` : '';
  const canBook = eligible.length && (guest || user.role === 'client');
  view.innerHTML = intro('Veebibroneering', escape(business.name), 'Vali spetsialist, teenus ja sulle sobiv aeg.') +
    `<div class="booking-layout">${card('Broneeri aeg', canBook ?
      (guest ? '<p>Konto pole vajalik. Soovi korral <a href="#account">logi sisse või loo konto</a>.</p>' : '') + form('book',
      select('employee','Spetsialist', names(eligible)) + select('service','Teenus', []) +
      dateField('day', 'Kuupäev', { min: today, value: today }) + select('start','Vabad kellaajad', []) +
      (guest ? contact : select('repeats','Kordused iga nädal', [[1,'Üks broneering'], ...Array.from({ length: 11 }, (_, i) => [i+2, i+2 + ' nädalat'])])) +
      '<p class="muted booking-policy">Aega saad muuta või tühistada vähemalt 24 tundi enne broneeringu algust. <a href="#privacy">Kuidas sinu andmeid kasutatakse?</a></p>',
      guest ? 'Broneeri külalisena' : 'Kinnita broneering') + '<button id="refresh-slots" class="secondary" type="button">Värskenda vabu aegu</button>' : user && user.role !== 'client'
      ? '<p>Meeskonnaliikmena saad aja lisada <a href="#bookings">kalendrist</a>.</p>' : '<p>Broneeritavaid teenuseid veel pole.</p>')}
      ${card('Teenused', services.map(s => `<div class="service"><div><strong>${escape(s.name)}</strong><small>${s.minutes} min</small></div><b>${money(s.cents)}</b></div>`).join('') || '<p>Teenuseid veel pole.</p>')}</div>${contactLines() ? card('Kontakt', contactLines()) : ''}`;
  if (!canBook) return;
  const book = document.querySelector('#book');
  const controls = book.elements;
  let studioDay = today;
  let currentEmployees = employees;
  let request = 0;
  async function updateSlots() {
    const sequence = ++request;
    controls.start.innerHTML = '<option value="">Aegu otsitakse…</option>';
    try {
      const day = dateValue(controls.day);
      const values = controls.employee.value && day ? await api('slots', null, {
        service: controls.service.value, employee: controls.employee.value, day
      }) : [];
      if (sequence !== request) return;
      controls.start.innerHTML = values.length ? options([['', 'Vali aeg'], ...values.map(start => [start, time(start)])]) : '<option value="">Vabu aegu pole</option>';
    } catch (error) {
      if (sequence === request && book.isConnected) {
        controls.start.innerHTML = '<option value="">Aegu ei õnnestunud laadida</option>';
        message(error.message, true);
      }
    }
  }
  function updateDateBounds() {
    const employee = currentEmployees.find(e => e.id === Number(controls.employee.value));
    setDateBounds(controls.day, studioDay, employee?.maxAdvanceDays == null ? '' : addCalendarDays(studioDay, employee.maxAdvanceDays));
  }
  function updateServices() {
    updateDateBounds();
    controls.service.innerHTML = options(services.filter(s => assignments.some(a => a.employee === Number(controls.employee.value) && a.service === s.id))
      .map(s => [s.id, `${s.name} · ${s.minutes} min · ${money(s.cents)}`]));
    updateSlots();
  }
  controls.service.addEventListener('change', updateSlots);
  controls.employee.addEventListener('change', updateServices);
  controls.day.addEventListener('change', updateSlots);
  document.querySelector('#refresh-slots').addEventListener('click', async event => {
    const trigger = event.currentTarget;
    trigger.disabled = true;
    message('');
    try {
      const fresh = await api('catalog');
      if (!book.isConnected) return;
      currentEmployees = fresh.employees || [];
      studioDay = fresh.today;
      updateDateBounds();
      await updateSlots();
    } catch (error) { if (book.isConnected) message(error.message, true); }
    finally { trigger.disabled = false; }
  });
  updateServices();
  wire('book', async values => {
    const selection = { service: Number(values.service), employee: Number(values.employee), start: Number(values.start), day: values.day };
    if (guest) {
      const { firstName, lastName, email, phone } = values;
      try {
        const { link } = await api('guest-book', { ...selection, contact: { firstName, lastName, email, phone } });
        history.replaceState(null, '', link);
        await show(undefined, 'Broneering kinnitatud. Salvesta halduslink.');
        document.querySelector('#guest-heading')?.focus();
      } catch (error) {
        await updateSlots();
        throw error;
      }
      return;
    }
    const result = await api('bookings', { ...selection, repeats: Number(values.repeats) });
    history.replaceState(null, '', '#bookings');
    await show('bookings', result.count === 1 ? 'Broneering kinnitatud.' : `Kinnitatud broneeringuid: ${result.count}.`);
  });
}

async function guestBookingPage(token, version) {
  const call = (action, data) => api('guest-booking', { token, action, ...data });
  const b = await call('view');
  if (version !== renderVersion) return;
  const cancelled = b.status === 'cancelled';
  const link = escape(location.href);
  view.innerHTML = `<section class="card"><h1 id="guest-heading" tabindex="-1">${cancelled ? 'Broneering tühistatud' : 'Sinu broneering'}</h1>
    <p><strong>${escape(b.serviceName)}</strong> · ${escape(b.employeeName)}<br>${dateLabel(b.day)} kell ${time(b.start)}–${time(b.end)} · ${money(b.cents)}</p>
    ${cancelled ? '' : `<label>Privaatne halduslink<input id="guest-link" type="url" readonly value="${link}"></label>
    <p class="muted">Salvesta link. Igaüks, kellel see on, saab broneeringut hallata.</p>
    ${b.canChange ? '<button id="guest-move" type="button">Muuda aega</button> <button id="guest-cancel" type="button" class="secondary">Tühista broneering</button>' :
      `<p>${b.paid ? 'Tasutud broneeringu muutmiseks võta ühendust stuudioga.' : 'Muutmise ja tühistamise tähtaeg on möödunud. Vajadusel võta ühendust stuudioga.'}</p>`}`}
    </section><div id="guest-editor"></div>`;
  view.querySelector('#guest-link')?.addEventListener('focus', event => event.currentTarget.select());
  view.querySelector('#guest-cancel')?.addEventListener('click', async event => {
    if (!confirm('Kas tühistad selle broneeringu?')) return;
    const trigger = event.currentTarget;
    trigger.disabled = true;
    try { await call('cancel'); if (version === renderVersion) await show(undefined, 'Broneering tühistatud.'); }
    catch (error) { if (version === renderVersion) message(error.message, true); }
    finally { trigger.disabled = false; }
  });
  view.querySelector('#guest-move')?.addEventListener('click', () => {
    const editor = document.querySelector('#guest-editor');
    editor.innerHTML = card('Muuda broneeringu aega', form('guest-move-form',
      dateField('day', 'Uus kuupäev', { min: catalog.today, value: b.day }) + select('start', 'Uus kellaaeg', []), 'Salvesta uus aeg'));
    const elements = editor.querySelector('form').elements;
    let request = 0;
    async function load() {
      const seq = ++request;
      elements.start.innerHTML = '<option value="">Aegu otsitakse…</option>';
      try {
        const day = dateValue(elements.day);
        const times = day ? await call('slots', { day }) : [];
        if (seq !== request) return;
        elements.start.innerHTML = times.length ? options([['', 'Vali aeg'], ...times.map(s => [s, time(s)])]) : '<option value="">Vabu aegu pole</option>';
      } catch (error) {
        if (seq === request && elements.day.isConnected) {
          elements.start.innerHTML = '<option value="">Aegu ei õnnestunud laadida</option>';
          message(error.message, true);
        }
      }
    }
    elements.day.addEventListener('change', load);
    wire('guest-move-form', async ({ day, start }) => {
      try { await call('move', { day, start: Number(start) }); }
      catch (error) { await load(); throw error; }
      if (version === renderVersion) await show(undefined, 'Broneeringu aeg muudetud.');
    });
    elements.day.focus();
    void load();
  });
}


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

function bookingCards(bookings, management) {
  return `<ul class="booking-cards" role="list">${bookings.map(([date, service, ...details]) => {
    const [client, state, actions] = management ? details : [null, ...details];
    return `
    <li class="booking-card">
      <p class="booking-card-time">${date}</p>
      <p>${service}</p>
      <dl>
        ${management ? `<dt>Klient</dt><dd>${client}</dd>` : ''}
        <dt>Olek</dt><dd>${state}</dd>
      </dl>
      ${actions === '—' ? '' : actions}
    </li>`;
  }).join('')}</ul>`;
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
    dateField('day', 'Kuupäev', { min: today, value: day < today ? today : day }) +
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
    const day = dateValue(controls.day);
    if (!day || !controls.service.value) {
      controls.start.innerHTML = '<option value="">Vali kuupäev ja teenus</option>';
      return;
    }
    try {
      const times = await api('slots', null, { employee: controls.employee.value, service: controls.service.value, day, team: '1' });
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
    ${dateField('day-filter', 'Kuupäev', { id: 'day-filter', value: calendarSelection.day || catalog.today })}
  </div>
  <div class="calendar-navigation">
    <button type="button" class="secondary" id="calendar-prev" aria-label="Eelmine periood">‹</button>
    <button type="button" class="secondary" id="calendar-today">Täna</button>
    <button type="button" class="secondary" id="calendar-next" aria-label="Järgmine periood">›</button>
  </div>
  <button type="button" id="calendar-add">Uus broneering</button>
  <h2 id="calendar-period" tabindex="-1" aria-live="polite"></h2>`
    : dateField('day-filter', 'Filtreeri kuupäeva järgi', { id: 'day-filter', required: false });
  view.innerHTML = intro('Kalender', management ? 'Broneeringud' : 'Minu broneeringud') +
    `<section class="card">${controls}<div id="booking-rows"></div></section><div id="booking-editor"></div>`;
  const list = document.querySelector('#booking-rows');
  const dateInput = document.querySelector('#day-filter');
  mountDates(view, catalog.today);
  function bookingCells(b) {
    return [
        `<strong>${dateLabel(b.day)}</strong><br>${time(b.start)}–${time(b.end)}`,
        `<strong>${escape(b.serviceName)}</strong><br>${escape(b.employeeName)} · ${money(b.cents)}${b.roomName ? ` · ${escape(b.roomName)}` : ''}`,
        ...(management ? [escape(b.clientName || b.clientEmail)] : []),
        b.status === 'cancelled' ? 'Tühistatud' : [visitNames[b.visit] ?? 'Kinnitatud', b.paid ? 'Tasutud' : b.paidCents ? `Ettemaks ${money(b.paidCents)}` : ''].filter(Boolean).join('<br>'),
        b.status === 'cancelled' ? '—' : `<div class="actions">
          ${!b.paid && !b.visit && (management || b.canChange) ? `<button class="secondary" data-action="move" data-id="${b.id}">Muuda aega</button><button class="secondary" data-action="cancel" data-id="${b.id}">Tühista</button>` : !management && !b.paid && !b.visit ? '<span class="muted">Muutmise tähtaeg möödas</span>' : ''}
          ${management && !b.paid ? `<button class="secondary" data-action="payment" data-id="${b.id}">Lisa makse</button>` : ''}
          ${management && (b.paid || b.paidCents) ? `<button class="secondary" data-action="unpaid" data-id="${b.id}">Märgi tasumata</button>` : ''}
          ${management && b.day <= catalog.today ? (b.visit ? `<button class="secondary" data-action="visit" data-visit="" data-id="${b.id}">Võta olek tagasi</button>`
            : `<button class="secondary" data-action="visit" data-visit="done" data-id="${b.id}">Toimus</button><button class="secondary" data-action="visit" data-visit="noshow" data-id="${b.id}">Ei ilmunud</button>`) : ''}</div>`
    ];
  }
  function bookingsOn(day) {
    return items.filter(b => b.day === day).sort((a, b) => a.start - b.start);
  }
  function rows(day) {
    const bookings = (management ? bookingsOn(day) : items.filter(b => !day || b.day === day)).map(b => bookingCells(b));
    const tableMarkup = table(headers, bookings, 'Selle valiku jaoks broneeringuid pole.');
    list.innerHTML = bookings.length
      ? `<div class="owner-booking-table">${tableMarkup}</div>${bookingCards(bookings, management)}`
      : tableMarkup;
  }
  if (management) {
    const modeInput = view.querySelector('[name="calendar-mode"]');
    const period = document.querySelector('#calendar-period');
    function renderCalendar(day) {
      calendarSelection.day = day;
      setDateValue(dateInput, day);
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
    dateInput.addEventListener('change', () => {
      if (dateInput.reportValidity()) renderCalendar(dateValue(dateInput));
    });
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
    dateInput.addEventListener('change', () => {
      if (dateInput.reportValidity()) rows(dateValue(dateInput));
    });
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
        dateField('day', 'Uus kuupäev', { min: catalog.today, value: booking.day < catalog.today ? catalog.today : booking.day }) +
        select('start','Uus kellaaeg', []), 'Salvesta uus aeg'));
      const elements = document.querySelector('#move').elements;
      let request = 0;
      async function load() {
        const version = ++request;
        elements.start.innerHTML = '<option value="">Aegu otsitakse…</option>';
        try {
          const day = dateValue(elements.day);
          const values = day ? await api('slots', null, { service: booking.service, employee: booking.employee, day, booking: booking.id, ...(management ? { team: '1' } : {}) }) : [];
          if (version === request) elements.start.innerHTML = values.length ? options(values.map(s => [s,time(s)])) : '<option value="">Vabu aegu pole</option>';
        } catch (error) { if (version === request) message(error.message, true); }
      }
      elements.day.addEventListener('change', load);
      wire('move', values => refresh('booking-action', { id: booking.id, action, day: values.day, start: Number(values.start) }, 'Broneering muudetud.'));
      editor.scrollIntoView();
      await load();
      return;
    }
    if (action === 'payment') {
      const editor = document.querySelector('#booking-editor');
      const due = booking.cents - booking.paidCents;
      editor.innerHTML = card('Lisa makse', `<p>${escape(booking.serviceName)} · tasumata ${money(due)}</p>` + (due > 0 ? form('payment',
        field('amount', 'Summa eurodes', 'number', `min="0.01" max="${due / 100}" step="0.01" value="${due / 100}"`) +
        select('method', 'Makseviis', Object.entries(methodNames)), 'Salvesta makse') + '<p class="muted">Ettemaksu puhul sisesta väiksem summa.</p>'
        : form('payment', '', 'Märgi tasutuks')));
      wire('payment', values => refresh('booking-action', due > 0
        ? { id: booking.id, action, cents: amount(values.amount), method: values.method } : { id: booking.id, action: 'paid', paid: true }, 'Makse salvestatud.'));
      editor.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (action === 'unpaid' && !confirm('Kas eemaldad selle broneeringu kõik maksed?')) return;
    trigger.disabled = true;
    try {
      if (action === 'visit') {
        const { shortages } = await api('booking-action', { id: booking.id, action, visit: trigger.dataset.visit || null });
        catalog = await api('catalog');
        await show(currentPage, 'Külastuse olek salvestatud.' + (shortages?.length ? ` Kontrolli laoseisu: ${shortages.join(', ')}.` : ''));
      } else await refresh('booking-action', action === 'unpaid' ? { id: booking.id, action: 'paid', paid: false } : { id: booking.id, action }, action === 'cancel' ? 'Broneering tühistatud.' : 'Maksed eemaldatud.');
    }
    catch (error) { message(error.message, true); }
    finally { trigger.disabled = false; }
  });
}

const numberField = (name, title, min = 0, step = 1, value = '') =>
  field(name, title, 'number', `min="${min}" step="${step}"${value === '' ? '' : ` value="${escape(value)}"`}`);
const amount = value => Math.round(Number(value) * 100);
async function calendarSettings(version) {
  let settings = await api('calendar-settings');
  if (version !== renderVersion) return;
  view.innerHTML = intro('Kalender', 'Kalendriseaded') + (settings.employees.length
    ? card('Spetsialist', select('calendar-employee', 'Vali spetsialist', names(settings.employees))) + '<div id="calendar-settings-editor"></div>'
    : card('Spetsialist', '<p>Selle kontoga pole spetsialisti seotud.</p>'));
  if (!settings.employees.length) return;
  const picker = view.querySelector('[name="calendar-employee"]');
  const editor = document.querySelector('#calendar-settings-editor');
  function render() {
    const employee = settings.employees.find(e => e.id === Number(picker.value));
    const context = { employee: employee.id, day: settings.today };
    const ranges = employee.openings.length ? `<ul class="opening-list">${employee.openings.map(o => {
      const range = `${time(o.start)}–${time(o.end)}`;
      return `<li><span>${range}</span><button type="button" class="secondary" data-close-opening="${o.id}" aria-label="Sulge vahemik ${range}">Sulge</button></li>`;
    }).join('')}</ul>` : '<p class="muted">Tänaseks pole erandeid avatud.</p>';
    const removable = (items, text, attribute) => items.length ? `<ul class="opening-list">${items.map(item =>
      `<li><span>${text(item)}</span><button type="button" class="secondary" ${attribute(item)} aria-label="Eemalda ${text(item)}">Eemalda</button></li>`).join('')}</ul>` : '';
    const dayRange = item => item.firstDay === item.lastDay ? dateLabel(item.firstDay) : `${dateLabel(item.firstDay)} – ${dateLabel(item.lastDay)}`;
    const timeOffForm = id => form(id, dateField('firstDay', 'Esimene päev', { min: settings.today }) +
      dateField('lastDay', 'Viimane päev', { min: settings.today }), 'Lisa');
    const owner = catalog.user.role === 'owner';
    editor.innerHTML = `<div class="grid">${card('Puhkus ja vabad päevad', '<p>Neil päevadel spetsialisti juurde aegu broneerida ei saa.</p>' +
        removable(employee.timeOff, dayRange, item => `data-remove-time-off="${item.id}"`) + timeOffForm('calendar-time-off'))}
      ${card('Lõunapaus', '<p>Pausi ajale broneeringuid ei pakuta.</p>' +
        removable(employee.breaks, item => `${weekdays[item.weekday]} ${time(item.start)}–${time(item.end)}`, item => `data-remove-break="${item.weekday}"`) +
        form('calendar-break', select('weekday', 'Nädalapäev', [...(employee.workdays.length ? [['all', 'Kõik tööpäevad']] : []),
          ...calendarWeekdays.map((day, index) => [(index + 1) % 7, day])]) +
          field('start', 'Algus', 'time', 'value="12:00"') + field('end', 'Lõpp', 'time', 'value="13:00"'), 'Salvesta paus'))}
      ${owner ? card('Kogu ettevõte suletud', '<p>Kehtib kõigile spetsialistidele.</p>' +
        form('calendar-holidays', checkbox('closeOnHolidays', 'Suletud riigipühadel', settings.closeOnHolidays), 'Salvesta riigipühade seade') +
        '<h3>Muud suletud päevad</h3>' + removable(settings.closures, dayRange, item => `data-remove-closure="${item.id}"`) + timeOffForm('calendar-closure')) : ''}
      ${card('Veebibroneerimise reeglid', form('calendar-policy',
      field('minNoticeHours', 'Minimaalne etteteatamisaeg tundides', 'number', `min="0" max="720" step="1" value="${escape(employee.minNoticeHours)}"`) +
      checkbox('allowSameDay', 'Luba tänaseks tavagraafiku järgi broneerida', Boolean(employee.allowSameDay)) +
      `<label>Mitu päeva ette saab broneerida<input name="maxAdvanceDays" type="number" min="0" max="730" step="1" value="${escape(employee.maxAdvanceDays)}"></label>
      <p class="muted booking-policy">Jäta päevade arv piiranguta broneerimiseks tühjaks. 0 lubab ainult tänase kuupäeva.</p>`, 'Salvesta reeglid'))}
      ${card(`Ava aeg tänaseks · ${dateLabel(settings.today)}`,
        '<p>Avatud vahemikku saab broneerida kohe, ka väljaspool tavagraafikut ja etteteatamisaja reeglit. Olemasolevad broneeringud jäävad alles.</p>' + ranges +
        (employee.active ? form('calendar-open-today', field('start', 'Algus', 'time') + field('end', 'Lõpp', 'time'), 'Ava ajavahemik')
          : '<p>Mitteaktiivse spetsialisti aegu ei saa avada.</p>'))}
      ${card('Broneeringute teavitused', form('calendar-notification',
        `<label>Spetsialisti teavituse e-post<input type="email" name="email" autocomplete="email" maxlength="254" value="${escape(employee.notificationEmail)}"></label>
        <p class="muted booking-policy">Sellele aadressile saadetakse uue broneeringu teavitus. Tühja välja korral spetsialistile kirja ei saadeta.</p>`, 'Salvesta e-post'))}</div>`;
    async function save(values, feedback) {
      const result = await api('calendar-settings', { ...context, ...values });
      const next = await api('calendar-settings');
      if (version !== renderVersion) return;
      settings = next;
      message(result.conflicts ? `${feedback} Tähelepanu: sellesse aega jääb ${result.conflicts} kinnitatud ${result.conflicts === 1 ? 'broneering' : 'broneeringut'}. Muuda või tühista need kalendris.` : feedback);
      render();
    }
    const addTimeOff = employee => ({ firstDay, lastDay }) => save({ action: 'time-off', employee, firstDay, lastDay }, 'Vabad päevad salvestatud.');
    wire('calendar-time-off', addTimeOff(employee.id));
    wire('calendar-break', values => save({ action: 'break', start: minutes(values.start), end: minutes(values.end),
      weekdays: values.weekday === 'all' ? employee.workdays : [Number(values.weekday)] }, 'Paus salvestatud.'));
    if (owner) {
      wire('calendar-closure', addTimeOff(null));
      wire('calendar-holidays', values => save({ action: 'holidays', employee: null, closeOnHolidays: Boolean(values.closeOnHolidays) }, 'Riigipühade seade salvestatud.'));
    }
    const wireRemoval = (attribute, values) => {
      for (const trigger of editor.querySelectorAll(`[${attribute}]`)) trigger.addEventListener('click', async () => {
        trigger.disabled = true;
        try { await save(values(Number(trigger.getAttribute(attribute))), 'Eemaldatud.'); }
        catch (error) { if (version === renderVersion) message(error.message, true); }
        finally { trigger.disabled = false; }
      });
    };
    wireRemoval('data-remove-time-off', timeOff => ({ action: 'remove-time-off', timeOff }));
    wireRemoval('data-remove-closure', timeOff => ({ action: 'remove-time-off', employee: null, timeOff }));
    wireRemoval('data-remove-break', weekday => ({ action: 'remove-break', weekday }));
    wire('calendar-policy', values => save({ action: 'policy', minNoticeHours: Number(values.minNoticeHours),
      allowSameDay: Boolean(values.allowSameDay), maxAdvanceDays: values.maxAdvanceDays === '' ? null : Number(values.maxAdvanceDays) }, 'Kalendriseaded salvestatud.'));
    wire('calendar-notification', ({ email }) => save({ action: 'notification', email }, 'Teavituse e-post salvestatud.'));
    if (employee.active) wire('calendar-open-today', values => save({ action: 'open-today', start: minutes(values.start), end: minutes(values.end) }, 'Ajavahemik on broneerimiseks avatud.'));
    for (const trigger of editor.querySelectorAll('[data-close-opening]')) trigger.addEventListener('click', async () => {
      trigger.disabled = true;
      try { await save({ action: 'close-today', opening: Number(trigger.dataset.closeOpening) }, 'Erand on suletud. Olemasolevad broneeringud jäid alles.'); }
      catch (error) { if (version === renderVersion) message(error.message, true); }
      finally { trigger.disabled = false; }
    });
  }
  picker.addEventListener('change', render);
  render();
}

async function manage(page, version) {
  const data = await api('manage');
  if (version !== renderVersion) return;
  const { services, employees, hours, products, movements, expenses, clients, suppliers, serviceProducts, rooms, serviceRooms, payments, accounts } = data;
  const forms = [];
  let after = () => {};
  const bind = (id, route, convert) => forms.push([id, route, convert]);
  const employeeSelect = () => select('employee','Spetsialist', names(employees));
  const serviceSelect = () => select('service','Teenus', names(services));
  const resetButton = user => `<button type="button" class="secondary" data-reset-user="${user}">Loo parooli link</button>`;
  let content = '';
  if (page === 'manage') {
    const serviceForm = (s = {}) => form('service' + (s.id || 'new'),
      field('name','Nimi','text',`maxlength="100" value="${escape(s.name)}"`) +
      numberField('minutes','Kestus minutites',5,1,s.minutes) +
      numberField('price','Hind eurodes',0,0.01,s.cents === undefined ? '' : s.cents/100) +
      checkbox('active','Teenust saab broneerida',s.active !== 0) + (rooms.length ? `<fieldset class="stack plain"><legend>Sobivad ruumid</legend>
        ${rooms.map(room => checkbox('room-' + room.id, escape(room.name) + (room.active ? '' : ' (suletud)'), serviceRooms.some(link => link.service === s.id && link.room === room.id))).join('')}
        <p class="muted booking-policy">Kui ruume pole valitud, ei piira ruumid seda teenust.</p></fieldset>` : ''), s.id ? 'Salvesta' : 'Lisa teenus');
    for (const s of [{}, ...services]) bind('service' + (s.id || 'new'),'service', v =>
      ({ id:s.id,name:v.name,minutes:Number(v.minutes),cents:amount(v.price),active:Boolean(v.active),rooms:rooms.filter(room => v['room-' + room.id]).map(room => room.id) }));
    const employeeForm = (e = {}) => form('staff' + (e.id || 'new'),
      field('name','Nimi','text',`maxlength="100" value="${escape(e.name)}"`) +
      (e.id ? checkbox('active','Aktiivne (saab broneerida ja töötaja saab sisse logida)',Boolean(e.active)) : ''), e.id ? 'Salvesta' : 'Lisa spetsialist');
    for (const e of [{}, ...employees]) bind('staff' + (e.id || 'new'),'employee', v =>
      ({ id:e.id,name:v.name,active:Boolean(v.active) }));
    bind('business-address', 'business-address', ({ address, phone, email, privacy }) => ({ address: address.trim(), phone: phone.trim(), email, privacy: privacy.trim() }));
    const roomForm = (room = {}) => form('room' + (room.id || 'new'), field('name', 'Nimi', 'text', `maxlength="100" value="${escape(room.name)}"`) +
      (room.id ? checkbox('active', 'Ruum on kasutusel', Boolean(room.active)) : ''), room.id ? 'Salvesta' : 'Lisa ruum');
    for (const room of [{}, ...rooms]) bind('room' + (room.id || 'new'), 'room', v => ({ id: room.id, name: v.name, active: room.id ? Boolean(v.active) : true }));
    content = `<div class="grid">${card('Ettevõtte andmed', form('business-address',
      `<label>Külastusaadress<input name="address" autocomplete="street-address" maxlength="250" value="${escape(catalog.business.address)}"></label>
      <p class="muted booking-policy">Aadress lisatakse kliendi kinnituskirja ja meeldetuletusse.</p>` +
      optionalField('phone', 'Telefon klientidele', 'tel', `maxlength="32" value="${escape(catalog.business.phone)}"`) +
      optionalField('email', 'E-post klientidele', 'email', `maxlength="254" value="${escape(catalog.business.email)}"`) +
      `<label>Andmekaitse lisainfo<textarea name="privacy" rows="5" maxlength="5000">${escape(catalog.business.privacy)}</textarea></label>
      <p class="muted booking-policy">Kirjuta siia, kes andmete eest vastutab ja kui kaua neid hoitakse. Tekst on avalik <a href="#privacy">andmekaitse lehel</a>.</p>`, 'Salvesta andmed'))}
      ${card('Ruumid', roomForm() + rooms.map(room => `<details><summary>${escape(room.name)}${room.active ? '' : ' · suletud'}</summary>${roomForm(room)}</details>`).join('') +
        '<p class="muted">Seo ruumid teenustega teenuse andmete all. Siis ei teki ühte ruumi kahte broneeringut korraga.</p>')}
      ${card('Teenused', serviceForm() + services.map(s =>
      `<details><summary>${escape(s.name)} · ${money(s.cents)}</summary>${serviceForm(s)}</details>`).join(''))}
      ${card('Spetsialistid', employeeForm() + employees.map(e =>
      `<details><summary>${escape(e.name)}</summary>${employeeForm(e)}</details>`).join(''))}
      ${employees.length && services.length ? card('Spetsialisti teenused', form('assignment', employeeSelect() +
      serviceSelect() + checkbox('remove','Eemalda seos'), 'Salvesta seos') +
      catalog.assignments.map(a => `<p class="muted">${escape(employees.find(e => e.id === a.employee)?.name)} · ${escape(services.find(s => s.id === a.service)?.name)}</p>`).join('')) : ''}
      ${employees.length ? card('Tööaeg', form('hours', employeeSelect() +
      select('weekday','Nädalapäev',calendarWeekdays.map((day,index)=>[(index + 1) % 7,day]),1) +
      field('start','Algus','time','value="09:00"') + field('end','Lõpp','time','value="17:00"') +
      checkbox('closed','Vaba päev'), 'Salvesta tööaeg') +
      '<details><summary>Vaata kõiki tööaegu</summary>' + table(['Spetsialist','Päev','Aeg'], hours.map(h => [escape(employees.find(e => e.id === h.employee)?.name),weekdays[h.weekday],time(h.start)+'–'+time(h.end)]), 'Tööaegu pole.') + '</details>') : ''}
      ${employees.length ? card('Töötaja konto', form('staff-account', employeeSelect() +
      field('email','E-post','email') + field('password','Parool','password','minlength="10" autocomplete="new-password"'), 'Loo konto') + accounts.map(account =>
        `<div class="service"><div><strong>${escape(account.email)}</strong><small>${escape(employees.find(e => e.id === account.employee)?.name)}</small></div>${resetButton(account.id)}</div>`).join('')) : ''}</div>`;
    if (employees.length && services.length) bind('assignment','assignment',v=>({employee:Number(v.employee),service:Number(v.service),remove:Boolean(v.remove)}));
    if (employees.length) {
      bind('hours','hours',v=>({employee:Number(v.employee),weekday:Number(v.weekday),start:minutes(v.start),end:minutes(v.end),closed:Boolean(v.closed)}));
      bind('staff-account','staff-account',v=>({...v,employee:Number(v.employee)}));
    }
  } else if (page === 'stock') {
    const productForm = (p = {}) => form('product' + (p.id || 'new'),
      field('name', 'Nimi', 'text', `maxlength="100" value="${escape(p.name)}"`) + `<label>Tarnija<select name="supplier">${options([['', 'Tarnija valimata'], ...names(suppliers)], p.supplierId ?? '')}</select></label>` +
      numberField('minimum', 'Miinimumkogus', 0, 1, p.minimum ?? '') + numberField('cost', 'Ostuhind', 0, 0.01, p.id ? p.cost / 100 : '') +
      numberField('price', 'Müügihind', 0, 0.01, p.id ? p.price / 100 : '') + (p.id ? checkbox('active', 'Toode on kasutusel', Boolean(p.active)) : ''), p.id ? 'Salvesta' : 'Lisa toode');
    for (const p of [{}, ...products]) bind('product' + (p.id || 'new'), 'product', v => ({ id: p.id, name: v.name, supplier: Number(v.supplier) || null,
      minimum: Number(v.minimum), cost: amount(v.cost), price: amount(v.price), active: p.id ? Boolean(v.active) : true }));
    const supplierForm = (item = {}) => form('supplier' + (item.id || 'new'), field('name', 'Nimi', 'text', `maxlength="100" value="${escape(item.name)}"`) +
      optionalField('contact', 'Kontaktisik', 'text', `maxlength="100" value="${escape(item.contact)}"`) + optionalField('email', 'E-post', 'email', `maxlength="254" value="${escape(item.email)}"`) +
      optionalField('phone', 'Telefon', 'tel', `maxlength="32" value="${escape(item.phone)}"`), item.id ? 'Salvesta' : 'Lisa tarnija');
    for (const item of [{}, ...suppliers]) bind('supplier' + (item.id || 'new'), 'supplier', v => ({ ...v, id: item.id }));
    const active = products.filter(p => p.active);
    content = card('Tooted', table(['Toode','Tarnija','Laos','Miinimum','Ostuhind','Müügihind','Kasum ühikult'], active.map(p => [
      escape(p.name),escape(p.supplierName ?? '—'),p.stock < p.minimum ? `<strong class="low">${p.stock} · madal laoseis</strong>` : p.stock,
      p.minimum,money(p.cost),money(p.price),money(p.price - p.cost)
    ]),'Tooteid pole.') + (products.length ? `<h3>Muuda tooteid</h3>${products.map(p => `<details><summary>${escape(p.name)}${p.active ? '' : ' · arhiivis'}</summary>${productForm(p)}</details>`).join('')}` : '')) +
      `<div class="grid">${card('Lisa toode', productForm())}
      ${active.length ? card('Registreeri laoliikumine', form('movement', select('product','Toode',names(active)) +
      select('type','Toiming',Object.entries(movementNames)) + numberField('quantity','Kogus (inventuuril loendatud kogus)'), 'Salvesta')) : ''}
      ${active.length && services.length ? card('Teenuse materjalikulu', '<p>Kui märgid kalendris külastuse toimunuks, väheneb laoseis siin määratud koguse võrra.</p>' +
        table(['Teenus','Toode','Kogus'], serviceProducts.map(link => [escape(services.find(x => x.id === link.service)?.name), escape(products.find(x => x.id === link.product)?.name), link.quantity]), 'Materjalikulu pole määratud.') +
        form('service-product', select('service','Teenus',names(services)) + select('product','Toode',names(active)) + numberField('quantity','Kogus ühe külastuse kohta (0 eemaldab)',0,1,1), 'Salvesta')) : ''}
      ${card('Tarnijad', supplierForm() + suppliers.map(item => `<details><summary>${escape(item.name)}</summary>${supplierForm(item)}</details>`).join(''))}</div>` +
      card('Laoliikumised', table(['Kuupäev','Toode','Toiming','Muutus','Summa'], movements.map(m =>
        [dateLabel(m.day),escape(m.name),movementNames[m.type],m.quantity > 0 ? '+' + m.quantity : m.quantity,m.cents ? money(m.cents) : '—']), 'Laoliikumisi pole.'));
    if (active.length && services.length) bind('service-product', 'service-product', v => ({ service: Number(v.service), product: Number(v.product), quantity: Number(v.quantity) }));
    if (active.length) bind('movement','movement',v=>({...v,product:Number(v.product),quantity:Number(v.quantity)}));
  } else if (page === 'clients') {
    const bookings = await api('bookings');
    if (version !== renderVersion) return;
    content = card('Kliendikaardid', clients.length ? clients.map(c =>
      `<details><summary>${escape(c.firstName ? c.firstName + ' ' + c.lastName : c.email)} · ${c.visits} kinnitatud aega${c.birthDate ? ` · Sünnikuupäev ${dateLabel(c.birthDate)}` : ''}</summary>
      <dl>
        <dt>E-post</dt><dd>${escape(c.email ?? '—')}</dd>
        <dt>Telefoninumber</dt><dd>${escape(c.phone ?? '—')}</dd>
        <dt>Sünnikuupäev</dt><dd>${c.birthDate ? dateLabel(c.birthDate) : '—'}</dd>
      </dl>
      <details><summary>Muuda kliendiandmeid</summary>
        ${form('edit-client-' + c.id, clientProfileFields(c, true), 'Salvesta kliendiandmed')}
      </details>
      ${form('regular-client-' + c.id, checkbox('regular', 'Püsiklient', c.regular), 'Salvesta püsikliendi staatus')}<div class="actions">${c.guest ? '' : resetButton(c.id)}
        <button type="button" class="secondary" data-delete-client="${c.id}">Kustuta kliendi andmed</button></div>${table(['Aeg','Teenus','Olek'],
        bookings.filter(b=>b.client === c.id).map(b=>[dateLabel(b.day)+' '+time(b.start),escape(b.serviceName),b.status === 'cancelled' ? 'Tühistatud' : 'Kinnitatud']), 'Broneeringuid pole.')}</details>`).join('') : '<p>Kliendikontosid veel pole.</p>');
    for (const client of clients) {
      bind('edit-client-' + client.id, 'edit-client', values => ({ ...values, id: client.id }));
      bind('regular-client-' + client.id, 'regular-client', values => ({ id: client.id, regular: Boolean(values.regular) }));
    }
  } else {
    const bookings = await api('bookings');
    if (version !== renderVersion) return;
    const monthName = month => calendarMonthLabel.format(calendarDate(`${month}-01`));
    const sum = (items, key = 'cents') => items.reduce((total, item) => total + (item[key] ?? 0), 0);
    const periods = [...new Set([catalog.today, ...[...bookings, ...expenses, ...movements, ...payments].map(item => item.day)].map(day => day.slice(0, 7)))].sort().reverse();
    const report = month => {
      const within = items => items.filter(item => item.day.startsWith(month));
      const visits = within(bookings).filter(b => b.status === 'confirmed');
      const sales = within(movements).filter(m => m.type === 'sale');
      const paid = within(payments);
      const purchases = within(movements).filter(m => m.type === 'purchase');
      const costs = sum(within(expenses)) + sum(purchases);
      return { visits, sales, paid, used: within(movements).filter(m => m.type === 'consumption'), costs, balance: sum(paid) + sum(sales) - costs };
    };
    const bookingById = new Map(bookings.map(b => [b.id, b]));
    const group = (month, key) => {
      const { visits, paid } = report(month);
      const rows = new Map();
      const row = name => { if (!rows.has(name)) rows.set(name, { visits: 0, noshow: 0, cents: 0 }); return rows.get(name); };
      for (const b of visits) { row(b[key]).visits++; if (b.visit === 'noshow') row(b[key]).noshow++; }
      for (const p of paid) row(bookingById.get(p.booking)[key]).cents += p.cents;
      return [...rows].sort((a, b) => b[1].cents - a[1].cents).map(([name, x]) => [escape(name), x.visits, x.noshow, money(x.cents)]);
    };
    const details = month => {
      const { sales, used, paid } = report(month);
      const products = new Map();
      for (const m of [...sales, ...used]) {
        const x = products.get(m.name) ?? { sold: 0, used: 0, cents: 0, cost: 0 };
        x[m.type === 'sale' ? 'sold' : 'used'] -= m.quantity;
        x.cents += m.cents; x.cost += m.cost ?? 0;
        products.set(m.name, x);
      }
      return `<div class="grid"><div><h3>Teenused</h3>${table(['Teenus','Aegu','Ei ilmunud','Laekunud'], group(month, 'serviceName'), 'Andmeid pole.')}</div>
        <div><h3>Spetsialistid</h3>${table(['Spetsialist','Aegu','Ei ilmunud','Laekunud'], group(month, 'employeeName'), 'Andmeid pole.')}</div>
        <div><h3>Makseviisid</h3>${table(['Makseviis','Laekunud'], Object.entries(methodNames).map(([method, name]) => [name, sum(paid.filter(p => p.method === method))]).filter(x => x[1]).map(([name, cents]) => [name, money(cents)]), 'Makseid pole.')}</div>
        <div><h3>Tooted</h3>${table(['Toode','Müüdud','Teenustes kulunud','Müük','Omahind','Tulemus'], [...products].map(([name, x]) => [escape(name), x.sold, x.used, money(x.cents), money(x.cost), money(x.cents - x.cost)]), 'Müüki ega kulu pole.')}</div></div>`;
    };
    content = card('Kuude ülevaade', table(['Kuu','Kinnitatud ajad','Laekunud teenustest','Tootemüük','Kulud ja laoostud','Vahe'], periods.map(month => {
        const x = report(month);
        return [monthName(month), x.visits.length, money(sum(x.paid)), money(sum(x.sales)), money(x.costs), money(x.balance)];
      }), 'Andmeid pole.') + '<p class="muted">Teenuste tulu arvestatakse makse registreerimise päeval, ettemaksud kaasa arvatud.</p><button type="button" class="secondary" id="report-csv">Laadi tabel alla (CSV)</button>') +
      card('Kuu lähemalt', select('report-month', 'Kuu', periods.map(month => [month, monthName(month)])) + `<div id="report-details">${details(periods[0])}</div>`) + `<div class="grid">${card('Lisa kulu',form('expense',
      field('name','Kirjeldus') + numberField('price','Summa eurodes',0.01,0.01) + dateField('day', 'Kuupäev', { value: catalog.today }), 'Salvesta kulu'))}
      ${card('Muud kulud',table(['Kuupäev','Kirjeldus','Summa'],expenses.map(e=>[dateLabel(e.day),escape(e.name),money(e.cents)]),'Kulusid pole.'))}</div>`;
    after = () => {
      view.querySelector('[name="report-month"]').addEventListener('change', event => { document.querySelector('#report-details').innerHTML = details(event.target.value); });
      document.querySelector('#report-csv').addEventListener('click', () => {
        const euros = cents => (cents / 100).toFixed(2).replace('.', ',');
        const rows = [['Kuu','Kinnitatud ajad','Laekunud teenustest','Tootemüük','Kulud ja laoostud','Vahe'], ...periods.map(month => {
          const x = report(month);
          return [month, x.visits.length, euros(sum(x.paid)), euros(sum(x.sales)), euros(x.costs), euros(x.balance)];
        })];
        download('ajora-aruanne.csv', '\ufeff' + rows.map(row => row.join(';')).join('\r\n'), 'text/csv;charset=utf-8');
      });
    };
    bind('expense','expense',v=>({...v,cents:amount(v.price)}));
  }
  view.innerHTML = intro(escape(catalog.business.name), { manage:'Teenused ja meeskond',stock:'Ladu',clients:'Kliendid',reports:'Aruanded' }[page]) + content;
  for (const [id, route, convert] of forms) wire(id, v => refresh(route, convert(v), 'Salvestatud.'));
  after();
  for (const trigger of view.querySelectorAll('[data-reset-user]')) trigger.addEventListener('click', async () => {
    trigger.disabled = true;
    try {
      const { link } = await api('reset-link', { user: Number(trigger.dataset.resetUser) });
      const box = document.createElement('label');
      box.innerHTML = `Link kehtib 24 tundi ja ühe korra. Saada see ainult konto omanikule.<input type="url" readonly value="${escape(new URL(link, location.origin))}">`;
      trigger.replaceWith(box);
      box.querySelector('input').select();
    } catch (error) { trigger.disabled = false; message(error.message, true); }
  });
  for (const trigger of view.querySelectorAll('[data-delete-client]')) trigger.addEventListener('click', async () => {
    if (!confirm('Kas kustutad selle kliendi isikuandmed ja konto? Seda ei saa tagasi võtta. Broneeringud jäävad arvestusse ilma nimeta.')) return;
    trigger.disabled = true;
    try { await refresh('delete-client', { id: Number(trigger.dataset.deleteClient) }, 'Kliendi andmed on kustutatud.'); }
    catch (error) { trigger.disabled = false; message(error.message, true); }
  });
}

async function show(page = location.hash.slice(1), feedback = '') {
  const version = ++renderVersion;
  const allowed = { account:'Konto' };
  if (catalog.business) allowed.book = 'Broneeri';
  if (catalog.user) {
    delete allowed.account;
    allowed.bookings = catalog.user.role === 'client' ? 'Minu ajad' : 'Kalender';
    if (catalog.user.role === 'client') allowed.profile = 'Minu andmed';
    else allowed.calendarSettings = 'Kalendriseaded';
    if (catalog.user.role === 'owner') Object.assign(allowed,{manage:'Haldus',clients:'Kliendid',stock:catalog.lowStock ? `Ladu (${catalog.lowStock})` : 'Ladu',reports:'Aruanded'});
    if (catalog.user.role !== 'client') allowed.settings = 'Minu konto';
  }
  const hidden = catalog.business ? { privacy: privacyPage, ...(catalog.user ? {} : { forgot: forgotPage }) } : {};
  const resetToken = page.match(/^reset=([a-f0-9]{64})$/)?.[1];
  const guestToken = page.match(/^guest=([a-f0-9]{64})$/)?.[1];
  currentPage = guestToken ? 'guest' : resetToken ? 'reset' : Object.hasOwn(hidden, page) ? page : Object.hasOwn(allowed,page) ? page : catalog.user && catalog.user.role !== 'client' ? 'bookings' : catalog.business ? 'book' : 'account';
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
    if (resetToken) resetPage(resetToken);
    else if (Object.hasOwn(hidden, currentPage)) hidden[currentPage]();
    else if (currentPage === 'settings') accountSettingsPage();
    else if (currentPage === 'account') authPage();
    else if (currentPage === 'book') bookingPage();
    else {
      view.innerHTML = '<p>Laen andmeid…</p>';
      if (guestToken) await guestBookingPage(guestToken, version);
      else if (currentPage === 'bookings') await bookingList(version);
      else if (currentPage === 'profile') await clientProfilePage(version);
      else if (currentPage === 'calendarSettings') await calendarSettings(version);
      else await manage(currentPage, version);
    }
  } catch (error) {
    if (version === renderVersion) { view.innerHTML = ''; message(error.message, true); }
  }
}
try {
  catalog = await api('catalog');
  slug = catalog.business?.slug ?? slug;
  addEventListener('hashchange', () => show());
  await show();
} catch (error) { view.innerHTML = ''; message(error.message, true); }
