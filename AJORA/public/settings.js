// Ettevõtte seaded: teenused, meeskond, ruumid ja ettevõtte andmed. Teenindaja näeb siit oma graafikut.
import { app, api, area, ask, check, checkedIds, dateField, dateLabel, duration, esc, euros, field, formEnd, icon, initials, money, number, onClick, onSubmit, openSheet, options, pageHead, refresh, time, toast, toCents, toMinutes, tone, weekOrder, weekdays } from './core.js';

const tabs = [['services', 'Teenused'], ['team', 'Meeskond'], ['rooms', 'Ruumid'], ['company', 'Ettevõte']];
const themes = [['kirss', 'Kirss'], ['kohv', 'Kohv'], ['salvei', 'Salvei'], ['meri', 'Meri'], ['lavendel', 'Lavendel'], ['grafiit', 'Grafiit']];
const tabBar = current => `<nav class="tabs" aria-label="Seaded">${tabs.map(([id, name]) => `<a href="#settings/${id}"${id === current ? ' aria-current="page"' : ''}>${name}</a>`).join('')}</nav>`;

export async function settingsPage(root, current, [tab = 'services']) {
  const data = await api('manage');
  if (!current()) return;
  root.innerHTML = pageHead('Seaded') + tabBar(tab) + '<div id="tab"></div>';
  ({ services: servicesTab, team: teamTab, rooms: roomsTab, company: companyTab }[tab] ?? servicesTab)(root.querySelector('#tab'), data, current);
}

function servicesTab(box, data) {
  const { services, employees, rooms, serviceRooms, products, serviceProducts } = data;
  const { assignments } = app.catalog;
  const doing = service => employees.filter(e => assignments.some(a => a.employee === e.id && a.service === service.id));
  box.innerHTML = `<div class="section-head"><p>Siit valib klient, mida broneerida.</p><button type="button" id="add">${icon('plus')}Lisa teenus</button></div>` + (services.length ? `<ul class="rows">${services.map(s => {
    const people = doing(s);
    return `<li><button type="button" class="row-button${s.active ? '' : ' faded'}" data-edit="${s.id}"><span><strong>${esc(s.name)}</strong><small>${duration(s.minutes)}${s.category ? `, ${esc(s.category)}` : ''}${s.active ? '' : ', peidetud'}</small></span>
      <span class="avatars">${people.length ? people.slice(0, 4).map(e => `<span class="avatar small ${tone(e.id)}" title="${esc(e.name)}">${esc(initials(e.name))}</span>`).join('') : '<span class="badge warn">Tegijat pole</span>'}</span><b>${money(s.cents)}</b></button></li>`;
  }).join('')}</ul>` : '<p class="empty">Lisa esimene teenus, näiteks „Geellakk, 60 min, 30 €“.</p>');
  const edit = (s = {}) => {
    const categories = [...new Set(services.map(x => x.category).filter(Boolean))];
    const materials = products.filter(p => p.active || serviceProducts.some(x => x.service === s.id && x.product === p.id));
    const sheet = openSheet(s.id ? 'Muuda teenust' : 'Uus teenus', `<form class="stack">${field('name', 'Nimi', s.name, { attrs: 'maxlength="100"' })}
      <div class="pair">${number('minutes', 'Kestus minutites', s.minutes ?? 60, { min: 5, max: 720 })}${euros('price', 'Hind eurodes', s.cents)}</div>
      ${area('description', 'Lühike kirjeldus kliendile', s.description, { rows: 2 })}
      ${field('category', 'Rühm', s.category, { required: false, attrs: 'maxlength="60" list="categories"', hint: 'Näiteks Küüned või Massaaž. Sama rühma teenused on kliendil koos.' })}<datalist id="categories">${categories.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
      <fieldset><legend>Kes seda teeb?</legend>${employees.map(e => check(`employee-${e.id}`, esc(e.name), s.id ? doing(s).includes(e) : employees.length === 1)).join('') || '<p class="muted">Lisa inimesed lehel Meeskond.</p>'}</fieldset>
      ${rooms.length ? `<fieldset><legend>Sobivad ruumid</legend>${rooms.map(r => check(`room-${r.id}`, esc(r.name), serviceRooms.some(x => x.service === s.id && x.room === r.id))).join('')}<p class="muted">Kui ruumi pole valitud, ei piira ruumid seda teenust.</p></fieldset>` : ''}
      ${materials.length ? `<details><summary>Materjalikulu ühe külastuse kohta</summary>${materials.map(p => number(`product-${p.id}`, esc(p.name), serviceProducts.find(x => x.service === s.id && x.product === p.id)?.quantity ?? 0, { max: 1000 })).join('')}</details>` : ''}
      ${check('active', 'Kliendid saavad seda broneerida', s.active !== 0)}${formEnd('Salvesta teenus')}</form>`);
    onSubmit(sheet.querySelector('form'), async v => {
      await api('service', { id: s.id, name: v.name, minutes: Number(v.minutes), cents: toCents(v.price), description: v.description.trim(), category: v.category.trim(), active: Boolean(v.active),
        employees: checkedIds(v, 'employee-'), rooms: checkedIds(v, 'room-'), products: checkedIds(v, 'product-').map(product => ({ product, quantity: Number(v[`product-${product}`]) })).filter(x => x.quantity) });
      sheet.close();
      await refresh('Teenus on salvestatud.');
    });
  };
  onClick(box, '#add', () => edit());
  onClick(box, '[data-edit]', button => edit(services.find(s => s.id === Number(button.dataset.edit))));
}

function teamTab(box, { employees, hours }) {
  box.innerHTML = `<div class="section-head"><p>Vali inimene, et muuta tema tööaega, puhkust ja teenuseid.</p><button type="button" id="add">${icon('plus')}Lisa inimene</button></div>` + (employees.length ? `<ul class="rows">${employees.map(e => {
    const days = hours.filter(h => h.employee === e.id).length;
    return `<li><a class="row-button${e.active ? '' : ' faded'}" href="#person/${e.id}"><span class="avatar ${tone(e.id)}">${esc(initials(e.name))}</span><span><strong>${esc(e.name)}</strong><small>${esc(e.title)}${e.active ? '' : ' Mitteaktiivne'}</small></span>${days ? `<small>${days} tööpäeva nädalas</small>` : '<span class="badge warn">Tööaeg määramata</span>'}${icon('next')}</a></li>`;
  }).join('')}</ul>` : '<p class="empty">Lisa meeskonda esimene inimene. Kui töötad üksi, lisa iseennast.</p>');
  onClick(box, '#add', () => {
    const { services } = app.catalog;
    const sheet = openSheet('Uus inimene', `<form class="stack">${field('name', 'Nimi', '', { attrs: 'maxlength="100"' })}${field('title', 'Amet', '', { required: false, attrs: 'maxlength="100"', hint: 'Näiteks küünetehnik. Klient näeb seda nime all.' })}
      ${services.length ? `<fieldset><legend>Teenused</legend>${services.map(s => check(`service-${s.id}`, esc(s.name))).join('')}</fieldset>` : ''}${check('standard', 'Tööaeg E–R 9.00–17.00', true, 'Saad seda kohe järgmisel lehel muuta.')}${formEnd('Lisa inimene')}</form>`);
    onSubmit(sheet.querySelector('form'), async v => {
      const { id } = await api('employee', { name: v.name, title: v.title.trim(), services: checkedIds(v, 'service-') });
      if (v.standard) await api('week-hours', { employee: id, days: [1, 2, 3, 4, 5].map(weekday => ({ weekday, start: 540, end: 1020 })) });
      sheet.close();
      await refresh();
      location.hash = `person/${id}`;
      toast('Inimene on lisatud. Vaata tööaeg üle.');
    });
  });
}

export async function personPage(root, current, [idText]) {
  const { catalog } = app;
  const owner = catalog.user.role === 'owner';
  const [settings, data] = await Promise.all([api('calendar-settings'), owner ? api('manage') : null]);
  if (!current()) return;
  const person = settings.employees.find(e => e.id === (owner ? Number(idText) : catalog.user.employee));
  if (!person) { root.innerHTML = pageHead('Inimest ei leitud') + '<p><a href="#settings/team">Vaata meeskonda</a></p>'; return; }
  const save = async (values, text, route = 'calendar-settings') => { const result = await api(route, { employee: person.id, day: settings.today, ...values }); await refresh(text); return result; };
  const range = x => x.firstDay === x.lastDay ? dateLabel(x.firstDay) : `${dateLabel(x.firstDay)} – ${dateLabel(x.lastDay)}`;
  const accounts = data?.accounts.filter(a => a.employee === person.id) ?? [];
  // 24 tunni valik 15-minutilise sammuga näeb igas arvutis ühesugune välja.
  const timeInput = (name, label, value) => {
    const steps = Array.from({ length: 97 }, (_, index) => index * 15);
    if (value !== undefined && !steps.includes(value)) steps.push(value);
    return `<select name="${name}" aria-label="${label}">${options([...(value === undefined || name.startsWith('b') ? [['', '–']] : []), ...steps.sort((a, b) => a - b).map(minute => [time(minute), time(minute)])], value === undefined ? '' : time(value))}</select>`;
  };
  root.innerHTML = `${owner ? `<a class="back" href="#settings/team">${icon('back')}Meeskond</a>` : ''}${pageHead(owner ? esc(person.name) : 'Minu graafik')}
    <div class="cards"><section class="panel wide"><h2>Töönädal</h2><form id="week"><div class="week-table">${weekOrder.map(day => {
      const h = person.hours.find(x => x.weekday === day), b = person.breaks.find(x => x.weekday === day);
      return `<fieldset class="week-row"${h ? '' : ' data-off'}><legend class="sr">${weekdays[day]}</legend>${owner ? check(`on-${day}`, weekdays[day], Boolean(h)) : `<strong>${weekdays[day]}</strong>`}
        <span class="week-times">${owner ? `${timeInput(`start-${day}`, 'Algus', h?.start ?? 540)}<span>–</span>${timeInput(`end-${day}`, 'Lõpp', h?.end ?? 1020)}` : h ? `${time(h.start)}–${time(h.end)}` : ''}</span>
        <span class="week-break"><span>Paus</span>${timeInput(`bstart-${day}`, 'Pausi algus', b?.start)}<span>–</span>${timeInput(`bend-${day}`, 'Pausi lõpp', b?.end)}</span><span class="week-off">Vaba päev</span></fieldset>`;
    }).join('')}</div><p class="muted">${owner ? 'Jäta paus tühjaks, kui seda pole.' : 'Tööaega muudab omanik. Pausid saad ise määrata, tühi väli tähendab, et pausi pole.'}</p>${formEnd('Salvesta töönädal')}</form></section>
    <section class="panel"><h2>Puhkus ja vabad päevad</h2>${person.timeOff.length ? `<ul class="rows">${person.timeOff.map(x => `<li><span>${range(x)}</span><button type="button" class="quiet" data-remove-off="${x.id}">Eemalda</button></li>`).join('')}</ul>` : ''}
      <form id="off" class="stack"><div class="pair">${dateField('firstDay', 'Esimene päev', { min: settings.today })}${dateField('lastDay', 'Viimane päev', { min: settings.today })}</div>${formEnd('Lisa vabad päevad')}</form></section>
    ${owner ? `<section class="panel"><h2>Inimene ja teenused</h2><form id="person" class="stack">${field('name', 'Nimi', person.name, { attrs: 'maxlength="100"' })}${field('title', 'Amet', person.title, { required: false, attrs: 'maxlength="100"' })}
      <fieldset><legend>Teenused</legend>${data.services.map(s => check(`service-${s.id}`, esc(s.name), catalog.assignments.some(a => a.employee === person.id && a.service === s.id))).join('') || '<p class="muted">Lisa teenused lehel Teenused.</p>'}</fieldset>
      ${check('active', 'Aktiivne', Boolean(person.active), 'Mitteaktiivse inimese juurde ei saa broneerida ja ta ei saa sisse logida.')}${formEnd('Salvesta')}</form></section>` : ''}
    <section class="panel"><h2>Veebibroneerimise reeglid</h2><form id="policy" class="stack">${number('minNoticeHours', 'Mitu tundi ette peab broneerima', person.minNoticeHours, { max: 720 })}
      ${number('maxAdvanceDays', 'Mitu päeva ette saab broneerida', person.maxAdvanceDays, { max: 730, required: false, hint: 'Tühi väli tähendab, et piirangut pole.' })}${check('allowSameDay', 'Samaks päevaks saab broneerida', Boolean(person.allowSameDay))}${formEnd('Salvesta reeglid')}</form></section>
    <section class="panel"><h2>Lisa aegu tänaseks</h2><p>Avab tänaseks lisaaja, ka väljaspool tavalist tööaega.</p>${person.openings.length ? `<ul class="rows">${person.openings.map(x => `<li><span>${time(x.start)}–${time(x.end)}</span><button type="button" class="quiet" data-close-opening="${x.id}">Eemalda</button></li>`).join('')}</ul>` : ''}
      ${person.active ? `<form id="open" class="stack"><div class="pair">${field('start', 'Algus', '', { type: 'time' })}${field('end', 'Lõpp', '', { type: 'time' })}</div>${formEnd('Ava aeg')}</form>` : '<p class="muted">Mitteaktiivse inimese aegu ei saa avada.</p>'}</section>
    <section class="panel"><h2>Teavitused</h2><form id="notify" class="stack">${field('email', 'E-post uute broneeringute jaoks', person.notificationEmail, { type: 'email', required: false, attrs: 'maxlength="254" autocomplete="email"' })}${formEnd('Salvesta e-post')}</form></section>
    ${owner ? `<section class="panel"><h2>Sisselogimine</h2>${accounts.map(a => `<div class="account"><p>${esc(a.email)}</p><button type="button" class="secondary" data-reset="${a.id}">Loo uue parooli link</button></div>`).join('')}
      ${accounts.length ? '' : `<p>Loo konto, et ${esc(person.name)} näeks oma kalendrit ja saaks aegu lisada.</p><form id="account" class="stack">${field('email', 'E-post', '', { type: 'email', attrs: 'autocomplete="off"' })}${field('password', 'Esialgne parool', '', { type: 'password', attrs: 'minlength="10" autocomplete="new-password"', hint: 'Vähemalt 10 märki.' })}${formEnd('Loo konto')}</form>`}</section>` : ''}</div>`;
  const q = selector => root.querySelector(selector);
  for (const row of root.querySelectorAll('.week-row')) row.querySelector('[type="checkbox"]')?.addEventListener('change', event => row.toggleAttribute('data-off', !event.target.checked));
  onSubmit(q('#week'), async v => {
    const days = weekOrder.filter(day => owner ? v[`on-${day}`] : person.hours.some(h => h.weekday === day)).map(day => {
      const from = v[`bstart-${day}`], to = v[`bend-${day}`];
      if (Boolean(from) !== Boolean(to)) throw new Error(`${weekdays[day]}: sisesta pausi algus ja lõpp või jäta mõlemad tühjaks.`);
      const pause = from ? { start: toMinutes(from), end: toMinutes(to) } : undefined;
      if (!owner) return { weekday: day, pause };
      if (!v[`start-${day}`] || !v[`end-${day}`] || v[`start-${day}`] >= v[`end-${day}`]) throw new Error(`${weekdays[day]}: tööpäeva lõpp peab olema pärast algust.`);
      return { weekday: day, start: toMinutes(v[`start-${day}`]), end: toMinutes(v[`end-${day}`]), pause };
    });
    if (owner) await save({ days }, 'Töönädal on salvestatud.', 'week-hours');
    else await save({ action: 'breaks', days: days.filter(d => d.pause).map(d => ({ weekday: d.weekday, ...d.pause })) }, 'Pausid on salvestatud.');
  });
  onSubmit(q('#off'), ({ firstDay, lastDay }) => addTimeOff(person.id, firstDay, lastDay));
  onSubmit(q('#policy'), v => save({ action: 'policy', minNoticeHours: Number(v.minNoticeHours), allowSameDay: Boolean(v.allowSameDay), maxAdvanceDays: v.maxAdvanceDays === '' ? null : Number(v.maxAdvanceDays) }, 'Reeglid on salvestatud.'));
  onSubmit(q('#notify'), v => save({ action: 'notification', email: v.email }, 'E-post on salvestatud.'));
  if (q('#open')) onSubmit(q('#open'), v => save({ action: 'open-today', start: toMinutes(v.start), end: toMinutes(v.end) }, 'Aeg on avatud.'));
  onClick(root, '[data-close-opening]', button => save({ action: 'close-today', opening: Number(button.dataset.closeOpening) }, 'Lisaaeg on eemaldatud.'));
  onClick(root, '[data-remove-off]', button => save({ action: 'remove-time-off', timeOff: Number(button.dataset.removeOff) }, 'Vabad päevad on eemaldatud.'));
  if (!owner) return;
  onSubmit(q('#person'), async v => {
    if (person.active && !v.active && !await ask('Kas muudad inimese mitteaktiivseks?', 'Ta logitakse kohe välja ja tema juurde ei saa enam broneerida. Olemasolevad broneeringud jäävad alles.', 'Muuda mitteaktiivseks')) return;
    await api('employee', { id: person.id, name: v.name, title: v.title.trim(), active: Boolean(v.active), services: checkedIds(v, 'service-') });
    await refresh('Andmed on salvestatud.');
  });
  if (q('#account')) onSubmit(q('#account'), v => save({ email: v.email, password: v.password }, 'Konto on loodud.', 'staff-account'));
  bindResetLinks(root);
}
export function bindResetLinks(root) {
  onClick(root, '[data-reset]', async button => {
    const { link } = await api('reset-link', { user: Number(button.dataset.reset) });
    const box = document.createElement('div');
    box.innerHTML = `<label class="field"><span>Uue parooli link</span><input type="url" readonly value="${esc(new URL(link, location.origin))}"><small>Kehtib 24 tundi ja ühe korra. Saada see ainult konto omanikule.</small></label>`;
    button.replaceWith(box);
    box.querySelector('input').select();
  });
}
async function addTimeOff(employee, firstDay, lastDay) {
  const { conflicts } = await api('calendar-settings', { action: 'time-off', employee, firstDay, lastDay });
  await refresh(conflicts ? `Vabad päevad on lisatud. Selles vahemikus on juba ${conflicts === 1 ? 'üks broneering' : `${conflicts} broneeringut`}, vaata kalendrist üle.` : 'Vabad päevad on lisatud.');
}

function roomsTab(box, { rooms }) {
  box.innerHTML = `<div class="section-head"><p>Kui ruume on vähem kui töötajaid, hoolitseb AJORA, et ühte ruumi ei tekiks kahte broneeringut korraga.</p><button type="button" id="add">${icon('plus')}Lisa ruum</button></div>
    ${rooms.length ? `<ul class="rows">${rooms.map(r => `<li><button type="button" class="row-button${r.active ? '' : ' faded'}" data-edit="${r.id}"><span><strong>${esc(r.name)}</strong>${r.active ? '' : '<small>Pole kasutusel</small>'}</span>${icon('next')}</button></li>`).join('')}</ul>` : '<p class="empty">Ruume pole lisatud. Kui igal töötajal on oma koht, pole neid vaja.</p>'}`;
  const edit = (r = {}) => {
    const sheet = openSheet(r.id ? 'Muuda ruumi' : 'Uus ruum', `<form class="stack">${field('name', 'Nimi', r.name, { attrs: 'maxlength="100"' })}${r.id ? check('active', 'Ruum on kasutusel', Boolean(r.active)) : ''}<p class="muted">Vali seejärel teenuse juures, millised ruumid sellele sobivad.</p>${formEnd('Salvesta ruum')}</form>`);
    onSubmit(sheet.querySelector('form'), async v => { await api('room', { id: r.id, name: v.name, active: r.id ? Boolean(v.active) : true }); sheet.close(); await refresh('Ruum on salvestatud.'); });
  };
  onClick(box, '#add', () => edit());
  onClick(box, '[data-edit]', button => edit(rooms.find(r => r.id === Number(button.dataset.edit))));
}

async function companyTab(box, data, current) {
  const { business, logo } = app.catalog;
  const settings = await api('calendar-settings');
  if (!current()) return;
  const link = `${location.origin}/?company=${encodeURIComponent(business.slug)}#book`;
  box.innerHTML = `<div class="cards"><section class="panel wide share"><div><h2>Sinu broneerimisleht</h2><p>Pane see link oma Instagrami, Facebooki ja kodulehele.</p><code>${esc(link)}</code></div><div class="form-actions"><button type="button" id="copy">Kopeeri link</button><a class="button secondary" href="#book">Vaata lehte</a></div></section>
    <section class="panel"><h2>Välimus</h2><div class="themes" role="group" aria-label="Värv">${themes.map(([id, name]) => `<button type="button" class="theme" data-theme-pick="${id}" data-theme="${id}" aria-pressed="${business.theme === id}"><i></i>${name}</button>`).join('')}</div>
      <h3>Logo</h3>${logo ? `<img class="logo-preview" src="/logo?company=${encodeURIComponent(business.slug)}&v=${logo}" alt="Praegune logo">` : '<p class="muted">Logo ilmub broneerimislehe päisesse.</p>'}
      <div class="form-actions"><label class="button secondary">Vali pilt<input type="file" id="logo" class="sr" accept="image/png,image/jpeg,image/webp"></label>${logo ? '<button type="button" class="quiet" id="remove-logo">Eemalda logo</button>' : ''}</div></section>
    <section class="panel"><h2>Kontakt</h2><form id="contact" class="stack">${field('address', 'Aadress', business.address, { required: false, attrs: 'maxlength="250" autocomplete="street-address"' })}${field('phone', 'Telefon', business.phone, { type: 'tel', required: false, attrs: 'maxlength="32"' })}${field('email', 'E-post', business.email, { type: 'email', required: false, attrs: 'maxlength="254"' })}
      ${area('privacy', 'Andmekaitse info klientidele', business.privacy, { rows: 5, max: 5000, hint: 'Kes andmete eest vastutab ja kui kaua neid hoitakse. Klient näeb seda andmekaitse lehel.' })}${formEnd('Salvesta kontakt')}</form></section>
    <section class="panel"><h2>Suletud päevad</h2><form id="holidays">${check('closeOnHolidays', 'Riigipühadel suletud', settings.closeOnHolidays)}${formEnd('Salvesta')}</form>
      ${settings.closures.length ? `<ul class="rows">${settings.closures.map(x => `<li><span>${dateLabel(x.firstDay)}${x.lastDay === x.firstDay ? '' : ` – ${dateLabel(x.lastDay)}`}</span><button type="button" class="quiet" data-remove="${x.id}">Eemalda</button></li>`).join('')}</ul>` : ''}
      <h3>Lisa muu suletud aeg</h3><form id="closure" class="stack"><div class="pair">${dateField('firstDay', 'Esimene päev', { min: settings.today })}${dateField('lastDay', 'Viimane päev', { min: settings.today })}</div>${formEnd('Lisa suletud aeg')}</form></section></div>`;
  const q = selector => box.querySelector(selector);
  onClick(box, '#copy', async () => { await navigator.clipboard.writeText(link); toast('Link on kopeeritud.'); });
  onClick(box, '[data-theme-pick]', async button => { await api('branding', { theme: button.dataset.themePick }); await refresh('Värv on muudetud.'); });
  onClick(box, '#remove-logo', async () => { await api('branding', { logo: null }); await refresh('Logo on eemaldatud.'); });
  q('#logo').addEventListener('change', async event => {
    const [file] = event.target.files;
    if (!file) return;
    try { await api('branding', { logo: await shrink(file) }); await refresh('Logo on lisatud.'); }
    catch (error) { toast(error.message, true); }
  });
  onSubmit(q('#contact'), async v => { await api('business-address', { address: v.address.trim(), phone: v.phone.trim(), email: v.email, privacy: v.privacy.trim() }); await refresh('Kontakt on salvestatud.'); });
  onSubmit(q('#holidays'), async v => { await api('calendar-settings', { employee: null, action: 'holidays', closeOnHolidays: Boolean(v.closeOnHolidays) }); await refresh('Salvestatud.'); });
  onSubmit(q('#closure'), v => addTimeOff(null, v.firstDay, v.lastDay));
  onClick(box, '[data-remove]', async button => { await api('calendar-settings', { employee: null, action: 'remove-time-off', timeOff: Number(button.dataset.remove) }); await refresh('Suletud aeg on eemaldatud.'); });
}
// Vähendab logo enne saatmist, et lehed avaneksid kiiresti.
async function shrink(file) {
  let image;
  try { image = await createImageBitmap(file); } catch { throw new Error('Seda pilti ei saa avada. Vali PNG, JPG või WebP fail.'); }
  const scale = Math.min(1, 320 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  const png = canvas.toDataURL('image/png').split(',')[1];
  return png.length < 250000 ? png : canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
}
