// Kliendi vaated: broneerimine sammudena, külalise broneering ja „Minu ajad“.
import { app, api, area, ask, contactLines, dateLabel, download, duration, esc, field, formEnd, icon, initials, longDate, money, onClick, onSubmit, openSheet, options, pageHead, refresh, time, toast, tone } from './core.js';
import { timePicker } from './time-picker.js';

const draft = { service: null, employee: 0, slot: null, contact: {} };
const steps = ['Teenus', 'Aeg', 'Andmed'];

function businessHead() {
  const { business, logo } = app.catalog;
  return `<section class="studio">${logo ? `<img src="/logo?company=${encodeURIComponent(business.slug)}&v=${logo}" alt="">` : ''}
    <div><h1 tabindex="-1">${esc(business.name)}</h1><div class="contacts">${contactLines()}</div></div></section>`;
}
export function bookingPage(view) {
  const { services, employees, assignments, user } = app.catalog;
  const able = service => employees.filter(employee => assignments.some(a => a.employee === employee.id && a.service === service));
  const bookable = services.filter(service => able(service.id).length);
  if (!bookable.some(service => service.id === draft.service)) Object.assign(draft, { service: null, employee: 0, slot: null });
  let step = draft.service ? 2 : 1;

  function draw(focus = true) {
    const service = bookable.find(item => item.id === draft.service);
    view.innerHTML = businessHead() + (bookable.length ? `<ol class="steps">${steps.map((name, index) => {
      const number = index + 1;
      return `<li${number === step ? ' aria-current="step"' : ''}>${number < step ? `<button type="button" data-step="${number}">${icon('check')}${name}</button>` : `<span>${number}. ${name}</span>`}</li>`;
    }).join('')}</ol><div id="step"></div>` : '<p class="empty">Siin ei saa veel aegu broneerida. Vaata varsti uuesti.</p>');
    if (!bookable.length) return;
    onClick(view, '[data-step]', button => { step = Number(button.dataset.step); draw(); });
    const box = view.querySelector('#step');
    [serviceStep, timeStep, detailsStep][step - 1](box, service);
    if (focus) { const heading = box.querySelector('h2'); heading?.focus({ preventScroll: true }); if (view.getBoundingClientRect().top < 0) view.scrollIntoView(); }
  }
  function serviceStep(box) {
    const groups = Map.groupBy(bookable, service => service.category);
    box.innerHTML = `<h2 tabindex="-1">Mida soovid broneerida?</h2>${[...groups].sort((a, b) => a[0].localeCompare(b[0], 'et')).map(([category, items]) => `
      ${category ? `<h3>${esc(category)}</h3>` : groups.size > 1 ? '<h3>Muud teenused</h3>' : ''}<div class="service-list">${items.map(service => `
      <button type="button" class="service-row" data-service="${service.id}"><span><strong>${esc(service.name)}</strong>${service.description ? `<span class="muted">${esc(service.description)}</span>` : ''}<small>${duration(service.minutes)}</small></span><b>${money(service.cents)}</b></button>`).join('')}</div>`).join('')}`;
    onClick(box, '[data-service]', button => {
      const id = Number(button.dataset.service);
      if (id !== draft.service) Object.assign(draft, { service: id, slot: null, employee: able(id).some(e => e.id === draft.employee) ? draft.employee : 0 });
      step = 2;
      draw();
    });
  }
  function timeStep(box, service) {
    const people = able(service.id);
    if (people.length === 1) draft.employee = people[0].id;
    box.innerHTML = `<h2 tabindex="-1">Millal sulle sobib?</h2><p class="chosen">${esc(service.name)}, ${duration(service.minutes)}, ${money(service.cents)}</p>
      <div class="people" role="group" aria-label="Spetsialist">${people.length > 1 ? `<button type="button" class="person" data-person="0" aria-pressed="${draft.employee === 0}"><span class="avatar any">${icon('clients')}</span><span>Kõik<small>Kõige rohkem aegu</small></span></button>` : ''}
      ${people.map(person => `<button type="button" class="person" data-person="${person.id}" aria-pressed="${draft.employee === person.id}"><span class="avatar ${tone(person.id)}">${esc(initials(person.name))}</span><span>${esc(person.name)}${person.title ? `<small>${esc(person.title)}</small>` : ''}</span></button>`).join('')}</div>
      <div id="picker"></div>`;
    onClick(box, '[data-person]', button => { draft.employee = Number(button.dataset.person); draft.slot = null; draw(false); view.querySelector(`[data-person="${draft.employee}"]`)?.focus(); });
    timePicker(box.querySelector('#picker'), {
      day: draft.slot?.day ?? '',
      load: from => api('availability', null, { service: service.id, from, ...(draft.employee ? { employee: draft.employee } : {}) }),
      onPick: slot => { if (!slot) return; draft.slot = slot; step = 3; draw(); }
    });
  }
  function detailsStep(box, service) {
    const { day, start, employees: free } = draft.slot;
    const person = employees.find(employee => employee.id === (draft.employee || free[0]));
    const summary = `<dl class="summary"><div><dt>Teenus</dt><dd>${esc(service.name)}</dd></div><div><dt>Aeg</dt><dd>${longDate(day)}<br>${time(start)}–${time(start + service.minutes)}</dd></div>
      <div><dt>Spetsialist</dt><dd>${esc(person.name)}</dd></div><div><dt>Hind</dt><dd>${money(service.cents)}</dd></div></dl>`;
    if (user && user.role !== 'client') {
      box.innerHTML = `<h2 tabindex="-1">Broneeringu kinnitamine</h2>${summary}<p>Siin sisestab klient oma andmed ja kinnitab aja. Sina oled sisse logitud meeskonnana, seega lisa broneering <a href="#calendar">kalendrist</a>.</p>`;
      return;
    }
    const contact = draft.contact;
    box.innerHTML = `<h2 tabindex="-1">${user ? 'Kontrolli ja kinnita' : 'Kellele aja broneerime?'}</h2><div class="split"><form class="stack">
      ${user ? `<label class="field"><span>Korda iga nädal</span><select name="repeats">${options([[1, 'Ei korda'], ...Array.from({ length: 11 }, (_, i) => [i + 2, `${i + 2} nädalat järjest`])])}</select></label>` : `
      <div class="pair">${field('firstName', 'Eesnimi', contact.firstName, { attrs: 'autocomplete="given-name" maxlength="100"' })}${field('lastName', 'Perekonnanimi', contact.lastName, { attrs: 'autocomplete="family-name" maxlength="100"' })}</div>
      ${field('phone', 'Telefon', contact.phone, { type: 'tel', attrs: 'autocomplete="tel" maxlength="32"' })}
      ${field('email', 'E-post', contact.email, { type: 'email', attrs: 'autocomplete="email" maxlength="254"' })}`}
      ${area('note', 'Märkus spetsialistile', contact.note, { rows: 2 })}
      ${formEnd('Kinnita broneering')}
      <p class="muted">Aega saad muuta või tühistada kuni 24 tundi enne algust. <a href="#privacy">Kuidas sinu andmeid kasutatakse?</a></p>
      ${user ? '' : '<p class="muted">Käid tihti? <a href="#account">Logi sisse või loo konto</a>, siis ei pea andmeid iga kord sisestama.</p>'}</form>${summary}</div>`;
    const form = box.querySelector('form');
    form.addEventListener('input', () => { draft.contact = Object.fromEntries(new FormData(form)); });
    onSubmit(form, async values => {
      const selection = { service: service.id, employee: person.id, day, start, note: values.note.trim() };
      try {
        if (user) {
          const { count: total } = await api('bookings', { ...selection, repeats: Number(values.repeats) });
          Object.assign(draft, { service: null, employee: 0, slot: null, contact: {} });
          location.hash = 'bookings';
          toast(total === 1 ? 'Broneering on kinnitatud.' : `Kinnitatud on ${total} broneeringut.`);
        } else {
          const { firstName, lastName, email, phone } = values;
          const { link } = await api('guest-book', { ...selection, contact: { firstName, lastName, email, phone } });
          Object.assign(draft, { service: null, employee: 0, slot: null, contact: {} });
          history.pushState(null, '', link);
          await app.render();
        }
      } catch (error) {
        if (error.status !== 409 || !error.message.toLowerCase().includes('pole vaba')) throw error;
        draft.slot = { ...draft.slot };
        step = 2;
        draw();
        toast('Keegi jõudis selle aja just broneerida. Vali uus aeg, sinu andmed jäid alles.', true);
      }
    });
  }
  draw(false);
}

// Kalendrifail telefoni või arvuti kalendri jaoks.
function saveToCalendar(booking) {
  const stamp = date => date.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const start = new Date(booking.startsAt);
  const clean = text => String(text).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
  const { business } = app.catalog;
  download('broneering.ics', ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AJORA//ET', 'BEGIN:VEVENT', `UID:${stamp(start)}-${booking.employeeName.length}-${business.slug}@ajora`, `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(+start + (booking.end - booking.start) * 60000))}`, `SUMMARY:${clean(`${booking.serviceName}, ${business.name}`)}`,
    ...(business.address ? [`LOCATION:${clean(business.address)}`] : []), 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n'), 'text/calendar;charset=utf-8');
}
function moveSheet(booking, load, save) {
  const sheet = openSheet('Muuda aega', `<p>Praegu: ${longDate(booking.day)} kell ${time(booking.start)}</p><div id="picker"></div><form>${formEnd('Salvesta uus aeg')}</form>`);
  const submit = sheet.querySelector('button[type="submit"]');
  let slot = null;
  const picker = timePicker(sheet.querySelector('#picker'), { load, onPick: value => { slot = value; submit.disabled = !value; submit.textContent = value ? `Salvesta: ${dateLabel(value.day)} kell ${time(value.start)}` : 'Vali uus aeg'; } });
  submit.disabled = true;
  submit.textContent = 'Vali uus aeg';
  onSubmit(sheet.querySelector('form'), async () => {
    try { await save(slot); }
    catch (error) { await picker.reload(); throw error; }
    sheet.close();
  });
}
const bookingFacts = b => `<p class="visit-time">${longDate(b.day)}<br><b>${time(b.start)}–${time(b.end)}</b></p><p><strong>${esc(b.serviceName)}</strong><br>${esc(b.employeeName)}, ${money(b.cents)}</p>`;

export async function guestPage(view, token, current) {
  const call = (action, data) => api('guest-booking', { token, action, ...data });
  let b;
  try { b = await call('view'); }
  catch (error) {
    if (!current()) return;
    view.innerHTML = `${pageHead('Broneeringut ei leitud')}<p>${esc(error.message)}</p><a class="button" href="/?company=${encodeURIComponent(app.slug)}#book">Broneeri uus aeg</a>`;
    return;
  }
  if (!current()) return;
  const cancelled = b.status === 'cancelled';
  view.innerHTML = `<section class="ticket">${cancelled ? '' : `<span class="ticket-mark">${icon('check')}</span>`}<h1 tabindex="-1">${cancelled ? 'Broneering on tühistatud' : 'Sinu aeg on kinnitatud'}</h1>
    ${bookingFacts(b)}<p class="contacts">${contactLines()}</p>
    ${cancelled ? '<a class="button" href="#book">Broneeri uus aeg</a>' : `<div class="form-actions"><button type="button" id="save-calendar">Lisa oma kalendrisse</button>
      ${b.canChange ? '<button type="button" class="secondary" id="move">Muuda aega</button><button type="button" class="quiet" id="cancel">Tühista</button>' : ''}</div>
      ${b.canChange ? '' : `<p class="muted">${b.paid ? 'Tasutud broneeringu muutmiseks võta meiega ühendust.' : 'Algus on vähem kui 24 tunni pärast. Muutmiseks võta meiega ühendust.'}</p>`}
      <div class="keep"><h2>Salvesta see link</h2><p>Lingi kaudu saad broneeringut hiljem muuta. Ära jaga seda teistega.</p><button type="button" class="secondary" id="copy">Kopeeri link</button></div>`}</section>`;
  onClick(view, '#save-calendar', () => saveToCalendar(b));
  onClick(view, '#copy', async () => { await navigator.clipboard.writeText(location.href); toast('Link on kopeeritud.'); });
  onClick(view, '#cancel', async () => {
    if (!await ask('Kas tühistad broneeringu?', `${longDate(b.day)} kell ${time(b.start)}. Aeg läheb teistele vabaks.`, 'Tühista broneering')) return;
    await call('cancel');
    await app.render();
    toast('Broneering on tühistatud.');
  });
  onClick(view, '#move', () => moveSheet(b, from => call('availability', { from }), async slot => {
    await call('move', { day: slot.day, start: slot.start });
    await app.render();
    toast('Uus aeg on salvestatud.');
  }));
}

export async function myBookingsPage(view, current) {
  const items = await api('bookings');
  if (!current()) return;
  const now = Date.now();
  const upcoming = items.filter(b => b.status === 'confirmed' && !b.visit && Date.parse(b.startsAt) > now).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const past = items.filter(b => !upcoming.includes(b));
  view.innerHTML = pageHead('Minu ajad', '<a class="button" href="#book">Broneeri aeg</a>') + (upcoming.length ? `<div class="visits">${upcoming.map(b => `<article class="visit ${tone(b.employee)}">${bookingFacts(b)}
      <div class="form-actions"><button type="button" class="secondary" data-ics="${b.id}">Lisa kalendrisse</button>${b.canChange ? `<button type="button" class="secondary" data-move="${b.id}">Muuda aega</button><button type="button" class="quiet" data-cancel="${b.id}">Tühista</button>` : '<span class="muted">Muutmiseks võta meiega ühendust.</span>'}</div></article>`).join('')}</div>`
    : '<p class="empty">Sul pole ühtegi tulevast aega.</p>') + (past.length ? `<h2>Varasemad</h2><ul class="rows">${past.map(b => `<li><span><strong>${esc(b.serviceName)}</strong><small>${dateLabel(b.day)} kell ${time(b.start)}, ${esc(b.employeeName)}${b.status === 'cancelled' ? ', tühistatud' : ''}</small></span><button type="button" class="secondary" data-again="${b.id}">Broneeri uuesti</button></li>`).join('')}</ul>` : '');
  const find = button => items.find(b => b.id === Number(Object.values(button.dataset)[0]));
  onClick(view, '[data-ics]', button => saveToCalendar(find(button)));
  onClick(view, '[data-again]', button => { const b = find(button); Object.assign(draft, { service: b.service, employee: b.employee, slot: null }); location.hash = 'book'; });
  onClick(view, '[data-cancel]', async button => {
    const b = find(button);
    if (!await ask('Kas tühistad broneeringu?', `${b.serviceName}, ${longDate(b.day)} kell ${time(b.start)}.`, 'Tühista broneering')) return;
    await api('booking-action', { id: b.id, action: 'cancel' });
    await refresh('Broneering on tühistatud.');
  });
  onClick(view, '[data-move]', button => {
    const b = find(button);
    moveSheet(b, from => api('availability', null, { service: b.service, employee: b.employee, booking: b.id, from }), async slot => {
      await api('booking-action', { id: b.id, action: 'move', day: slot.day, start: slot.start });
      await refresh('Uus aeg on salvestatud.');
    });
  });
}
export { moveSheet };
