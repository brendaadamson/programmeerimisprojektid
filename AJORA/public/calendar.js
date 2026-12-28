// Meeskonna vaated: „Täna“, kalender, broneeringu detailid ja uus broneering.
import { nextBirthday, app, api, addonOffer, avatar, offer, byCategory, check, checkedIds, price, addCalendarDays, area, ask, calendarDate, count, dateField, dateLabel, dateValue, duration, esc, euros, field, formEnd, icon, longDate, methodNames, mondayOf, money, monthName, mountDates, onClick, onSubmit, openSheet, options, pageHead, refresh, select, time, toast, toCents, tone, weekOrder, weekdays } from './core.js';
import { timePicker } from './time-picker.js';
import { moveSheet } from './booking.js';
import { draggable } from './drag.js';
import { ageOn, bindBirthday, birthdayFields, birthdaySheet, dayWord } from './clients.js';

// people: kelle kalendrid on kõrvuti, valimise järjekorras. Tühi tähendab kogu meeskonda.
const view = { mode: 'day', day: '', people: null };
const peopleKey = () => `ajora-kalender-${app.slug}`;
function savedPeople() { try { const list = JSON.parse(localStorage.getItem(peopleKey())); return Array.isArray(list) ? list : []; } catch { return []; } }
function savePeople() { try { localStorage.setItem(peopleKey(), JSON.stringify(view.people)); } catch { /* Valik kehtib siis kuni lehe sulgemiseni. */ } }
const clientOf = b => b.clientName || b.clientEmail || 'Nimeta klient';
const isOwner = () => app.catalog.user.role === 'owner';
const nowMinutes = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Tallinn', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts().map(x => [x.type, x.value])); return Number(p.hour) * 60 + Number(p.minute); };
const byTime = (a, b) => a.day.localeCompare(b.day) || a.start - b.start;
function state(b) {
  if (b.status === 'cancelled') return ['Tühistatud', 'off'];
  if (b.visit === 'noshow') return ['Ei ilmunud', 'bad'];
  if (!b.priced) return ['Hind määramata', 'warn'];
  if (b.paid) return ['Tasutud', 'good'];
  if (b.visit === 'done') return ['Tasumata', 'warn'];
  return b.paidCents ? ['Ettemaks tasutud', 'good'] : null;
}
// Sünnipäevad ühel päeval: üks kirje kliendi kohta, rows on tema teenindajad.
const birthdaysOn = (list, day) => [...Map.groupBy(list.filter(b => day >= b.birthDate && nextBirthday(b.birthDate, day) === day), b => b.client).values()];
const badge = b => { const s = state(b); return s ? `<span class="badge ${s[1]}">${s[0]}</span>` : ''; };

export async function todayPage(root, current) {
  const { catalog } = app;
  const [items, totals, birthdays, setup] = await Promise.all([api('bookings'), api('today'), api('birthdays'), isOwner() ? api('manage') : null]);
  if (!current()) return;
  const now = nowMinutes(), today = catalog.today;
  const active = items.filter(b => b.status === 'confirmed').sort(byTime);
  const list = active.filter(b => b.day === today);
  const next = list.find(b => !b.visit && b.end > now);
  const open = active.filter(b => !b.visit && (b.day < today || (b.day === today && b.end <= now))).reverse();
  const unpaid = active.filter(b => b.visit === 'done' && !b.paid).reverse();
  const soon = Array.from({ length: 8 }, (_, index) => addCalendarDays(today, index)).flatMap(day => birthdaysOn(birthdays, day).map(rows => ({ day, rows })));
  const missing = setup ? [[!setup.services.length, 'Lisa esimene teenus', 'settings/services'], [!setup.employees.length, 'Lisa inimene, kes teenuseid teeb', 'settings/team'],
    [setup.employees.length > 0 && !setup.hours.length, 'Määra tööajad', 'settings/team'], [setup.services.length > 0 && setup.employees.length > 0 && !catalog.assignments.length, 'Vali, kes milliseid teenuseid teeb', 'settings/services'],
    [!catalog.business.phone && !catalog.business.email, 'Lisa klientidele kontaktandmed', 'settings/company']].filter(item => item[0]) : [];
  const row = b => `<li><button type="button" class="agenda-row ${tone(b.employee)}${b === next ? ' next' : ''}${b.visit || b.end <= now && b.day === today ? ' past' : ''}" data-booking="${b.id}">
    <span class="agenda-time"><b>${time(b.start)}</b><small>${time(b.end)}</small></span><span class="agenda-main"><strong>${esc(clientOf(b))}</strong><small>${esc(b.serviceName)}${isOwner() ? `, ${esc(b.employeeName)}` : ''}${b.roomName ? `, ${esc(b.roomName)}` : ''}</small></span>${b === next ? `<span class="badge brand">${b.start <= now ? 'Praegu' : 'Järgmine'}</span>` : badge(b)}</button></li>`;
  const attention = (title, group, note) => group.length ? `<section class="panel"><h2>${title}</h2><p class="muted">${note}</p><ul class="rows">${group.slice(0, 5).map(b => `<li><button type="button" class="row-button" data-booking="${b.id}"><span><strong>${esc(clientOf(b))}</strong><small>${dateLabel(b.day)} kell ${time(b.start)}, ${esc(b.serviceName)}</small></span>${b.visit ? `<b>${b.priced ? money(b.cents - b.paidCents) : "Hind puudu"}</b>` : icon('next')}</button></li>`).join('')}</ul>${group.length > 5 ? `<p class="muted">Ja veel ${group.length - 5}.</p>` : ''}</section>` : '';
  root.innerHTML = pageHead(longDate(today), `<button type="button" id="new">${icon('plus')}Uus broneering</button>`) + `<div class="today">
    <div>${missing.length ? `<section class="panel setup"><h2>Tee AJORA kasutusvalmis</h2><ul class="rows">${missing.map(([, text, link]) => `<li><a class="row-button" href="#${link}"><span>${text}</span>${icon('next')}</a></li>`).join('')}</ul></section>` : ''}
      ${list.length ? `<ul class="agenda">${list.map(row).join('')}</ul>` : '<p class="empty">Täna pole ühtegi broneeringut.</p>'}</div>
    <aside><dl class="figures"><div><dt>Aegu täna</dt><dd>${list.length}</dd></div><div><dt>Täna laekunud</dt><dd>${money(totals.paid + totals.sales)}</dd></div></dl>
      ${soon.length ? `<section class="panel birthdays"><h2>${icon('cake')}Püsiklientide sünnipäevad</h2><ul class="rows">${soon.map(({ day, rows }, index) => `<li><button type="button" class="row-button" data-birthday="${index}"><span><strong>${esc(rows[0].name)}</strong><small>saab ${ageOn(rows[0].birthDate, day)}${isOwner() ? `, ${rows.map(r => esc(r.employeeName.split(' ')[0])).join(', ')}` : ''}</small></span><b class="when${day === today ? ' is-today' : ''}">${dayWord(day)}</b></button></li>`).join('')}</ul></section>` : ''}
      ${catalog.lowStock ? `<a class="note warn" href="#stock">${count(catalog.lowStock, 'toode on', 'toodet on')} otsa saamas. Vaata ladu.</a>` : ''}
      ${attention('Märgi, kas klient käis', open, 'Siis on laoseis ja aruanded õiged.')}${attention('Maksmata külastused', unpaid, 'Klient käis, makset pole veel lisatud.')}</aside></div>`;
  onClick(root, '#new', () => newBooking({}));
  onClick(root, '[data-birthday]', button => { const { rows, day } = soon[Number(button.dataset.birthday)]; birthdaySheet(rows, day); });
  onClick(root, '[data-booking]', button => bookingSheet(items.find(b => b.id === Number(button.dataset.booking))));
}

export async function calendarPage(root, current) {
  const { catalog } = app;
  view.day ||= catalog.today;
  const [items, birthdays, schedule] = await Promise.all([api('bookings'), api('birthdays'), api('calendar-settings')]);
  if (!current()) return;
  const people = isOwner() ? catalog.employees : catalog.employees.filter(e => e.id === catalog.user.employee);
  view.people = (view.people ?? savedPeople()).filter(id => people.some(e => e.id === id));
  const picked = id => !view.people.length || view.people.includes(id);
  const shown = items.filter(b => picked(b.employee)).sort(byTime);
  const active = shown.filter(b => b.status === 'confirmed');
  const birthdayRows = (day, person = 0) => birthdaysOn(birthdays.filter(b => person ? b.employee === person : picked(b.employee)), day);
  const birthdayChip = (rows, day) => `<button type="button" class="birthday ${tone(rows[0].employee)}" data-birthday="${rows[0].client}" data-birthday-day="${day}" aria-label="Sünnipäev: ${esc(rows[0].name)}" title="${esc(rows[0].name)}, püsiklient: ${rows.map(r => esc(r.employeeName)).join(', ')}">${icon('cake')}<span>${esc(rows[0].name)}</span></button>`;

  // Millal on inimene end sel päeval tööle märkinud: { ranges, pause } või { ranges: [], label } vaba päeva puhul.
  const team = view.people.length ? view.people.map(id => people.find(e => e.id === id)) : people;
  const solo = team.length === 1 ? team[0].id : 0;
  function workday(person, day) {
    const e = schedule.employees.find(item => item.id === person);
    if (!e) return { ranges: [], label: '' };
    const inside = x => day >= x.firstDay && day <= x.lastDay;
    if (e.timeOff.some(inside)) return { ranges: [], label: 'Puhkus' };
    if (schedule.closures.some(inside)) return { ranges: [], label: 'Suletud' };
    const extra = day === schedule.today ? e.openings : [];
    const holiday = schedule.holidays.find(x => x.day === day);
    const weekday = calendarDate(day).getUTCDay(), hours = holiday ? null : e.hours.find(h => h.weekday === weekday);
    const ranges = [...(hours ? [hours] : []), ...extra].sort((a, b) => a.start - b.start);
    return ranges.length ? { ranges, pause: hours && e.breaks.find(x => x.weekday === weekday) } : { ranges, label: holiday?.name ?? 'Vaba päev' };
  }
  const hoursText = work => work.ranges.length ? work.ranges.map(x => `${time(x.start)}–${time(x.end)}`).join(', ') : work.label;
  const workingOn = day => team.map(e => ({ e, work: workday(e.id, day) })).filter(x => x.work.ranges.length);
  // Päise tekst: ühe inimese tööaeg või kõigi tööl olijate ajad.
  function workHead(day, person) {
    if (person) { const work = workday(person, day); return `<small class="work-hours${work.ranges.length ? '' : ' off'}">${esc(hoursText(work))}</small>`; }
    const working = workingOn(day);
    return `<span class="work-team">${working.map(({ e, work }) => `<small title="${esc(e.name)}"><i class="dot ${tone(e.id)}"></i>${esc(e.name.split(' ')[0])} ${hoursText(work)}</small>`).join('') || '<small class="off">Keegi pole tööl</small>'}</span>`;
  }
  const roomNames = person => { const own = schedule.employees.find(e => e.id === person)?.rooms ?? []; const names = schedule.rooms.filter(r => own.includes(r.id)).map(r => esc(r.name)); return names.length ? `<small class="muted room-name">${names.join(', ')}</small>` : ''; };
  async function drop(id, { day, person, start }) {
    const b = items.find(item => item.id === id), before = { day: b.day, start: b.start, employee: b.employee };
    const target = { day, start, employee: person || b.employee };
    if (Object.keys(target).every(name => target[name] === before[name])) return;
    const change = values => api('booking-action', { id, action: 'move', ...values });
    try { await change(target); }
    catch (error) { toast(error.message === 'See aeg pole vaba.' ? 'Sinna ei saa tõsta: aeg või ruum on juba hõivatud.' : error.message, true); return; }
    await app.render();
    toast(`${clientOf(b)}: ${longDate(day)} kell ${time(start)}.`, false, { name: 'Võta tagasi', run: async () => { await change(before); await app.render(); toast('Aeg on tagasi endises kohas.'); } });
  }
  function draw() {
    const monday = mondayOf(view.day);
    const title = view.mode === 'day' ? longDate(view.day) : view.mode === 'week' ? `${dateLabel(monday).slice(0, 6)}–${dateLabel(addCalendarDays(monday, 6))}` : monthName(view.day);
    root.innerHTML = pageHead('Kalender', `<button type="button" id="new">${icon('plus')}Uus broneering</button>`) + `<div class="calendar-bar">
      <div class="calendar-move"><button type="button" class="quiet" data-shift="-1" aria-label="Eelmine">${icon('back')}</button><button type="button" class="secondary" data-today>Täna</button><button type="button" class="quiet" data-shift="1" aria-label="Järgmine">${icon('next')}</button></div>
      <h2 aria-live="polite">${title}</h2>
      <div class="segments" role="group" aria-label="Vaade">${[['day', 'Päev'], ['week', 'Nädal'], ['month', 'Kuu']].map(([id, name]) => `<button type="button" data-mode="${id}" aria-pressed="${view.mode === id}">${name}</button>`).join('')}</div></div>
      ${people.length > 1 ? `<div class="people-picker" role="group" aria-label="Kelle kalendrid on näha"><button type="button" data-person="0" aria-pressed="${!view.people.length}">Kõik</button>${people.map(e => `<button type="button" class="${tone(e.id)}" data-person="${e.id}" aria-pressed="${view.people.includes(e.id)}"><i class="dot ${tone(e.id)}"></i>${esc(e.name)}</button>`).join('')}</div>` : ''}
      <details class="picker-jump"><summary>Mine kuupäevale</summary>${dateField('jump', 'Kuupäev', { value: view.day })}</details><div id="calendar"></div>`;
    const box = root.querySelector('#calendar');
    if (view.mode === 'month') month(box);
    else if (view.mode === 'week') timeline(box, Array.from({ length: 7 }, (_, index) => {
      const day = addCalendarDays(monday, index);
      return { day, title: `<button type="button" class="column-title" data-open-day="${day}"${day === catalog.today ? ' aria-current="date"' : ''}>${weekdays[weekOrder[index]].slice(0, 1)} ${Number(day.slice(8))}</button>`, hours: workHead(day, solo), birthdays: birthdayRows(day), bookings: active.filter(b => b.day === day), person: solo };
    }));
    else {
      const onDay = active.filter(b => b.day === view.day);
      const columns = [...team];
      // Ka mitteaktiivse spetsialisti olemasolevad ajad peavad päevavaates näha olema.
      for (const b of onDay) if (!columns.some(e => e.id === b.employee)) columns.push({ id: b.employee, name: b.employeeName });
      timeline(box, columns.map(e => ({ day: view.day, title: `<span class="column-title">${e.photo ? `<i class="photo-ring ${tone(e.id)}">${avatar(e, 'small')}</i>` : `<i class="dot ${tone(e.id)}"></i>`}${esc(e.name)}</span>${roomNames(e.id)}`, hours: workHead(view.day, e.id), birthdays: birthdayRows(view.day, e.id), bookings: onDay.filter(b => b.employee === e.id), person: e.id })));
      const others = birthdayRows(view.day).map(rows => rows.filter(b => !columns.some(e => e.id === b.employee))).filter(rows => rows.length), cancelled = shown.filter(b => b.day === view.day && b.status === 'cancelled');
      if (others.length) box.insertAdjacentHTML('afterbegin', `<div class="other-birthdays">${others.map(rows => birthdayChip(rows, view.day)).join('')}</div>`);
      if (cancelled.length) box.insertAdjacentHTML('beforeend', `<details class="cancelled"><summary>Tühistatud (${cancelled.length})</summary><ul class="rows">${cancelled.map(b => `<li><span>${time(b.start)} ${esc(clientOf(b))}<small>${esc(b.serviceName)}, ${esc(b.employeeName)}</small></span></li>`).join('')}</ul></details>`);
    }
    bind(box);
  }
  function bind(box) {
    mountDates(root, catalog.today);
    onClick(root, '#new', () => newBooking({ day: view.day, employee: team[0]?.id }));
    onClick(root, '[data-today]', () => { view.day = catalog.today; draw(); });
    onClick(root, '[data-shift]', button => {
      const step = Number(button.dataset.shift);
      if (view.mode === 'month') { const date = calendarDate(view.day.slice(0, 7) + '-01'); date.setUTCMonth(date.getUTCMonth() + step); view.day = date.toISOString().slice(0, 10); }
      else view.day = addCalendarDays(view.day, view.mode === 'week' ? step * 7 : step);
      draw();
      root.querySelector(`[data-shift="${step}"]`).focus();
    });
    onClick(root, '[data-mode]', button => { view.mode = button.dataset.mode; draw(); root.querySelector(`[data-mode="${view.mode}"]`).focus(); });
    // Esimene klõps jätab alles ühe inimese, iga järgmine lisab kõrvale ühe või võtab ta ära.
    onClick(root, '[data-person]', async button => {
      const id = Number(button.dataset.person);
      view.people = !id ? [] : view.people.includes(id) ? view.people.filter(x => x !== id) : [...view.people, id];
      savePeople();
      await app.render();
      document.querySelector(`[data-person="${id}"]`)?.focus();
    });
    root.querySelector('[name="jump"]').addEventListener('change', event => { const value = dateValue(event.target); if (value) { view.day = value; draw(); } });
    onClick(box, '[data-open-day]', button => { view.day = button.dataset.openDay; view.mode = 'day'; draw(); });
    onClick(box, '[data-birthday]', button => { const day = button.dataset.birthdayDay; birthdaySheet(birthdayRows(day).find(rows => rows[0].client === Number(button.dataset.birthday)), day); });
    onClick(box, '[data-booking]', button => bookingSheet(items.find(b => b.id === Number(button.dataset.booking))));
    for (const lane of box.querySelectorAll('[data-lane]')) lane.addEventListener('click', event => {
      const bounds = lane.getBoundingClientRect();
      const minute = event.detail ? Number(lane.dataset.first) + Math.floor((event.clientY - bounds.top) / bounds.height * Number(lane.dataset.length) / 15) * 15 : null;
      newBooking({ day: lane.dataset.day, employee: Number(lane.dataset.lane), start: minute });
    });
  }
  // Hall = pole tööle märgitud, hele = tööaeg, viirutatud = paus.
  function workLayer(column, { ranges, pause }, first, length) {
    const place = (a, b) => `data-top="${(a - first) / length * 100}" data-height="${(b - a) / length * 100}"`;
    if (!ranges.length) return `<i class="closed" ${place(first, first + length)}></i>`;
    if (!column.person) ranges = [{ start: Math.min(...ranges.map(x => x.start)), end: Math.max(...ranges.map(x => x.end)) }];
    let from = first, html = '';
    for (const x of ranges) { if (x.start > from) html += `<i class="closed" ${place(from, x.start)}></i>`; from = Math.max(from, x.end); }
    if (from < first + length) html += `<i class="closed" ${place(from, first + length)}></i>`;
    if (column.person) html += ranges.map(x => `<i class="shift ${tone(column.person)}" ${place(x.start, x.end)}></i>`).join('') + (pause ? `<i class="pause" ${place(pause.start, pause.end)}><small>Paus</small></i>` : '');
    return html;
  }
  function timeline(box, columns) {
    if (!columns.length) { box.innerHTML = '<p class="empty">Kalendri nägemiseks lisa meeskonda vähemalt üks spetsialist.</p>'; return; }
    // Kogu meeskonna nädalas on tööajaks esimese tulija algusest viimase lahkuja lõpuni.
    const shifts = new Map(columns.map(column => [column, column.person ? workday(column.person, column.day) : { ranges: workingOn(column.day).flatMap(x => x.work.ranges) }]));
    const all = [...columns.flatMap(column => column.bookings), ...[...shifts.values()].flatMap(work => work.ranges)];
    const first = Math.floor(Math.min(420, ...all.map(b => b.start)) / 60), last = Math.ceil(Math.max(1260, ...all.map(b => b.end)) / 60);
    const length = (last - first) * 60, now = nowMinutes();
    box.innerHTML = `<div class="timeline-scroll" tabindex="0" role="region" aria-label="Ajatelg"><div class="timeline"><div class="hours"><div class="column-head"></div><div class="lane">${Array.from({ length: last - first }, (_, i) => `<span>${time((first + i) * 60)}</span>`).join('')}</div></div>
      ${columns.map(column => {
        // Kattuvad ajad paigutatakse kõrvuti; laius arvutatakse iga kattuva rühma kohta eraldi.
        const placed = [];
        let group = [], ends = [], groupEnd = -1;
        const close = () => { for (const item of group) item.lanes = ends.length; group = []; ends = []; };
        for (const b of column.bookings) {
          if (b.start >= groupEnd) { close(); groupEnd = -1; }
          let lane = ends.findIndex(end => end <= b.start);
          if (lane < 0) lane = ends.length;
          ends[lane] = b.end; groupEnd = Math.max(groupEnd, b.end);
          const item = { b, lane }; group.push(item); placed.push(item);
        }
        close();
        return `<section><div class="column-head">${column.title}${column.hours}${column.birthdays.map(rows => birthdayChip(rows, column.day)).join('')}</div><div class="lane" data-column="${column.person}" data-day="${column.day}">
          ${workLayer(column, shifts.get(column), first * 60, length)}
          ${column.day >= catalog.today ? `<button type="button" class="lane-add" data-lane="${column.person}" data-day="${column.day}" data-first="${first * 60}" data-length="${length}" aria-label="Lisa broneering, ${longDate(column.day)}"></button>` : ''}
          ${column.day === catalog.today && now > first * 60 && now < last * 60 ? `<i class="now" data-top="${(now - first * 60) / length * 100}"></i>` : ''}
          ${placed.map(({ b, lane, lanes }) => `<button type="button" class="block ${tone(b.employee)}${b.visit === 'noshow' ? ' missed' : b.visit ? ' done' : ''}" data-booking="${b.id}"${b.visit ? '' : ` data-draggable data-minutes="${b.end - b.start}"`} data-top="${(b.start - first * 60) / length * 100}" data-height="${(b.end - b.start) / length * 100}"
            data-left="${lane / lanes * 100}" data-width="${100 / lanes}" aria-label="${time(b.start)}–${time(b.end)}, ${esc(clientOf(b))}, ${esc(b.serviceName)}"><b>${time(b.start)}</b> <strong>${esc(clientOf(b))}</strong><span>${esc(b.serviceName)}</span></button>`).join('')}</div></section>`;
      }).join('')}</div></div>`;
    box.insertAdjacentHTML('beforeend', `<p class="muted calendar-help">Lohista aeg uude kohta, telefonis hoia enne hetk all. Hallil ajal pole ${columns.some(c => c.person) ? 'inimene' : 'keegi'} end tööle märkinud, aga aja saad sinna ikka panna.</p>`);
    draggable(box, {
      first: first * 60, length, onDrop: drop,
      canDrop: (id, day, person, start) => {
        const b = items.find(item => item.id === id), employee = person || b.employee, end = start + b.end - b.start;
        return (employee === b.employee || catalog.assignments.some(a => a.employee === employee && a.service === b.service))
          && !items.some(x => x.id !== id && x.status === 'confirmed' && x.employee === employee && x.day === day && x.start < end && x.end > start);
      }
    });
    const grid = box.querySelector('.timeline');
    grid.style.setProperty('--rows', last - first);
    grid.style.setProperty('--columns', columns.length);
    for (const element of grid.querySelectorAll('[data-top]')) for (const name of ['top', 'height', 'left', 'width']) if (element.dataset[name]) element.style.setProperty(name, `${element.dataset[name]}%`);
  }
  function month(box) {
    const start = view.day.slice(0, 7);
    let day = mondayOf(start + '-01');
    const cells = [];
    do { for (let i = 0; i < 7; i++, day = addCalendarDays(day, 1)) cells.push(day); } while (day.slice(0, 7) === start);
    box.innerHTML = `<div class="month"><div class="month-names" aria-hidden="true">${weekOrder.map(d => `<span>${weekdays[d].slice(0, 1)}</span>`).join('')}</div><div class="month-grid">${cells.map(date => {
      if (date.slice(0, 7) !== start) return '<span></span>';
      const list = active.filter(b => b.day === date), names = birthdayRows(date).map(rows => rows[0].name), working = workingOn(date);
      const shift = solo ? hoursText(workday(solo, date)) : working.length ? `${working.length} tööl` : 'Keegi pole tööl';
      return `<button type="button" class="${working.length ? 'working' : 'resting'}" data-open-day="${date}"${date === catalog.today ? ' aria-current="date"' : ''} aria-label="${longDate(date)}, ${esc(shift)}, ${count(list.length, 'broneering', 'broneeringut')}${names.length ? `, sünnipäev: ${esc(names.join(', '))}` : ''}"><b>${Number(date.slice(8))}</b><span class="month-shift">${esc(shift)}</span>
        ${list.length ? `<span class="month-count">${list.length}</span><span class="month-dots">${list.slice(0, 6).map(b => `<i class="dot ${tone(b.employee)}"></i>`).join('')}</span>` : ''}${names.length ? `<span class="month-birthday">${icon('cake')}<span>${esc(names.join(', '))}</span></span>` : ''}</button>`;
    }).join('')}</div></div>`;
  }
  draw();
}

export function bookingSheet(b) {
  const { today } = app.catalog;
  const sheet = openSheet('Broneering', '');
  const act = async (data, text) => {
    const result = await api('booking-action', { id: b.id, ...data });
    b = (await api('bookings')).find(item => item.id === b.id);
    draw();
    void refresh(text + (result.shortages?.length ? ` Kontrolli laoseisu: ${result.shortages.join(', ')}.` : ''));
  };
  function draw() {
    const due = b.cents - b.paidCents, open = b.status === 'confirmed';
    // Sünnipäev nädal enne või pärast aega on hea põhjus õnne soovida.
    const birthday = b.clientBirthDate && nextBirthday(b.clientBirthDate, addCalendarDays(b.day, -7));
    sheet.querySelector('.sheet-body').innerHTML = `<div class="sheet-lead ${tone(b.employee)}"><h3>${esc(clientOf(b))}</h3><p>${longDate(b.day)}<br><b>${time(b.start)}–${time(b.end)}</b></p>${b.regular ? '<span class="badge brand">Püsiklient</span>' : ''}${birthday && birthday <= addCalendarDays(b.day, 7) ? `<span class="with-icon">${icon('cake')}Sünnipäev ${longDate(birthday).split(', ')[1]}</span>` : ''}${badge(b)}</div>
      <dl class="summary"><div><dt>Teenus</dt><dd>${esc(b.serviceName)}, ${duration((b.clientEnd ?? b.end) - b.start)}</dd></div>${b.clientEnd ? `<div><dt>Klient</dt><dd>kuni ${time(b.clientEnd)}, tööaeg kuni ${time(b.end)}</dd></div>` : ''}<div><dt>Spetsialist</dt><dd>${esc(b.employeeName)}</dd></div>
        ${b.roomName ? `<div><dt>Ruum</dt><dd>${esc(b.roomName)}</dd></div>` : ''}${b.clientPhone ? `<div><dt>Telefon</dt><dd><a href="tel:${esc(b.clientPhone.replace(/[^+\d]/g, ''))}">${esc(b.clientPhone)}</a></dd></div>` : ''}
        ${b.clientEmail ? `<div><dt>E-post</dt><dd><a href="mailto:${esc(b.clientEmail)}">${esc(b.clientEmail)}</a></dd></div>` : ''}${b.note ? `<div><dt>Märkus</dt><dd>${esc(b.note)}</dd></div>` : ''}
        <div><dt>Hind</dt><dd>${price(b)}${b.paidCents ? `<br>Tasutud ${money(b.paidCents)}` : ''}</dd></div></dl>
      ${!open ? '' : `${b.day <= today && !b.visit ? '<section class="ask-visit"><h3>Kas klient käis?</h3><div class="form-actions"><button type="button" data-visit="done">Käis kohal</button><button type="button" class="secondary" data-visit="noshow">Ei ilmunud</button></div></section>' : ''}
      <details class="price"${b.priced ? '' : ' open'}><summary>${b.priced ? 'Muuda hinda' : 'Määra hind'}</summary><form id="price" class="stack">${euros('price', 'Hind eurodes', b.priced ? b.cents : null)}${formEnd('Salvesta hind')}</form></details>
      ${b.priced && !b.paid && b.visit !== 'noshow' ? due > 0 ? `<details class="pay"${b.visit === 'done' ? ' open' : ''}><summary>Lisa makse</summary><form id="payment" class="stack"><div class="pair">${euros('amount', 'Summa eurodes', due, { min: 0.01, attrs: `max="${due / 100}"` })}${select('method', 'Makseviis', Object.entries(methodNames), 'card')}</div>
        <p class="muted">Ettemaksu puhul kirjuta väiksem summa.</p>${formEnd('Salvesta makse')}</form></details>` : '<button type="button" class="secondary" data-free>Märgi tasutuks</button>' : ''}
      <div class="sheet-foot"><button type="button" class="secondary" data-regular>${b.regular ? 'Eemalda püsiklientidest' : 'Lisa püsiklientide hulka'}</button>${b.visit ? '' : '<button type="button" class="secondary" data-move>Muuda aega</button>'}${!b.visit && !b.paid ? '<button type="button" class="quiet danger-text" data-cancel>Tühista broneering</button>' : ''}
        ${b.visit ? '<button type="button" class="quiet" data-undo>Võta külastuse märge tagasi</button>' : ''}${b.paid || b.paidCents ? '<button type="button" class="quiet" data-unpaid>Eemalda maksed</button>' : ''}</div>`}`;
    onSubmit(sheet.querySelector('#price') ?? document.createElement('form'), values => act({ action: 'price', cents: toCents(values.price) }, 'Hind on salvestatud.'));
    const form = sheet.querySelector('#payment');
    if (form) onSubmit(form, values => act({ action: 'payment', cents: toCents(values.amount), method: values.method }, 'Makse on salvestatud.'));
    onClick(sheet, '[data-regular]', async () => {
      await api('regular-client', { id: b.client, employee: b.employee, regular: !b.regular });
      b.regular = !b.regular;
      draw();
      void refresh(b.regular ? `${clientOf(b)} on nüüd püsiklient: ${b.employeeName}.` : 'Püsikliendi märge on eemaldatud.');
    });
    onClick(sheet, '[data-free]', () => act({ action: 'paid', paid: true }, 'Märgitud tasutuks.'));
    onClick(sheet, '[data-visit]', button => act({ action: 'visit', visit: button.dataset.visit }, button.dataset.visit === 'done' ? 'Külastus on märgitud.' : 'Märgitud: klient ei ilmunud.'));
    onClick(sheet, '[data-undo]', () => act({ action: 'visit', visit: null }, 'Märge on tagasi võetud.'));
    onClick(sheet, '[data-unpaid]', async () => { if (await ask('Kas eemaldad maksed?', `Broneeringu maksed kokku ${money(b.paidCents)} kaovad aruandest.`, 'Eemalda maksed')) await act({ action: 'paid', paid: false }, 'Maksed on eemaldatud.'); });
    onClick(sheet, '[data-cancel]', async () => { if (await ask('Kas tühistad broneeringu?', `${clientOf(b)}, ${longDate(b.day)} kell ${time(b.start)}.`, 'Tühista broneering')) await act({ action: 'cancel' }, 'Broneering on tühistatud.'); });
    onClick(sheet, '[data-move]', () => { sheet.close(); moveSheet(b, from => api('availability', null, { service: b.service, employee: b.employee, booking: b.id, from, team: 1 }), async slot => {
      await api('booking-action', { id: b.id, action: 'move', day: slot.day, start: slot.start });
      view.day = slot.day;
      await refresh('Uus aeg on salvestatud.');
    }); });
  }
  draw();
}

export async function newBooking({ day = '', employee = 0, start = null, client = null }) {
  const { employees, services, assignments, user } = app.catalog;
  const clients = await api('booking-clients');
  const people = employees.filter(e => (user.role === 'owner' || e.id === user.employee) && assignments.some(a => a.employee === e.id && services.some(s => s.id === a.service)));
  if (!people.length) { toast('Lisa enne spetsialist ja vali tema teenused.', true); return; }
  const does = (person, service) => assignments.some(a => a.employee === person && a.service === service);
  let person = people.some(e => e.id === employee) ? employee : people[0].id;
  let chosen = clients.find(c => c.id === client) ?? null, slot = null, fresh = false;
  const sheet = openSheet('Uus broneering', `<form class="stack"><section id="who"></section>
    ${people.length > 1 ? select('employee', 'Spetsialist', people.map(e => [e.id, e.name]), person) : ''}<label class="field"><span>Teenus</span><select name="service"></select></label><div id="extras"></div>
    <div><div id="picker"></div></div>${area('note', 'Märkus', '', { rows: 2 })}${formEnd('Salvesta broneering')}</form>`);
  const form = sheet.querySelector('form'), who = sheet.querySelector('#who'), service = form.elements.service;
  function drawWho(focus) {
    if (chosen) who.innerHTML = `<div class="chosen-client"><span><strong>${esc(chosen.name)}</strong><small>${esc(chosen.phone)}</small></span><button type="button" class="quiet" data-change>Muuda</button></div>`;
    else if (fresh) who.innerHTML = `<div class="pair">${field('firstName', 'Eesnimi', '', { attrs: 'maxlength="100" autocomplete="off"' })}${field('lastName', 'Perekonnanimi', '', { attrs: 'maxlength="100" autocomplete="off"' })}</div><div class="pair">${field('phone', 'Telefon', '', { type: 'tel', attrs: 'maxlength="32" autocomplete="off"' })}${field('email', 'E-post', '', { type: 'email', required: false, attrs: 'maxlength="254" autocomplete="off"' })}</div>${birthdayFields()}${check('regular', 'Lisa püsiklientide hulka')}<button type="button" class="quiet" data-change>Otsi olemasolevat klienti</button>`;
    else who.innerHTML = `<label class="field"><span>Klient</span><input type="search" placeholder="Otsi nime või telefoni järgi" autocomplete="off"></label><div class="matches"></div><button type="button" class="secondary" data-new>${icon('plus')}Uus klient</button>`;
    onClick(who, '[data-change]', () => { chosen = null; fresh = false; drawWho(true); });
    onClick(who, '[data-new]', () => { fresh = true; drawWho(true); });
    if (fresh && !chosen) { mountDates(who, app.catalog.today); bindBirthday(who); }
    const search = who.querySelector('[type="search"]');
    const match = () => {
      const text = search.value.trim().toLowerCase(), digits = text.replace(/\D/g, '');
      const found = text ? clients.filter(c => c.name.toLowerCase().includes(text) || digits.length > 2 && c.phone?.replace(/\D/g, '').includes(digits)).slice(0, 6) : [];
      who.querySelector('.matches').innerHTML = found.map(c => `<button type="button" class="row-button" data-pick="${c.id}"><span><strong>${esc(c.name)}</strong><small>${esc(c.phone)}</small></span></button>`).join('') || (text ? '<p class="muted">Sellist klienti pole. Lisa uus.</p>' : '');
      onClick(who, '[data-pick]', button => { chosen = clients.find(c => c.id === Number(button.dataset.pick)); drawWho(); service.focus(); });
    };
    search?.addEventListener('input', match);
    if (focus) who.querySelector('input')?.focus();
  }
  function drawServices() {
    const keep = Number(service.value);
    const mine = services.filter(s => does(person, s.id));
    service.innerHTML = byCategory(mine).map(([category, list]) => `<optgroup label="${esc(category)}">${options(list.map(s => { const own = offer(s, person); return [s.id, `${s.name} (${duration(own.minutes)}${own.priced === 0 ? '' : `, ${money(own.cents)}`})`]; }), keep)}</optgroup>`).join('');
    drawExtras();
  }
  function drawExtras() {
    const { addons, serviceAddons } = app.catalog, box = sheet.querySelector('#extras');
    const list = addons.filter(a => serviceAddons.some(link => link.service === Number(service.value) && link.addon === a.id));
    box.innerHTML = list.length ? `<fieldset><legend>Lisad</legend>${list.map(a => check(`addon-${a.id}`, esc(a.name), false, (own => [own.minutes ? `+${duration(own.minutes)}` : '', own.cents === null ? '' : `+${money(own.cents)}`].filter(Boolean).join(', '))(addonOffer(a, person)))).join('')}</fieldset>` : '';
  }
  const extras = () => checkedIds(Object.fromEntries(new FormData(form)), 'addon-');
  let picker;
  function drawPicker() {
    const old = sheet.querySelector('#picker'), box = document.createElement('div');
    box.id = 'picker';
    old.replaceWith(box);
    const from = slot ?? { day, start };
    slot = null;
    picker = timePicker(box, { day: from.day, start: from.start, load: date => api('availability', null, { service: service.value, employee: person, from: date, team: 1, addons: extras().join() }), onPick: value => { slot = value; } });
  }
  form.elements.employee?.addEventListener('change', event => { person = Number(event.target.value); drawServices(); drawPicker(); });
  service.addEventListener('change', () => { drawExtras(); drawPicker(); });
  sheet.querySelector('#extras').addEventListener('change', drawPicker);
  drawWho(); drawServices(); drawPicker();
  if (chosen) service.focus(); else who.querySelector('input')?.focus();
  onSubmit(form, async values => {
    if (!chosen && !fresh) throw new Error('Vali klient või lisa uus.');
    if (!slot) throw new Error('Vali vaba kellaaeg.');
    const { firstName, lastName, phone, email, birthDate } = values;
    try { await api('bookings', { service: Number(service.value), employee: person, day: slot.day, start: slot.start, addons: extras(), note: values.note.trim(), ...(chosen ? { clientId: chosen.id } : { newClient: { firstName, lastName, phone, email, birthDate }, regular: Boolean(values.regular) }) }); }
    catch (error) { if (error.status === 409) await picker.reload(); throw error; }
    view.day = slot.day;
    sheet.close();
    await refresh('Broneering on lisatud.');
  });
}
