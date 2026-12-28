// Kliendid ja püsikliendid teenindajate kaupa ning sünnipäevad.
import { addCalendarDays, app, api, area, ask, check, count, dateField, dateLabel, esc, field, formEnd, icon, initials, longDate, nextBirthday, onClick, onSubmit, openSheet, options, pageHead, price, refresh, select, time, tone } from './core.js';
import { newBooking } from './calendar.js';
import { bindResetLinks } from './settings.js';

const view = { search: '', person: 0, mode: 'all' };
const digits = value => String(value ?? '').replace(/\D/g, '');
const nameOf = c => c.firstName ? `${c.firstName} ${c.lastName}` : c.email ?? 'Nimeta klient';
const shortDay = day => longDate(day).split(', ')[1];
export const ageOn = (birthDate, day) => Number(day.slice(0, 4)) - Number(birthDate.slice(0, 4));
export function dayWord(day) {
  const { today } = app.catalog;
  return day === today ? 'Täna' : day === addCalendarDays(today, 1) ? 'Homme' : shortDay(day);
}

// Uue kliendi sünnikuupäev. Kui klient ei soovi seda öelda, saab ka ilma edasi.
export const birthdayFields = () => `<div class="birthday-field">${dateField('birthDate', 'Sünnikuupäev', { min: '1900-01-01', max: app.catalog.today })}${check('noBirthday', 'Klient ei soovi sünnikuupäeva öelda')}</div>`;
export function bindBirthday(root) {
  const input = root.querySelector('[name="birthDate"]'), skip = root.querySelector('[name="noBirthday"]');
  skip.addEventListener('change', () => {
    if (skip.checked) { input.value = ''; input.setCustomValidity(''); }
    input.required = !skip.checked; input.disabled = skip.checked;
    root.querySelector('.date-opener').disabled = skip.checked;
  });
}

// Sünnipäevalapse aken: õnnesoov, kontaktid ja uus aeg. rows on sama kliendi read, üks iga teenindaja kohta.
export function birthdaySheet(rows, day) {
  const [b] = rows, { user, employees, business } = app.catalog;
  const sender = rows.length === 1 ? rows[0].employeeName : employees.find(e => e.id === user.employee)?.name;
  const text = `Palju õnne sünnipäevaks, ${b.firstName}! Ilusat päeva soovib ${[sender?.split(' ')[0], business.name].filter(Boolean).join(', ')}.`;
  const phone = b.phone.replace(/[^+\d]/g, '');
  const sheet = openSheet('Sünnipäev', `<div class="sheet-lead ${tone(b.employee)}"><h3>${esc(b.name)}</h3><p>${dayWord(day)}, saab ${ageOn(b.birthDate, day)}</p></div>
    <p class="muted">Püsiklient: ${rows.map(r => esc(r.employeeName)).join(', ')}</p>
    ${area('wish', 'Õnnesoov', text, { rows: 4 }).replace(' <small>soovi korral</small>', '')}
    <div class="form-actions">${phone ? '<a class="button" data-sms>Saada SMS</a>' : ''}${b.email ? `<a class="button${phone ? ' secondary' : ''}" data-mail>Saada e-kiri</a>` : ''}${phone ? `<a class="button secondary" href="tel:${esc(phone)}">Helista</a>` : ''}</div>
    <p class="muted">Sõnum avaneb sinu telefonis või arvutis ja saadad selle ise.</p>
    <div class="sheet-foot"><button type="button" class="secondary" data-book>${icon('plus')}Uus broneering</button></div>`);
  const wish = sheet.querySelector('[name="wish"]');
  const links = () => {
    const body = encodeURIComponent(wish.value);
    sheet.querySelector('[data-sms]')?.setAttribute('href', `sms:${phone}?&body=${body}`);
    sheet.querySelector('[data-mail]')?.setAttribute('href', `mailto:${encodeURIComponent(b.email)}?subject=${encodeURIComponent('Palju õnne sünnipäevaks!')}&body=${body}`);
  };
  wish.addEventListener('input', links);
  links();
  onClick(sheet, '[data-book]', () => { sheet.close(); return newBooking({ client: b.client, employee: b.employee }); });
}

export async function clientsPage(root, current) {
  const [clients, bookings] = await Promise.all([api('clients'), api('bookings')]);
  if (!current()) return;
  const { employees, user, today } = app.catalog, owner = user.role === 'owner';
  if (!employees.some(e => e.id === view.person) || !owner) view.person = 0;
  clients.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'et'));
  root.innerHTML = pageHead('Kliendid', `${owner ? '<a class="button secondary" href="#import">Too vanast süsteemist</a>' : ''}<button type="button" id="add">${icon('plus')}${owner ? 'Lisa klient' : 'Lisa püsiklient'}</button>`) + `<div class="client-bar"><label class="field search"><span class="sr">Otsi klienti</span><input type="search" placeholder="Otsi nime, telefoni või e-posti järgi" value="${esc(view.search)}"></label>
    ${owner && employees.length > 1 ? `<label class="inline-select"><span class="sr">Kelle kliendid</span><select id="person">${options([[0, 'Kõigi kliendid'], ...employees.map(e => [e.id, e.name])], view.person)}</select></label>` : ''}
    <div class="segments" role="group" aria-label="Näita">${[['all', 'Kõik'], ['regular', 'Püsikliendid'], ['birthday', 'Sünnipäevad']].map(([id, name]) => `<button type="button" data-mode="${id}">${name}</button>`).join('')}</div></div>
    <p class="muted" id="info" aria-live="polite"></p><ul class="rows" id="list"></ul>`;
  const linksOf = c => view.person ? c.links.filter(l => l.employee === view.person) : c.links;
  const draw = () => {
    const text = view.search.trim().toLowerCase(), mode = view.mode;
    for (const button of root.querySelectorAll('[data-mode]')) button.setAttribute('aria-pressed', button.dataset.mode === mode);
    const found = clients.filter(c => (!view.person || linksOf(c).length) && (mode === 'all' || linksOf(c).some(l => l.regular))
      && (`${nameOf(c)} ${c.phone ?? ''} ${c.email ?? ''}`.toLowerCase().includes(text) || digits(text).length > 2 && digits(c.phone).includes(digits(text))));
    const next = c => c.birthDate ? nextBirthday(c.birthDate, today) : '9999';
    if (mode === 'birthday') found.sort((a, b) => next(a).localeCompare(next(b)));
    root.querySelector('#info').textContent = found.length ? count(found.length, mode === 'all' ? 'klient' : 'püsiklient', mode === 'all' ? 'klienti' : 'püsiklienti') : '';
    root.querySelector('#list').innerHTML = found.slice(0, 200).map(c => {
      const links = linksOf(c), regular = links.some(l => l.regular), visits = view.person ? links[0].visits : c.visits;
      const who = owner && !view.person ? links.map(l => `<span class="who"><i class="dot ${tone(l.employee)}"></i>${esc(l.name.split(' ')[0])}${l.visits ? ` ${l.visits}` : ''}</span>`).join('') : '';
      const day = c.birthDate && nextBirthday(c.birthDate, today);
      const right = mode === 'birthday' ? day ? `<b class="when${day === today ? ' is-today' : ''}">${dayWord(day)}<small>saab ${ageOn(c.birthDate, day)}</small></b>` : '<span class="badge warn">Sünnipäev puudub</span>'
        : `${regular ? '<span class="badge brand">Püsiklient</span>' : ''}<small>${count(visits, 'külastus', 'külastust')}</small>`;
      return `<li><button type="button" class="row-button" data-client="${c.id}"><span class="avatar ${tone(c.id)}">${esc(initials(nameOf(c)))}</span><span><strong>${esc(nameOf(c))}</strong><small>${esc(c.phone ?? '')}</small>${who ? `<small class="whos">${who}</small>` : ''}</span>${right}</button></li>`;
    }).join('') || `<li class="empty">${text ? 'Sellist klienti ei leitud.' : mode === 'all' ? 'Kliendid ilmuvad siia pärast esimest broneeringut või kui lisad nad ise.' : 'Püsikliente pole veel. Ava klient ja märgi ta püsikliendiks.'}</li>`;
    onClick(root, '[data-client]', button => open(clients.find(c => c.id === Number(button.dataset.client))));
  };
  root.querySelector('[type="search"]').addEventListener('input', event => { view.search = event.target.value; draw(); });
  root.querySelector('#person')?.addEventListener('change', event => { view.person = Number(event.target.value); draw(); });
  onClick(root, '[data-mode]', button => { view.mode = button.dataset.mode; draw(); });
  onClick(root, '#add', () => addClient({ person: owner ? view.person || user.employee || 0 : user.employee, open: id => open(clients.find(c => c.id === id)) }));
  draw();

  function open(c) {
    const history = bookings.filter(b => b.client === c.id), day = c.birthDate && nextBirthday(c.birthDate, today);
    // Ka lahkunud teenindaja jääb nähtavaks, kui klient on tema juures käinud.
    const people = owner ? [...employees, ...c.links.filter(l => !employees.some(e => e.id === l.employee)).map(l => ({ id: l.employee, name: l.name }))] : employees.filter(e => e.id === user.employee);
    const sheet = openSheet(nameOf(c), `<div class="contacts">${c.phone ? `<a href="tel:${esc(c.phone.replace(/[^+\d]/g, ''))}">${icon('phone')}${esc(c.phone)}</a>` : ''}${c.email ? `<a href="mailto:${esc(c.email)}">${icon('mail')}${esc(c.email)}</a>` : ''}<span>${icon('cake')}${day ? `${dateLabel(c.birthDate)} (${dayWord(day).toLowerCase()} saab ${ageOn(c.birthDate, day)})` : 'Sünnikuupäev lisamata'}</span></div>
      <div class="form-actions"><button type="button" data-book>${icon('plus')}Uus broneering</button></div>
      <fieldset class="regulars"><legend>${owner ? 'Kelle püsiklient' : 'Püsiklient'}</legend>${people.map(e => {
        const link = c.links.find(l => l.employee === e.id);
        return check(`regular-${e.id}`, owner ? esc(e.name) : 'Minu püsiklient', Boolean(link?.regular), link?.visits ? `${count(link.visits, 'külastus', 'külastust')}, viimati ${dateLabel(link.latest)}` : 'Pole veel käinud');
      }).join('')}</fieldset>
      <h3>Ajalugu</h3>${history.length ? `<ul class="rows">${history.slice(0, 30).map(b => `<li><span><strong>${esc(b.serviceName)}</strong><small>${dateLabel(b.day)} kell ${time(b.start)}, ${esc(b.employeeName)}</small></span><small>${b.status === 'cancelled' ? 'Tühistatud' : b.visit === 'noshow' ? 'Ei ilmunud' : price(b)}</small></li>`).join('')}</ul>` : '<p class="empty">Broneeringuid pole.</p>'}
      <details${c.birthDate ? '' : ' open'}><summary>Muuda andmeid</summary><form class="stack"><div class="pair">${field('firstName', 'Eesnimi', c.firstName, { attrs: 'maxlength="100"' })}${field('lastName', 'Perekonnanimi', c.lastName, { attrs: 'maxlength="100"' })}</div>
        ${field('phone', 'Telefon', c.phone, { type: 'tel', attrs: 'maxlength="32"' })}${owner || c.guest ? field('email', 'E-post', c.email, { type: 'email', required: !c.guest, attrs: 'maxlength="254"' }) : ''}${dateField('birthDate', 'Sünnikuupäev', { value: c.birthDate ?? '', min: '1900-01-01', max: today, required: false })}${formEnd('Salvesta andmed')}</form></details>
      ${owner ? `<div class="sheet-foot">${c.guest ? '' : `<button type="button" class="secondary" data-reset="${c.id}">Loo uue parooli link</button>`}<button type="button" class="quiet danger-text" data-erase>Kustuta kliendi andmed</button></div>` : ''}`);
    onClick(sheet, '[data-book]', () => { sheet.close(); return newBooking({ client: c.id, employee: view.person }); });
    for (const box of sheet.querySelectorAll('.regulars input')) box.addEventListener('change', async () => {
      box.disabled = true;
      try { await api('regular-client', { id: c.id, employee: Number(box.name.slice(8)), regular: box.checked }); await refresh(box.checked ? `${nameOf(c)} on nüüd püsiklient.` : 'Püsikliendi märge on eemaldatud.'); }
      catch (error) { box.checked = !box.checked; await refresh(error.message); }
      finally { box.disabled = false; }
    });
    onSubmit(sheet.querySelector('form'), async ({ firstName, lastName, phone, email, birthDate }) => { await api('edit-client', { id: c.id, firstName, lastName, phone, email, birthDate }); sheet.close(); await refresh('Kliendi andmed on salvestatud.'); });
    onClick(sheet, '[data-erase]', async () => {
      if (!await ask('Kas kustutad kliendi andmed?', `${nameOf(c)}: nimi, kontaktid ja konto kustutatakse jäädavalt. Broneeringud jäävad aruandesse ilma nimeta.`, 'Kustuta andmed')) return;
      await api('delete-client', { id: c.id }); sheet.close(); await refresh('Kliendi andmed on kustutatud.');
    });
    bindResetLinks(sheet);
  }
}

async function addClient({ person, open }) {
  const { employees, user } = app.catalog, owner = user.role === 'owner';
  const known = await api('booking-clients');
  const sheet = openSheet(owner ? 'Uus klient' : 'Uus püsiklient', `<form class="stack"><div class="pair">${field('firstName', 'Eesnimi', '', { attrs: 'maxlength="100" autocomplete="off"' })}${field('lastName', 'Perekonnanimi', '', { attrs: 'maxlength="100" autocomplete="off"' })}</div>
    ${field('phone', 'Telefon', '', { type: 'tel', attrs: 'maxlength="32" autocomplete="off"' })}<div class="matches" aria-live="polite"></div>${field('email', 'E-post', '', { type: 'email', required: false, attrs: 'maxlength="254" autocomplete="off"' })}${birthdayFields()}
    ${owner ? select('employee', 'Kelle püsiklient', [[0, 'Pole veel püsiklient'], ...employees.map(e => [e.id, e.name])], person) : ''}${formEnd('Lisa klient')}</form>`);
  const form = sheet.querySelector('form'), { firstName, lastName, phone } = form.elements;
  const employee = () => owner ? Number(form.elements.employee.value) : person;
  // Sama inimest ei tasu kaks korda lisada: sarnane klient pakutakse kohe välja.
  const match = () => {
    const name = `${firstName.value.trim()} ${lastName.value.trim()}`.trim().toLowerCase(), number = digits(phone.value);
    const found = known.filter(c => name.length > 2 && c.name.toLowerCase().includes(name) || number.length > 4 && digits(c.phone).includes(number)).slice(0, 4);
    const box = sheet.querySelector('.matches');
    box.innerHTML = found.length ? `<p class="muted">Juba olemas? Vali siit.</p>${found.map(c => `<button type="button" class="row-button" data-known="${c.id}"><span><strong>${esc(c.name)}</strong><small>${esc(c.phone)}</small></span>${icon('next')}</button>`).join('')}` : '';
    onClick(box, '[data-known]', async button => {
      const id = Number(button.dataset.known), who = employee();
      if (who) await api('regular-client', { id, employee: who, regular: true });
      sheet.close();
      if (who) await refresh('Klient on lisatud püsiklientide hulka.'); else open(id);
    });
  };
  for (const input of [firstName, lastName, phone]) input.addEventListener('input', match);
  bindBirthday(form);
  onSubmit(form, async values => {
    await api('client', { firstName: values.firstName, lastName: values.lastName, phone: values.phone, email: values.email, birthDate: values.birthDate, employee: employee() || null });
    sheet.close();
    await refresh(employee() ? 'Püsiklient on lisatud.' : 'Klient on lisatud.');
  });
}
