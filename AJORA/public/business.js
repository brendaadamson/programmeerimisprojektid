// Omaniku igapäevased lehed: kliendid, ladu ja aruanded.
import { app, api, price, ask, check, count, dateField, dateLabel, download, esc, euros, field, formEnd, icon, initials, money, monthName, number, onClick, onSubmit, openSheet, options, pageHead, refresh, table, time, toast, toCents, tone } from './core.js';
import { newBooking } from './calendar.js';
import { bindResetLinks } from './settings.js';

const movementNames = { purchase: 'Ost', sale: 'Müük', consumption: 'Teenuse kulu', count: 'Inventuur' };
let clientSearch = '';

export async function clientsPage(root, current) {
  const [{ clients }, bookings] = await Promise.all([api('manage'), api('bookings')]);
  if (!current()) return;
  const name = c => c.firstName ? `${c.firstName} ${c.lastName}` : c.email ?? 'Nimeta klient';
  clients.sort((a, b) => name(a).localeCompare(name(b), 'et'));
  root.innerHTML = pageHead('Kliendid') + (clients.length ? `<label class="field search"><span class="sr">Otsi klienti</span><input type="search" placeholder="Otsi nime, telefoni või e-posti järgi" value="${esc(clientSearch)}"></label><ul class="rows" id="list"></ul>` : '<p class="empty">Kliendid ilmuvad siia pärast esimest broneeringut.</p>');
  if (!clients.length) return;
  const input = root.querySelector('[type="search"]');
  const draw = () => {
    clientSearch = input.value;
    const text = clientSearch.trim().toLowerCase();
    const found = clients.filter(c => `${name(c)} ${c.phone ?? ''} ${c.email ?? ''}`.toLowerCase().includes(text));
    root.querySelector('#list').innerHTML = found.slice(0, 200).map(c => `<li><button type="button" class="row-button" data-client="${c.id}"><span class="avatar ${tone(c.id)}">${esc(initials(name(c)))}</span><span><strong>${esc(name(c))}</strong><small>${esc(c.phone ?? '')}</small></span>${c.regular ? '<span class="badge brand">Püsiklient</span>' : ''}<small>${count(c.visits, 'külastus', 'külastust')}</small></button></li>`).join('') || '<li class="empty">Sellist klienti ei leitud.</li>';
    onClick(root, '[data-client]', button => open(clients.find(c => c.id === Number(button.dataset.client))));
  };
  input.addEventListener('input', draw);
  draw();
  function open(c) {
    const history = bookings.filter(b => b.client === c.id);
    const sheet = openSheet(name(c), `<div class="contacts">${c.phone ? `<a href="tel:${esc(c.phone.replace(/[^+\d]/g, ''))}">${icon('phone')}${esc(c.phone)}</a>` : ''}${c.email ? `<a href="mailto:${esc(c.email)}">${icon('mail')}${esc(c.email)}</a>` : ''}</div>
      <div class="form-actions"><button type="button" data-book>${icon('plus')}Uus broneering</button><button type="button" class="secondary" data-regular>${c.regular ? 'Eemalda püsikliendi märge' : 'Märgi püsikliendiks'}</button></div>
      <h3>Ajalugu</h3>${history.length ? `<ul class="rows">${history.slice(0, 30).map(b => `<li><span><strong>${esc(b.serviceName)}</strong><small>${dateLabel(b.day)} kell ${time(b.start)}, ${esc(b.employeeName)}</small></span><small>${b.status === 'cancelled' ? 'Tühistatud' : b.visit === 'noshow' ? 'Ei ilmunud' : price(b)}</small></li>`).join('')}</ul>` : '<p class="empty">Broneeringuid pole.</p>'}
      <details><summary>Muuda andmeid</summary><form class="stack"><div class="pair">${field('firstName', 'Eesnimi', c.firstName, { attrs: 'maxlength="100"' })}${field('lastName', 'Perekonnanimi', c.lastName, { attrs: 'maxlength="100"' })}</div>
        ${field('phone', 'Telefon', c.phone, { type: 'tel', attrs: 'maxlength="32"' })}${field('email', 'E-post', c.email, { type: 'email', required: !c.guest, attrs: 'maxlength="254"' })}${dateField('birthDate', 'Sünnikuupäev', { value: c.birthDate ?? '', min: '1900-01-01', max: app.catalog.today, required: false })}${formEnd('Salvesta andmed')}</form></details>
      <div class="sheet-foot">${c.guest ? '' : `<button type="button" class="secondary" data-reset="${c.id}">Loo uue parooli link</button>`}<button type="button" class="quiet danger-text" data-erase>Kustuta kliendi andmed</button></div>`);
    onClick(sheet, '[data-book]', () => { sheet.close(); return newBooking({ client: c.id }); });
    onClick(sheet, '[data-regular]', async () => { await api('regular-client', { id: c.id, regular: !c.regular }); sheet.close(); await refresh('Salvestatud.'); });
    onSubmit(sheet.querySelector('form'), async ({ firstName, lastName, phone, email, birthDate }) => { await api('edit-client', { id: c.id, firstName, lastName, phone, email, birthDate }); sheet.close(); await refresh('Kliendi andmed on salvestatud.'); });
    onClick(sheet, '[data-erase]', async () => {
      if (!await ask('Kas kustutad kliendi andmed?', `${name(c)}: nimi, kontaktid ja konto kustutatakse jäädavalt. Broneeringud jäävad aruandesse ilma nimeta.`, 'Kustuta andmed')) return;
      await api('delete-client', { id: c.id }); sheet.close(); await refresh('Kliendi andmed on kustutatud.');
    });
    bindResetLinks(sheet);
  }
}

export async function stockPage(root, current, [tab = 'products']) {
  const { products, suppliers, movements } = await api('manage');
  if (!current()) return;
  root.innerHTML = pageHead('Ladu', tab === 'suppliers' ? `<button type="button" id="add-supplier">${icon('plus')}Lisa tarnija</button>` : tab === 'products' ? `<button type="button" id="add">${icon('plus')}Lisa toode</button>` : '') +
    `<nav class="tabs" aria-label="Ladu">${[['products', 'Tooted'], ['movements', 'Liikumised'], ['suppliers', 'Tarnijad']].map(([id, name]) => `<a href="#stock/${id}"${id === tab ? ' aria-current="page"' : ''}>${name}</a>`).join('')}</nav><div id="tab"></div>`;
  const box = root.querySelector('#tab');
  if (tab === 'movements') {
    box.innerHTML = table(['Kuupäev', 'Toode', 'Toiming', 'Muutus', 'Summa'], movements.slice(0, 300).map(m => [dateLabel(m.day), esc(m.name), movementNames[m.type], m.quantity > 0 ? `+${m.quantity}` : `−${Math.abs(m.quantity)}`, m.cents ? money(m.cents) : '']), 'Liikumised ilmuvad siia pärast esimest ostu või müüki.');
    return;
  }
  if (tab === 'suppliers') {
    box.innerHTML = suppliers.length ? `<ul class="rows">${suppliers.map(s => `<li><button type="button" class="row-button" data-edit="${s.id}"><span><strong>${esc(s.name)}</strong><small>${[s.contact, s.phone, s.email].filter(Boolean).map(esc).join(', ')}</small></span>${icon('next')}</button></li>`).join('')}</ul>` : '<p class="empty">Lisa tarnijad, et nende kontaktid oleksid tellimisel käepärast.</p>';
    const edit = (s = {}) => {
      const sheet = openSheet(s.id ? 'Muuda tarnijat' : 'Uus tarnija', `<form class="stack">${field('name', 'Nimi', s.name, { attrs: 'maxlength="100"' })}${field('contact', 'Kontaktisik', s.contact, { required: false, attrs: 'maxlength="100"' })}${field('phone', 'Telefon', s.phone, { type: 'tel', required: false, attrs: 'maxlength="32"' })}${field('email', 'E-post', s.email, { type: 'email', required: false, attrs: 'maxlength="254"' })}${formEnd('Salvesta tarnija')}</form>`);
      onSubmit(sheet.querySelector('form'), async v => { await api('supplier', { ...v, id: s.id }); sheet.close(); await refresh('Tarnija on salvestatud.'); });
    };
    onClick(root, '#add-supplier', () => edit());
    onClick(box, '[data-edit]', button => edit(suppliers.find(s => s.id === Number(button.dataset.edit))));
    return;
  }
  const low = p => p.active && p.stock < p.minimum;
  const sorted = [...products].sort((a, b) => b.active - a.active || low(b) - low(a) || a.name.localeCompare(b.name, 'et'));
  box.innerHTML = sorted.length ? `<ul class="rows stock">${sorted.map(p => `<li class="${p.active ? '' : 'faded'}"><button type="button" class="row-button" data-edit="${p.id}"><span><strong>${esc(p.name)}</strong><small>${p.active ? `Müük ${money(p.price)}, ost ${money(p.cost)}` : 'Arhiivis'}${p.supplierName ? `, ${esc(p.supplierName)}` : ''}</small></span>
    <span class="stock-count"><b class="${low(p) ? 'low' : ''}">${p.stock}</b><small>${low(p) ? `alla miinimumi (${p.minimum})` : 'laos'}</small></span></button>${p.active ? `<span class="stock-actions"><button type="button" class="secondary" data-move="sale" data-product="${p.id}">Müük</button><button type="button" class="secondary" data-move="purchase" data-product="${p.id}">Ost</button><button type="button" class="quiet" data-move="more" data-product="${p.id}">Muu</button></span>` : ''}</li>`).join('')}</ul>`
    : '<p class="empty">Lisa tooted, mida müüd või teenustes kasutad.</p>';
  const edit = (p = {}) => {
    const sheet = openSheet(p.id ? 'Muuda toodet' : 'Uus toode', `<form class="stack">${field('name', 'Nimi', p.name, { attrs: 'maxlength="100"' })}<div class="pair">${euros('cost', 'Ostuhind', p.cost)}${euros('price', 'Müügihind', p.price)}</div>
      ${number('minimum', 'Hoiata, kui laos on alla', p.minimum ?? 0)}<label class="field"><span>Tarnija <small>soovi korral</small></span><select name="supplier">${options([['', 'Valimata'], ...suppliers.map(s => [s.id, s.name])], p.supplierId ?? '')}</select></label>${p.id ? check('active', 'Toode on kasutusel', Boolean(p.active)) : '<p class="muted">Koguse lisad pärast nupuga Ost.</p>'}${formEnd('Salvesta toode')}</form>`);
    onSubmit(sheet.querySelector('form'), async v => { await api('product', { id: p.id, name: v.name, supplier: Number(v.supplier) || null, minimum: Number(v.minimum), cost: toCents(v.cost), price: toCents(v.price), active: p.id ? Boolean(v.active) : true }); sheet.close(); await refresh('Toode on salvestatud.'); });
  };
  onClick(root, '#add', () => edit());
  onClick(box, '[data-edit]', button => edit(products.find(p => p.id === Number(button.dataset.edit))));
  onClick(box, '[data-move]', button => {
    const p = products.find(x => x.id === Number(button.dataset.product)), type = button.dataset.move;
    const title = { sale: 'Müük', purchase: 'Ost', more: 'Laoseisu muutmine' }[type];
    const sheet = openSheet(`${title}: ${p.name}`, `<form class="stack"><p>Praegu laos: <b>${p.stock}</b></p>${type === 'more' ? `<label class="field"><span>Mida märgid?</span><select name="type">${options([['count', 'Inventuur: loendatud kogus'], ['consumption', 'Kulus töös või läks katki']])}</select></label>` : ''}${number('quantity', type === 'more' ? 'Kogus' : 'Mitu tükki?', type === 'more' ? '' : 1, { min: type === 'more' ? 0 : 1 })}<p class="total" aria-live="polite"></p>${formEnd(type === 'sale' ? 'Salvesta müük' : type === 'purchase' ? 'Salvesta ost' : 'Salvesta')}</form>`);
    const form = sheet.querySelector('form'), total = () => { if (type !== 'more') sheet.querySelector('.total').textContent = `Kokku ${money(Number(form.elements.quantity.value) * (type === 'sale' ? p.price : p.cost))}`; };
    form.elements.quantity.addEventListener('input', total); total(); form.elements.quantity.focus();
    onSubmit(form, async v => { await api('movement', { product: p.id, type: v.type ?? type, quantity: Number(v.quantity) }); sheet.close(); await refresh('Laoseis on muudetud.'); });
  });
}

export async function reportsPage(root, current) {
  const [{ movements, expenses, payments }, bookings] = await Promise.all([api('manage'), api('bookings')]);
  if (!current()) return;
  const sum = (items, key = 'cents') => items.reduce((total, item) => total + (item[key] ?? 0), 0);
  const months = [...new Set([app.catalog.today, ...[...bookings, ...expenses, ...movements, ...payments].map(x => x.day)].map(day => day.slice(0, 7)))].sort().reverse();
  const byId = new Map(bookings.map(b => [b.id, b]));
  const report = month => {
    const within = items => items.filter(x => x.day.startsWith(month));
    const sales = within(movements).filter(m => m.type === 'sale'), paid = within(payments);
    const costs = sum(within(expenses)) + sum(within(movements).filter(m => m.type === 'purchase'));
    return { visits: within(bookings).filter(b => b.status === 'confirmed'), used: within(movements).filter(m => m.type === 'consumption'), expenses: within(expenses), sales, paid, costs, income: sum(paid) + sum(sales) };
  };
  root.innerHTML = pageHead('Aruanded', `<button type="button" class="secondary" id="expense">${icon('plus')}Lisa kulu</button>`) + `<label class="inline-select"><span class="sr">Kuu</span><select id="month">${options(months.map(m => [m, monthName(m)]))}</select></label><div id="report"></div>
    <section class="panel"><div class="section-head"><h2>Kõik kuud</h2><button type="button" class="secondary" id="csv">Laadi alla (CSV)</button></div>${table(['Kuu', 'Aegu', 'Teenused', 'Tooted', 'Kulud', 'Vahe'], months.map(m => { const x = report(m); return [monthName(m), x.visits.length, money(sum(x.paid)), money(sum(x.sales)), money(x.costs), money(x.income - x.costs)]; }), '')}</section>`;
  const draw = month => {
    const x = report(month), missed = x.visits.filter(b => b.visit === 'noshow').length;
    const group = key => {
      const rows = new Map(), row = name => { if (!rows.has(name)) rows.set(name, { visits: 0, cents: 0 }); return rows.get(name); };
      for (const b of x.visits) row(b[key]).visits++;
      for (const p of x.paid) row(byId.get(p.booking)[key]).cents += p.cents;
      return [...rows].sort((a, b) => b[1].cents - a[1].cents).map(([name, r]) => [esc(name), r.visits, money(r.cents)]);
    };
    const products = new Map();
    for (const m of [...x.sales, ...x.used]) { const r = products.get(m.name) ?? { sold: 0, used: 0, cents: 0, cost: 0 }; r[m.type === 'sale' ? 'sold' : 'used'] -= m.quantity; r.cents += m.cents; r.cost += m.cost ?? 0; products.set(m.name, r); }
    root.querySelector('#report').innerHTML = `<dl class="figures wide"><div><dt>Laekunud</dt><dd>${money(x.income)}</dd></div><div><dt>Kulud ja laoostud</dt><dd>${money(x.costs)}</dd></div><div><dt>Vahe</dt><dd>${money(x.income - x.costs)}</dd></div><div><dt>Aegu</dt><dd>${x.visits.length}</dd></div><div><dt>Ei ilmunud</dt><dd>${missed}</dd></div></dl>
      <div class="cards"><section class="panel"><h2>Teenused</h2>${table(['Teenus', 'Aegu', 'Laekunud'], group('serviceBase'), 'Sel kuul broneeringuid pole.')}</section><section class="panel"><h2>Meeskond</h2>${table(['Nimi', 'Aegu', 'Laekunud'], group('employeeName'), 'Sel kuul broneeringuid pole.')}</section>
      <section class="panel"><h2>Tooted</h2>${table(['Toode', 'Müüdud', 'Töös kulunud', 'Müük', 'Omahind'], [...products].map(([name, r]) => [esc(name), r.sold, r.used, money(r.cents), money(r.cost)]), 'Sel kuul tooteid ei müüdud ega kulunud.')}</section>
      <section class="panel"><h2>Makseviisid</h2>${table(['Makseviis', 'Summa'], [['card', 'Kaart'], ['cash', 'Sularaha'], ['transfer', 'Ülekanne'], ['other', 'Muu']].map(([id, name]) => [name, sum(x.paid.filter(p => p.method === id))]).filter(r => r[1]).map(([name, cents]) => [name, money(cents)]), 'Sel kuul makseid pole.')}<p class="muted">Tulu läheb arvesse makse lisamise päeval.</p></section>
      ${x.expenses.length ? `<section class="panel"><h2>Muud kulud</h2>${table(['Kuupäev', 'Kirjeldus', 'Summa'], x.expenses.map(e => [dateLabel(e.day), esc(e.name), money(e.cents)]), '')}</section>` : ''}</div>`;
  };
  root.querySelector('#month').addEventListener('change', event => draw(event.target.value));
  draw(months[0]);
  onClick(root, '#expense', () => {
    const sheet = openSheet('Uus kulu', `<form class="stack">${field('name', 'Mille eest?', '', { attrs: 'maxlength="100" placeholder="Näiteks rent"' })}${euros('price', 'Summa eurodes', null, { min: 0.01 })}${dateField('day', 'Kuupäev', { value: app.catalog.today })}${formEnd('Salvesta kulu')}</form>`);
    onSubmit(sheet.querySelector('form'), async v => { await api('expense', { name: v.name, cents: toCents(v.price), day: v.day }); sheet.close(); await refresh('Kulu on lisatud.'); });
  });
  onClick(root, '#csv', () => {
    const plain = cents => (cents / 100).toFixed(2).replace('.', ',');
    download('ajora-aruanne.csv', '\ufeff' + [['Kuu', 'Aegu', 'Teenused', 'Tooted', 'Kulud', 'Vahe'], ...months.map(m => { const x = report(m); return [m, x.visits.length, plain(sum(x.paid)), plain(sum(x.sales)), plain(x.costs), plain(x.income - x.costs)]; })].map(row => row.join(';')).join('\r\n'), 'text/csv;charset=utf-8');
    toast('Aruanne on alla laaditud.');
  });
}
