// Ettevõtte seaded: teenused, meeskond, ruumid ja ettevõtte andmed. Teenindaja näeb siit oma profiili.
import { app, api, avatar, durationOptions, durationOf, offer, priceOf, shrinkImage, bindGroupChecks, byCategory, price, serviceChecks, area, ask, check, checkedIds, count, dateField, dateLabel, duration, esc, euros, field, formEnd, icon, money, number, onClick, onSubmit, openSheet, options, pageHead, refresh, time, toast, toCents, toMinutes, tone, weekOrder, weekdays } from './core.js';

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
  const { services, employees, rooms, serviceRooms, products, serviceProducts, addons, serviceAddons } = data;
  const { assignments } = app.catalog;
  const doing = service => employees.filter(e => assignments.some(a => a.employee === e.id && a.service === service.id));
  const offers = s => doing(s).length ? doing(s).map(e => offer(s, e.id)) : [s];
  const row = s => {
    const people = doing(s);
    return `<li><button type="button" class="row-button${s.active ? '' : ' faded'}" data-edit="${s.id}"><span><strong>${esc(s.name)}</strong><small>${durationOf(offers(s))}${s.active ? '' : ', peidetud'}</small></span>
      <span class="avatars">${people.length ? people.slice(0, 4).map(e => `${avatar(e, 'small')}`).join('') : '<span class="badge warn">Tegijat pole</span>'}</span>${offers(s).some(x => x.priced) ? `<b>${priceOf(offers(s))}</b>` : '<span class="badge warn">Hind puudu</span>'}</button></li>`;
  };
  const visible = services.filter(s => s.active), hidden = services.filter(s => !s.active), unpriced = visible.filter(s => !offers(s).some(x => x.priced)).length;
  // Kuni rühmadega teenuseid pole, on valmis nimekiri lehe alguses.
  const importFirst = !services.some(s => s.category);
  const importPanel = `<section class="panel"><h2>Ilusalongi teenuste nimekiri</h2><p>Lisa korraga küünte, pediküüri, ripsmete, massaaži ja teised teenused. Sama nimega teenust kaks korda ei lisata.</p><button type="button" class="secondary" id="import">Lisa valmis nimekiri</button></section>`;
  box.innerHTML = (importFirst ? importPanel : '') + `<div class="section-head"><p>Siit valib klient, mida broneerida. Muutmiseks või kustutamiseks klõpsa teenusel.</p><div class="form-actions">${services.length ? '<button type="button" class="secondary" id="prices">Hinnad ja kestused</button>' : ''}<button type="button" id="add">${icon('plus')}Lisa teenus</button></div></div>
    ${unpriced ? `<p class="note warn">${unpriced === 1 ? 'Ühel teenusel' : `${unpriced} teenusel`} pole hinda. Klient näeb seni teksti „Hind täpsustamisel“.</p>` : ''}
    ${byCategory(visible).map(([category, items]) => `<details class="service-group" ${visible.length < 9 ? 'open' : ''}><summary><span>${esc(category)}</span><small>${count(items.length, 'teenus', 'teenust')}</small></summary><ul class="rows">${items.map(row).join('')}</ul></details>`).join('') || '<p class="empty">Teenuseid pole veel lisatud.</p>'}
    ${hidden.length ? `<details class="service-group"><summary><span>Peidetud</span><small>${count(hidden.length, 'teenus', 'teenust')}</small></summary><ul class="rows">${hidden.map(row).join('')}</ul></details>` : ''}
    <div class="cards service-tools"><section class="panel"><h2>Lisavalikud</h2><p class="muted">Klient saab need teenusele juurde valida, näiteks prantsuse maniküür.</p>${addons.length ? `<ul class="rows">${addons.map(a => `<li><button type="button" class="row-button${a.active ? '' : ' faded'}" data-addon="${a.id}"><span><strong>${esc(a.name)}</strong><small>+${duration(a.minutes)}${a.active ? '' : ', peidetud'}</small></span>${a.cents === null ? '<span class="badge warn">Hind puudu</span>' : `<b>+${money(a.cents)}</b>`}</button></li>`).join('')}</ul>` : ''}<button type="button" class="secondary" id="add-addon">Lisa lisavalik</button></section>
    ${importFirst ? '' : importPanel}</div>`;
  onClick(box, '#import', () => {
    const groups = ['Küüned', 'Pediküür', 'Ripsmed ja kulmud', 'Depilatsioon', 'Massaaž', 'Kehahooldus', 'Näohooldus'], people = employees.filter(e => e.active);
    const sheet = openSheet('Lisa valmis nimekiri', `<form class="stack"><p>Vali, kes milliseid teenuseid teeb. Saad seda hiljem muuta.</p>${people.length ? groups.map((g, i) => `<fieldset><legend>${g}</legend><div class="inline-checks">${people.map(e => check(`p-${i}-${e.id}`, esc(e.name), people.length === 1)).join('')}</div></fieldset>`).join('') : '<p class="note warn">Inimesi pole veel lisatud. Võid nimekirja lisada kohe ja tegijad hiljem valida.</p>'}
      ${services.length ? check('hideOthers', 'Peida senised teenused, mida nimekirjas pole', false, 'Olemasolevad broneeringud jäävad alles.') : ''}<p class="muted">Hinnad jäävad tühjaks ja kestused on esialgsed. Määra need pärast korraga.</p>${formEnd('Lisa teenused')}</form>`);
    onSubmit(sheet.querySelector('form'), async v => {
      const { added } = await api('import-services', { hideOthers: Boolean(v.hideOthers), people: Object.fromEntries(groups.map((g, i) => [g, checkedIds(v, `p-${i}-`)])) });
      sheet.close();
      await refresh(added ? `Lisatud on ${count(added, 'teenus', 'teenust')}. Nüüd määra hinnad.` : 'Kõik need teenused on juba olemas.');
    });
  });
  onClick(box, '#prices', () => priceSheet({ services: visible, addons: addons.filter(a => a.active), employees }));
  const editAddon = (a = {}) => {
    const sheet = openSheet(a.id ? 'Muuda lisavalikut' : 'Uus lisavalik', `<form class="stack">${field('name', 'Nimi', a.name, { attrs: 'maxlength="100"' })}<div class="pair"><label class="field"><span>Lisaaeg</span><select name="minutes">${durationOptions(a.minutes ?? 0, { min: 0, max: 240 })}</select></label>${euros('price', 'Lisahind eurodes', a.cents, { required: false })}</div>
      <fieldset><legend>Milliste teenuste juures?</legend>${serviceChecks(visible, s => serviceAddons.some(x => x.service === s.id && x.addon === a.id))}</fieldset>${a.id ? check('active', 'Kliendid saavad seda valida', Boolean(a.active)) : ''}${formEnd('Salvesta lisavalik')}</form>${a.id ? '<div class="sheet-foot"><button type="button" class="quiet danger-text" data-delete>Kustuta lisavalik</button></div>' : ''}`);
    onClick(sheet, '[data-delete]', async () => {
      if (!await ask('Kas kustutad lisavaliku?', `${a.name} kaob teenuste juurest. Olemasolevad broneeringud ei muutu.`, 'Kustuta lisavalik')) return;
      await api('delete-addon', { id: a.id });
      sheet.close();
      await refresh('Lisavalik on kustutatud.');
    });
    bindGroupChecks(sheet);
    onSubmit(sheet.querySelector('form'), async v => {
      await api('addon', { id: a.id, name: v.name, minutes: Number(v.minutes), cents: v.price === '' ? null : toCents(v.price), services: checkedIds(v, 'service-'), active: a.id ? Boolean(v.active) : true });
      sheet.close();
      await refresh('Lisavalik on salvestatud.');
    });
  };
  onClick(box, '#add-addon', () => editAddon());
  onClick(box, '[data-addon]', button => editAddon(addons.find(a => a.id === Number(button.dataset.addon))));
  const edit = (s = {}) => {
    const categories = [...new Set(services.map(x => x.category).filter(Boolean))];
    const materials = products.filter(p => p.active || serviceProducts.some(x => x.service === s.id && x.product === p.id));
    const sheet = openSheet(s.id ? 'Muuda teenust' : 'Uus teenus', `<form class="stack">${field('name', 'Nimi', s.name, { attrs: 'maxlength="100"' })}
      <div class="pair"><label class="field"><span>Kestus</span><select name="minutes">${durationOptions(s.minutes ?? 60)}</select></label>${euros('price', 'Hind eurodes', s.priced ? s.cents : null, { required: false })}</div>
      ${area('description', 'Lühike kirjeldus kliendile', s.description, { rows: 2 })}
      ${field('category', 'Rühm', s.category, { required: false, attrs: 'maxlength="60" list="categories"', hint: 'Näiteks Küüned või Massaaž. Sama rühma teenused on kliendil koos.' })}<datalist id="categories">${categories.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
      <fieldset><legend>Kes seda teeb?</legend>${employees.map(e => check(`employee-${e.id}`, esc(e.name), s.id ? doing(s).includes(e) : employees.length === 1)).join('') || '<p class="muted">Lisa inimesed lehel Meeskond.</p>'}</fieldset>
      ${addons.length ? `<fieldset><legend>Lisavalikud</legend>${addons.map(a => check(`addon-${a.id}`, esc(a.name), serviceAddons.some(x => x.service === s.id && x.addon === a.id))).join('')}</fieldset>` : ''}
      ${rooms.length ? `<fieldset><legend>Sobivad ruumid</legend>${rooms.map(r => check(`room-${r.id}`, esc(r.name), serviceRooms.some(x => x.service === s.id && x.room === r.id))).join('')}<p class="muted">Kui ruumi pole valitud, ei piira ruumid seda teenust.</p></fieldset>` : ''}
      ${materials.length ? `<details><summary>Materjalikulu ühe külastuse kohta</summary>${materials.map(p => number(`product-${p.id}`, esc(p.name), serviceProducts.find(x => x.service === s.id && x.product === p.id)?.quantity ?? 0, { max: 1000 })).join('')}</details>` : ''}
      ${check('active', 'Kliendid näevad seda teenust', s.active !== 0)}${formEnd('Salvesta teenus')}</form>${s.id ? '<div class="sheet-foot"><button type="button" class="quiet danger-text" data-delete>Kustuta teenus</button></div>' : ''}`);
    onClick(sheet, '[data-delete]', async () => {
      if (!await ask('Kas kustutad teenuse?', `${s.name} kaob nimekirjast jäädavalt. Varasemad broneeringud ja aruanded jäävad alles.`, 'Kustuta teenus')) return;
      await api('delete-service', { id: s.id });
      sheet.close();
      await refresh('Teenus on kustutatud.');
    });
    onSubmit(sheet.querySelector('form'), async v => {
      await api('service', { id: s.id, name: v.name, minutes: Number(v.minutes), cents: v.price === '' ? null : toCents(v.price), addons: checkedIds(v, 'addon-'), description: v.description.trim(), category: v.category.trim(), active: Boolean(v.active),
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
    return `<li><a class="row-button${e.active ? '' : ' faded'}" href="#person/${e.id}">${avatar(e)}<span><strong>${esc(e.name)}</strong><small>${esc(e.title)}${e.active ? '' : ' Mitteaktiivne'}</small></span>${days ? `<small>${days} tööpäeva nädalas</small>` : '<span class="badge warn">Tööaeg määramata</span>'}${icon('next')}</a></li>`;
  }).join('')}</ul>` : '<p class="empty">Lisa meeskonda esimene inimene. Kui töötad üksi, lisa iseennast.</p>');
  onClick(box, '#add', () => {
    const { services } = app.catalog;
    const sheet = openSheet('Uus inimene', `<form class="stack">${field('name', 'Nimi', '', { attrs: 'maxlength="100"' })}${field('title', 'Amet', '', { required: false, attrs: 'maxlength="100"', hint: 'Näiteks küünetehnik. Klient näeb seda nime all.' })}
      ${services.length ? `<fieldset><legend>Teenused</legend>${serviceChecks(services, () => false)}</fieldset>` : ''}${check('standard', 'Tööaeg E–R 9.00–17.00', true, 'Saad seda kohe järgmisel lehel muuta.')}${formEnd('Lisa inimene')}</form>`);
    bindGroupChecks(sheet);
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
  const own = !idText;
  const person = settings.employees.find(e => e.id === (owner && idText ? Number(idText) : catalog.user.employee));
  if (!person && owner && own) {
    const people = settings.employees.filter(e => e.active);
    root.innerHTML = pageHead('Minu profiil') + (people.length ? `<section class="panel narrow"><h2>Kes sa meeskonnas oled?</h2><p>Siis on sinu teenused, hinnad ja tööaeg edaspidi siin.</p><div class="who-list">${people.map(e => `<button type="button" class="row-button" data-me="${e.id}">${avatar(e)}<span><strong>${esc(e.name)}</strong></span>${icon('next')}</button>`).join('')}</div></section>` : '<p class="empty">Lisa ennast kõigepealt lehel <a href="#settings/team">Meeskond</a>.</p>');
    onClick(root, '[data-me]', async button => { await api('my-employee', { employee: Number(button.dataset.me) }); await refresh('Profiil on valitud.'); });
    return;
  }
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
  root.innerHTML = `${own ? '' : `<a class="back" href="#settings/team">${icon('back')}Meeskond</a>`}${pageHead(own ? 'Minu profiil' : esc(person.name))}
    <div class="photo-row">${avatar(person, 'large')}<div><div class="form-actions"><label class="button secondary">${person.photo ? 'Vaheta foto' : 'Lisa foto'}<input type="file" id="photo" class="sr" accept="image/*"></label>${person.photo ? '<button type="button" class="quiet" id="remove-photo">Eemalda foto</button>' : ''}</div><p class="muted">Klient näeb fotot spetsialisti valides.</p>${owner && own ? '<button type="button" class="quiet not-me" id="not-me">See pole minu profiil</button>' : ''}</div></div>
    <div class="cards">${servicePanel(person, own)}<section class="panel wide online"><div><h2>Kes saab siia aegu panna?</h2><p>${person.online ? 'Kliendid näevad vabu aegu ja broneerivad ise. Sina saad aegu lisada alati, ka väljaspool tööaega.' : 'Ainult meeskond. Kliendid vabu aegu ei näe, aga sina saad kalendrisse aegu lisada iga päev.'}</p></div>
      <div class="segments" role="group" aria-label="Broneerimine"><button type="button" data-online="1" aria-pressed="${Boolean(person.online)}">Kliendid ja meie</button><button type="button" data-online="0" aria-pressed="${!person.online}">Ainult meie</button></div></section>
    ${settings.rooms.length ? `<section class="panel wide"><h2>${owner ? 'Ruum' : 'Minu ruum'}</h2><form id="rooms"><div class="inline-checks">${settings.rooms.filter(r => r.active || person.rooms.includes(r.id)).map(r => check(`room-${r.id}`, esc(r.name), person.rooms.includes(r.id))).join('')}</div>
      <p class="muted">Broneering saab ruumi automaatselt. Kui valid mitu, võtab AJORA vaba ruumi.</p>${formEnd('Salvesta ruum')}</form></section>` : ''}
    <section class="panel wide"><h2>${own ? 'Minu tavaline tööaeg' : 'Tavaline tööaeg'}</h2><form id="week"><div class="week-table">${weekOrder.map(day => {
      const h = person.hours.find(x => x.weekday === day), b = person.breaks.find(x => x.weekday === day);
      return `<fieldset class="week-row"${h ? '' : ' data-off'}><legend class="sr">${weekdays[day]}</legend>${check(`on-${day}`, weekdays[day], Boolean(h))}
        <span class="week-times">${timeInput(`start-${day}`, 'Algus', h?.start ?? 540)}<span>–</span>${timeInput(`end-${day}`, 'Lõpp', h?.end ?? 1020)}</span>
        <span class="week-break"><span>Paus</span>${timeInput(`bstart-${day}`, 'Pausi algus', b?.start)}<span>–</span>${timeInput(`bend-${day}`, 'Pausi lõpp', b?.end)}</span><span class="week-off">Vaba päev</span></fieldset>`;
    }).join('')}</div><p class="muted">See tööaeg kordub igal nädalal ja neil aegadel saavad kliendid ise broneerida. Kalendrisse saad aja panna ka muul ajal. Jäta paus tühjaks, kui seda pole.</p>${formEnd('Salvesta töönädal')}</form></section>
    <section class="panel"><h2>Puhkus ja vabad päevad</h2>${person.timeOff.length ? `<ul class="rows">${person.timeOff.map(x => `<li><span>${range(x)}</span><button type="button" class="quiet" data-remove-off="${x.id}">Eemalda</button></li>`).join('')}</ul>` : ''}
      <form id="off" class="stack"><div class="pair">${dateField('firstDay', 'Esimene päev', { min: settings.today })}${dateField('lastDay', 'Viimane päev', { min: settings.today })}</div>${formEnd('Lisa vabad päevad')}</form></section>
    ${owner ? `<section class="panel"><h2>Nimi ja amet</h2><form id="person" class="stack">${field('name', 'Nimi', person.name, { attrs: 'maxlength="100"' })}${field('title', 'Amet', person.title, { required: false, attrs: 'maxlength="100"' })}
      ${check('active', 'Aktiivne', Boolean(person.active), 'Mitteaktiivse inimese juurde ei saa broneerida ja ta ei saa sisse logida.')}${formEnd('Salvesta')}</form></section>` : ''}
    <section class="panel"><h2>Veebibroneerimise reeglid</h2><form id="policy" class="stack">${number('minNoticeHours', 'Mitu tundi ette peab broneerima', person.minNoticeHours, { max: 720 })}
      ${number('maxAdvanceDays', 'Mitu päeva ette saab broneerida', person.maxAdvanceDays, { max: 730, required: false, hint: 'Tühi väli tähendab, et piirangut pole.' })}${check('allowSameDay', 'Samaks päevaks saab broneerida', Boolean(person.allowSameDay))}${formEnd('Salvesta reeglid')}</form></section>
    <section class="panel"><h2>Lisa aegu tänaseks</h2><p>Avab klientidele tänaseks lisaaja, ka siis, kui muidu saab aegu lisada ainult meeskond.</p>${person.openings.length ? `<ul class="rows">${person.openings.map(x => `<li><span>${time(x.start)}–${time(x.end)}</span><button type="button" class="quiet" data-close-opening="${x.id}">Eemalda</button></li>`).join('')}</ul>` : ''}
      ${person.active ? `<form id="open" class="stack"><div class="pair">${field('start', 'Algus', '', { type: 'time' })}${field('end', 'Lõpp', '', { type: 'time' })}</div>${formEnd('Ava aeg')}</form>` : '<p class="muted">Mitteaktiivse inimese aegu ei saa avada.</p>'}</section>
    <section class="panel"><h2>Teavitused</h2><form id="notify" class="stack">${field('email', 'E-post uute broneeringute jaoks', person.notificationEmail, { type: 'email', required: false, attrs: 'maxlength="254" autocomplete="email"' })}${formEnd('Salvesta e-post')}</form></section>
    ${owner ? `<section class="panel"><h2>Sisselogimine</h2>${accounts.map(a => `<div class="account"><p>${esc(a.email)}</p><button type="button" class="secondary" data-reset="${a.id}">Loo uue parooli link</button></div>`).join('')}
      ${accounts.length ? '' : `<p>Loo konto, et ${esc(person.name)} näeks oma kalendrit ja saaks aegu lisada.</p><form id="account" class="stack">${field('email', 'E-post', '', { type: 'email', attrs: 'autocomplete="off"' })}${field('password', 'Esialgne parool', '', { type: 'password', attrs: 'minlength="10" autocomplete="new-password"', hint: 'Vähemalt 10 märki.' })}${formEnd('Loo konto')}</form>`}</section>` : ''}</div>`;
  const q = selector => root.querySelector(selector);
  for (const row of root.querySelectorAll('.week-row')) row.querySelector('[type="checkbox"]')?.addEventListener('change', event => row.toggleAttribute('data-off', !event.target.checked));
  onSubmit(q('#week'), async v => {
    const days = weekOrder.filter(day => v[`on-${day}`]).map(day => {
      const from = v[`bstart-${day}`], to = v[`bend-${day}`];
      if (Boolean(from) !== Boolean(to)) throw new Error(`${weekdays[day]}: sisesta pausi algus ja lõpp või jäta mõlemad tühjaks.`);
      const pause = from ? { start: toMinutes(from), end: toMinutes(to) } : undefined;
      if (!v[`start-${day}`] || !v[`end-${day}`] || v[`start-${day}`] >= v[`end-${day}`]) throw new Error(`${weekdays[day]}: tööpäeva lõpp peab olema pärast algust.`);
      return { weekday: day, start: toMinutes(v[`start-${day}`]), end: toMinutes(v[`end-${day}`]), pause };
    });
    await save({ days }, 'Töönädal on salvestatud.', 'week-hours');
  });
  q('#photo').addEventListener('change', async event => {
    const [file] = event.target.files;
    if (!file) return;
    try { await api('employee-photo', { employee: person.id, photo: await shrinkImage(file, { size: 400, square: true }) }); await refresh('Foto on lisatud.'); }
    catch (error) { toast(error.message, true); }
  });
  onClick(root, '#remove-photo', async () => { await api('employee-photo', { employee: person.id, photo: null }); await refresh('Foto on eemaldatud.'); });
  bindServicePanel(root, person);
  onClick(root, '#not-me', async () => { await api('my-employee', { employee: null }); await refresh(); });
  if (q('#rooms')) onSubmit(q('#rooms'), async v => {
    const { missing } = await api('calendar-settings', { employee: person.id, action: 'rooms', rooms: checkedIds(v, 'room-') });
    await refresh('Ruum on salvestatud.' + missingText(missing));
  });
  onClick(root, '[data-online]', button => save({ action: 'policy', minNoticeHours: person.minNoticeHours, allowSameDay: Boolean(person.allowSameDay), maxAdvanceDays: person.maxAdvanceDays, online: button.dataset.online === '1' }, button.dataset.online === '1' ? 'Kliendid saavad nüüd ise broneerida.' : 'Nüüd lisab aegu ainult meeskond.'));
  onSubmit(q('#off'), ({ firstDay, lastDay }) => addTimeOff(person.id, firstDay, lastDay));
  onSubmit(q('#policy'), v => save({ action: 'policy', minNoticeHours: Number(v.minNoticeHours), allowSameDay: Boolean(v.allowSameDay), maxAdvanceDays: v.maxAdvanceDays === '' ? null : Number(v.maxAdvanceDays) }, 'Reeglid on salvestatud.'));
  onSubmit(q('#notify'), v => save({ action: 'notification', email: v.email }, 'E-post on salvestatud.'));
  if (q('#open')) onSubmit(q('#open'), v => save({ action: 'open-today', start: toMinutes(v.start), end: toMinutes(v.end) }, 'Aeg on avatud.'));
  onClick(root, '[data-close-opening]', button => save({ action: 'close-today', opening: Number(button.dataset.closeOpening) }, 'Lisaaeg on eemaldatud.'));
  onClick(root, '[data-remove-off]', button => save({ action: 'remove-time-off', timeOff: Number(button.dataset.removeOff) }, 'Vabad päevad on eemaldatud.'));
  if (!owner) return;
  onSubmit(q('#person'), async v => {
    if (person.active && !v.active && !await ask('Kas muudad inimese mitteaktiivseks?', 'Ta logitakse kohe välja ja tema juurde ei saa enam broneerida. Olemasolevad broneeringud jäävad alles.', 'Muuda mitteaktiivseks')) return;
    await api('employee', { id: person.id, name: v.name, title: v.title.trim(), active: Boolean(v.active) });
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

const missingText = missing => missing ? ` ${missing === 1 ? 'Ühele tulevasele ajale' : `${missing} tulevasele ajale`} ruumi ei jätkunud, sest seal on juba teine töötaja. Vaata kalender üle.` : '';
function roomsTab(box, { rooms, employees, employeeRooms }) {
  const working = room => employees.filter(e => employeeRooms.some(x => x.room === room.id && x.employee === e.id));
  box.innerHTML = `<div class="section-head"><p>Vali, kes millises ruumis töötab. AJORA paneb ruumi broneeringule ise ja hoiab ära, et kaks töötajat samasse ruumi satuks.</p><button type="button" id="add">${icon('plus')}Lisa ruum</button></div>
    ${rooms.length ? `<ul class="rows">${rooms.map(r => `<li><button type="button" class="row-button${r.active ? '' : ' faded'}" data-edit="${r.id}"><span><strong>${esc(r.name)}</strong><small>${!r.active ? 'Pole kasutusel' : working(r).map(e => esc(e.name)).join(', ') || 'Töötajaid pole valitud'}</small></span><small>${r.daily ? 'Üks töötaja päevas' : 'Jagatakse kellaaegade kaupa'}</small>${icon('next')}</button></li>`).join('')}</ul>` : '<p class="empty">Ruume pole lisatud. Kui igal töötajal on oma koht, pole neid vaja.</p>'}`;
  const edit = (r = { daily: 1 }) => {
    const people = employees.filter(e => e.active || working(r).includes(e));
    const sheet = openSheet(r.id ? 'Muuda ruumi' : 'Uus ruum', `<form class="stack">${field('name', 'Nimi', r.name, { attrs: 'maxlength="100"' })}
      <fieldset><legend>Kes siin töötab?</legend>${people.map(e => check(`employee-${e.id}`, esc(e.name), working(r).includes(e))).join('') || '<p class="muted">Lisa inimesed lehel Meeskond.</p>'}</fieldset>
      ${check('daily', 'Ühel päeval kasutab ruumi üks töötaja', Boolean(r.daily), 'Kui ühel on seal sel päeval aeg, ei saa teised samale päevale aegu panna. Ilma linnukeseta võivad nad samal päeval töötada eri kellaaegadel.')}
      ${r.id ? check('active', 'Ruum on kasutusel', Boolean(r.active)) : ''}${formEnd('Salvesta ruum')}</form>`);
    onSubmit(sheet.querySelector('form'), async v => {
      const { missing } = await api('room', { id: r.id, name: v.name, daily: Boolean(v.daily), active: r.id ? Boolean(v.active) : true, employees: checkedIds(v, 'employee-') });
      sheet.close();
      await refresh('Ruum on salvestatud.' + missingText(missing));
    });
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
    try { await api('branding', { logo: await shrinkImage(file) }); await refresh('Logo on lisatud.'); }
    catch (error) { toast(error.message, true); }
  });
  onSubmit(q('#contact'), async v => { await api('business-address', { address: v.address.trim(), phone: v.phone.trim(), email: v.email, privacy: v.privacy.trim() }); await refresh('Kontakt on salvestatud.'); });
  onSubmit(q('#holidays'), async v => { await api('calendar-settings', { employee: null, action: 'holidays', closeOnHolidays: Boolean(v.closeOnHolidays) }); await refresh('Salvestatud.'); });
  onSubmit(q('#closure'), v => addTimeOff(null, v.firstDay, v.lastDay));
  onClick(box, '[data-remove]', async button => { await api('calendar-settings', { employee: null, action: 'remove-time-off', timeOff: Number(button.dataset.remove) }); await refresh('Suletud aeg on eemaldatud.'); });
}

// Hinnakiri: üldine või ühe inimese oma. Inimese tühi väli tähendab, et kehtib üldine hind ja kestus.
function priceSheet({ services, addons, employees = [], person = null }) {
  const { assignments, serviceAddons } = app.catalog;
  const people = employees.filter(e => e.active && assignments.some(a => a.employee === e.id));
  const sheet = openSheet('Hinnad ja kestused', '');
  let current = person;
  const euro = cents => cents == null ? '' : (cents / 100).toFixed(2);
  function draw() {
    const mine = current ? services.filter(s => assignments.some(a => a.employee === current.id && a.service === s.id)) : services;
    const extra = current ? addons.filter(a => serviceAddons.some(x => x.addon === a.id && mine.some(s => s.id === x.service))) : addons;
    const own = (kind, id) => kind === 's' ? assignments.find(a => a.employee === current.id && a.service === id) : app.catalog.employeeAddons.find(x => x.employee === current.id && x.addon === id);
    const line = (kind, item, min) => {
      const base = { minutes: item.minutes, cents: item.priced === 0 ? null : item.cents }, value = current ? own(kind, item.id) ?? {} : base;
      return `<div class="price-row"><span>${esc(item.name)}</span><select name="${kind}-m-${item.id}" aria-label="${esc(item.name)}: kestus">${durationOptions(value.minutes, { min, max: kind === 's' ? 720 : 240, blank: current ? base.minutes : null })}</select>
        <label><input type="number" name="${kind}-c-${item.id}" value="${euro(value.cents)}" ${current ? `placeholder="${euro(base.cents) || '–'}"` : ''} min="0" step="0.01" inputmode="decimal" aria-label="${esc(item.name)}: hind eurodes"><small>€</small></label></div>`;
    };
    sheet.querySelector('.sheet-body').innerHTML = `${people.length ? `<label class="field"><span>Kelle hinnakiri?</span><select id="whose">${options([[0, 'Üldine hinnakiri'], ...people.map(e => [e.id, e.name])], current?.id ?? 0)}</select></label>` : ''}
      <form class="stack price-list"><p class="muted">${current ? 'Hall väärtus on üldine hind või kestus. Muuda ainult neid, mis erinevad.' : 'Kehtib kõigile, kellel pole oma hinda. Kui hind on igal pool tühi, näeb klient teksti „Hind täpsustamisel“.'}</p>
      ${byCategory(mine).map(([category, items]) => `<section><h3>${esc(category)}</h3>${items.map(s => line('s', s, 5)).join('')}</section>`).join('') || '<p class="empty">Teenuseid pole valitud.</p>'}${extra.length ? `<section><h3>Lisavalikud</h3>${extra.map(a => line('a', a, 0)).join('')}</section>` : ''}${formEnd('Salvesta hinnakiri')}</form>`;
    const form = sheet.querySelector('form');
    let dirty = false;
    form.addEventListener('input', () => { dirty = true; });
    sheet.querySelector('#whose')?.addEventListener('change', async event => {
      const next = people.find(e => e.id === Number(event.target.value)) ?? null;
      if (dirty && !await ask('Kas jätad muudatused salvestamata?', 'Selle hinnakirja muudatused lähevad kaotsi.', 'Ära salvesta')) { event.target.value = current?.id ?? 0; return; }
      current = next;
      draw();
    });
    onSubmit(form, async v => {
      const read = (kind, list) => list.map(x => ({ id: x.id, minutes: v[`${kind}-m-${x.id}`] === '' ? null : Number(v[`${kind}-m-${x.id}`]), cents: v[`${kind}-c-${x.id}`] === '' ? null : toCents(v[`${kind}-c-${x.id}`]) }));
      const list = { services: read('s', mine), addons: read('a', extra) };
      if (current) await api('employee-prices', { employee: current.id, ...list }); else await api('price-list', list);
      sheet.close();
      await refresh(current ? `${current.name}: hinnakiri on salvestatud.` : 'Hinnakiri on salvestatud.');
    });
  }
  draw();
}

// Profiili tähtsaim osa: mida inimene teeb, aeg kliendile, oma tööaeg ja hind.
function servicePanel(person, own) {
  const { services, addons, serviceAddons, assignments, employeeAddons } = app.catalog;
  if (!services.length) return '<section class="panel wide"><h2>Teenused ja hinnad</h2><p class="muted">Teenuseid pole veel lisatud. Omanik saab need lisada lehel Seaded → Teenused.</p></section>';
  const euro = cents => cents == null ? '' : (cents / 100).toFixed(2);
  const input = (name, label, unit, value, placeholder, limits) => `<label><span>${label}</span><span class="unit"><input type="number" name="${name}" value="${value ?? ''}" placeholder="${placeholder}" ${limits}><small>${unit}</small></span></label>`;
  const pick = (name, label, value, blank, limits) => `<label><span>${label}</span><select name="${name}">${durationOptions(value, { ...limits, blank })}</select></label>`;
  const line = s => {
    const a = assignments.find(x => x.employee === person.id && x.service === s.id);
    return `<div class="offer" data-service="${s.id}">${check(`do-${s.id}`, esc(s.name), Boolean(a))}<div class="offer-fields">${pick(`m-${s.id}`, 'Aeg kliendile', a?.minutes, s.minutes)}
      ${pick(`w-${s.id}`, 'Minu tööaeg', a?.work, a?.minutes ?? s.minutes, { max: 960 })}${input(`c-${s.id}`, 'Hind', '€', euro(a?.cents), s.priced === 0 ? '–' : euro(s.cents), 'min="0" step="0.01" inputmode="decimal"')}</div></div>`;
  };
  const extra = addons.map(a => {
    const x = employeeAddons.find(item => item.employee === person.id && item.addon === a.id), to = serviceAddons.filter(link => link.addon === a.id).map(link => link.service);
    return to.length ? `<div class="offer addon-offer"><strong>${esc(a.name)}</strong><div class="offer-fields">${pick(`am-${a.id}`, 'Lisaaeg', x?.minutes, a.minutes, { min: 0, max: 240 })}${input(`ac-${a.id}`, 'Lisahind', '€', euro(x?.cents), a.cents === null ? '–' : euro(a.cents), 'min="0" step="0.01" inputmode="decimal"')}</div></div>` : '';
  }).join('');
  return `<section class="panel wide"><h2>${own ? 'Minu teenused ja hinnad' : 'Teenused ja hinnad'}</h2><p class="muted">Märgi teenused, mida ${own ? 'sa teed' : 'see inimene teeb'}. <b>Aeg kliendile</b> on see, mida klient näeb. <b>Minu tööaeg</b> läheb kalendris kinni ja võib olla pikem, näiteks koristamise jaoks. Hall väärtus on üldine ja kehtib seni, kuni valid enda oma.</p>
    <form id="offers">${byCategory(services).map(([category, items]) => `<details class="service-group" data-group><summary><span>${esc(category)}</span><small data-chosen></small></summary><button type="button" class="quiet" data-all>Vali kõik</button>${items.map(line).join('')}</details>`).join('')}
    ${extra ? `<details class="service-group"><summary><span>Lisavalikud</span></summary>${extra}</details>` : ''}${formEnd('Salvesta teenused ja hinnad')}</form></section>`;
}
function bindServicePanel(root, person) {
  const form = root.querySelector('#offers');
  if (!form) return;
  const { services, addons } = app.catalog;
  for (const group of form.querySelectorAll('[data-group]')) {
    const boxes = [...group.querySelectorAll('[type="checkbox"]')], all = group.querySelector('[data-all]');
    const show = () => { const on = boxes.filter(b => b.checked).length; group.querySelector('[data-chosen]').textContent = `${on}/${boxes.length} valitud`; all.textContent = on === boxes.length ? 'Eemalda kõik' : 'Vali kõik'; };
    all.addEventListener('click', () => { const on = !boxes.every(b => b.checked); for (const b of boxes) b.checked = on; show(); });
    group.addEventListener('change', show);
    show();
  }
  // Valimata tööaja vihjeks on alati kliendile näidatav aeg.
  for (const service of services) form.elements[`m-${service.id}`].addEventListener('change', event => { form.elements[`w-${service.id}`].options[0].textContent = duration(Number(event.target.value) || service.minutes); });
  onSubmit(form, async v => {
    const minutes = name => v[name] === '' || v[name] === undefined ? null : Number(v[name]), cents = name => v[name] === '' || v[name] === undefined ? null : toCents(v[name]);
    await api('employee-services', { employee: person.id, services: services.filter(s => v[`do-${s.id}`]).map(s => ({ id: s.id, minutes: minutes(`m-${s.id}`), work: minutes(`w-${s.id}`), cents: cents(`c-${s.id}`) })),
      addons: addons.filter(a => form.elements[`am-${a.id}`]).map(a => ({ id: a.id, minutes: minutes(`am-${a.id}`), cents: cents(`ac-${a.id}`) })) });
    await refresh('Teenused ja hinnad on salvestatud.');
  });
}
