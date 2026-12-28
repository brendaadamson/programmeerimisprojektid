// Klientide ja kalendri ületoomine teisest süsteemist.
import { app, api, count, dateLabel, esc, icon, money, onClick, options, pageHead, refresh, table, time } from './core.js';
import { guessColumns, parseCsv, parseDay, parseDuration, parseMoney, parseTimes, readTable, splitHeader, splitName } from './table-file.js';

const fieldNames = {
  clients: { name: 'Nimi (ees- ja perekonnanimi koos)', firstName: 'Eesnimi', lastName: 'Perekonnanimi', phone: 'Telefon', email: 'E-post', birthDate: 'Sünnikuupäev' },
  bookings: { day: 'Kuupäev', start: 'Algus', end: 'Lõpp', duration: 'Kestus', name: 'Klient', firstName: 'Kliendi eesnimi', lastName: 'Kliendi perekonnanimi', phone: 'Telefon', email: 'E-post', employee: 'Teenindaja', service: 'Teenus', price: 'Hind', status: 'Olek', note: 'Märkus' }
};
const same = value => String(value ?? '').toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();
let kind = 'clients';

export async function importPage(root, current) {
  const setup = await api('manage');
  if (!current()) return;
  const people = setup.employees.filter(e => e.active);
  root.innerHTML = pageHead('Too andmed üle') + `<p>Lae alla fail oma praegusest broneerimissüsteemist ja lisa see siia. Enne salvestamist näed, mis lisatakse.</p>
    <div class="segments import-kind" role="group" aria-label="Mida tood">${[['clients', 'Kliendid'], ['bookings', 'Kalendri ajad']].map(([id, name]) => `<button type="button" data-kind="${id}" aria-pressed="${id === kind}">${name}</button>`).join('')}</div>
    <section class="panel stack"><h2>1. Vali fail</h2><p class="muted">${kind === 'clients' ? 'Exceli (.xlsx) või CSV-fail klientide nimekirjaga.' : 'Exceli (.xlsx), CSV- või kalendrifail (.ics) broneeringutega. Too kliendid üle enne aegu, siis saavad ajad kohe õige kliendi külge.'}</p>
      <label class="field"><span>Fail</span><input type="file" id="file" accept=".csv,.txt,.tsv,.xlsx,.ics"></label>
      <details><summary>Või kleebi tabel</summary><label class="field"><span>Kopeeri read koos pealkirjadega Excelist või veebilehelt</span><textarea id="paste" rows="5"></textarea></label><button type="button" class="secondary" id="read">Loe tabel</button></details></section>
    <div id="map"></div><div id="result" aria-live="polite"></div>`;
  onClick(root, '[data-kind]', async button => { kind = button.dataset.kind; await app.render(); });
  const mapBox = root.querySelector('#map'), resultBox = root.querySelector('#result');
  root.querySelector('#file').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      if (file.size > 20_000_000) throw new Error('Fail on liiga suur. Jaga see mitmeks osaks.');
      show(await readTable(new Uint8Array(await file.arrayBuffer()), file.name));
    } catch (error) { fail(error); }
  });
  onClick(root, '#read', () => { try { show(parseCsv(root.querySelector('#paste').value)); } catch (error) { fail(error); } });
  function fail(error) { mapBox.innerHTML = ''; resultBox.innerHTML = `<p class="note warn">${esc(error.message)}</p>`; }

  function show({ rows: raw, warning }) {
    resultBox.innerHTML = '';
    const names = fieldNames[kind];
    if (raw.length < 1) throw new Error('Failist ei leitud ühtegi rida.');
    const { header, rows } = splitHeader(raw, Object.keys(names));
    if (!rows.length) throw new Error('Failis on ainult pealkirjad, ridu pole.');
    const guess = guessColumns(header, Object.keys(names));
    const columns = [['', 'Pole failis'], ...header.map((title, i) => [i, title])];
    mapBox.innerHTML = `<section class="panel stack"><h2>2. Kontrolli veerge</h2><p class="muted">Leidsime ${count(rows.length, 'rea', 'rida')}. Vaata, kas iga välja juures on õige veerg.</p>${warning ? `<p class="note warn">${esc(warning)}</p>` : ''}
      <div class="import-map">${Object.entries(names).map(([id, name]) => `<label class="field"><span>${name}</span><select data-column="${id}">${options(columns, guess[id] ?? '')}</select><small data-sample="${id}"></small></label>`).join('')}</div><div id="links"></div>
      <div class="form-actions"><button type="button" id="preview">Kontrolli andmed</button></div></section>`;
    const column = id => { const value = mapBox.querySelector(`[data-column="${id}"]`).value; return value === '' ? -1 : Number(value); };
    const cell = (row, id) => { const index = column(id); return index < 0 ? '' : String(row[index] ?? '').trim(); };
    const links = mapBox.querySelector('#links');
    const distinct = id => [...Map.groupBy(rows.map(row => cell(row, id)).filter(Boolean), same)].map(([key, list]) => ({ key, name: list[0], total: list.length })).sort((a, b) => b.total - a.total);
    const matches = (list, name) => list.find(x => same(x.name) === same(name)) ?? list.find(x => same(x.name).split(' ')[0] === same(name).split(' ')[0] && same(name).split(' ').length === 1);
    function drawLinks() {
      for (const small of mapBox.querySelectorAll('[data-sample]')) { const id = small.dataset.sample, raw = rows.map(row => cell(row, id)).find(Boolean); const value = raw && (/^\d+(\.\d+)?$/.test(raw) ? ['day', 'birthDate'].includes(id) ? dateLabel(parseDay(raw)) || raw : ['start', 'end'].includes(id) && parseTimes(raw).length ? time(parseTimes(raw)[0]) : raw : raw); small.textContent = value ? `Näide: ${value.slice(0, 60)}` : ''; }
      if (kind === 'clients') { links.innerHTML = `<label class="field"><span>Kelle püsikliendid need on?</span><select id="regular">${options([['', 'Ära märgi püsiklientideks'], ...people.map(e => [e.id, e.name])], '')}</select></label>`; return; }
      const staff = distinct('employee'), services = distinct('service'), group = setup.services;
      links.innerHTML = `<h3>Kes on kes</h3>${staff.length ? staff.map(x => `<label class="field"><span>${esc(x.name)} <small>${count(x.total, 'aeg', 'aega')}</small></span><select data-staff="${esc(x.key)}">${options([['', 'Ära too üle'], ...people.map(e => [e.id, e.name])], matches(people, x.name)?.id ?? '')}</select></label>`).join('')
        : `<label class="field"><span>Kelle kalender see on?</span><select id="everyone">${options([['', 'Vali inimene'], ...people.map(e => [e.id, e.name])], people.length === 1 ? people[0].id : '')}</select></label>`}
        ${services.length ? `<details${services.length < 13 ? ' open' : ''}><summary>Teenused (${services.length})</summary><p class="muted">Kui sama teenus on AJORAs olemas, vali see. Muidu jääb ajale vana teenuse nimi ja klient seda teenust valida ei saa.</p>${services.map(x => `<label class="field"><span>${esc(x.name)} <small>${count(x.total, 'aeg', 'aega')}</small></span><select data-service="${esc(x.key)}">${options([['', 'Jäta vana nimi'], ...group.map(s => [s.id, s.name])], group.find(s => same(s.name) === x.key)?.id ?? '')}</select></label>`).join('')}</details>` : ''}`;
    }
    mapBox.addEventListener('change', event => { resultBox.innerHTML = ''; if (event.target.matches('[data-column]')) drawLinks(); });
    drawLinks();

    function collect() {
      const bad = [], ready = [];
      const picked = (type, key) => Number([...links.querySelectorAll(`[data-${type}]`)].find(x => x.dataset[type] === key)?.value) || null;
      const everyone = Number(links.querySelector('#everyone')?.value) || null;
      if (kind === 'clients' && column('name') < 0 && column('firstName') < 0) throw new Error('Vali, millises veerus on kliendi nimi.');
      if (kind === 'bookings' && column('day') < 0) throw new Error('Vali, millises veerus on kuupäev.');
      if (kind === 'bookings' && column('employee') < 0 && !everyone) throw new Error('Vali, kelle kalender see on.');
      rows.forEach((row, index) => {
        const skip = reason => bad.push([index + 1, row.filter(Boolean).slice(0, 4).join(', ').slice(0, 90), reason]);
        const own = cell(row, 'firstName') ? { firstName: cell(row, 'firstName'), lastName: cell(row, 'lastName') } : splitName(cell(row, 'name'));
        const person = { firstName: own.firstName.slice(0, 100), lastName: own.lastName.slice(0, 100), phone: cell(row, 'phone').slice(0, 60), email: cell(row, 'email').slice(0, 254) };
        if (kind === 'clients') {
          if (!person.firstName) return skip('Nimi puudub');
          return ready.push({ ...person, birthDate: parseDay(cell(row, 'birthDate')) });
        }
        const status = cell(row, 'status');
        if (/tühist|cancel|kustutatud|deleted|declined/i.test(status)) return skip('Tühistatud aeg');
        const day = parseDay(cell(row, 'day')), times = parseTimes(cell(row, 'start')), first = times.length ? times : parseTimes(cell(row, 'day'));
        const employee = column('employee') < 0 ? everyone : picked('staff', same(cell(row, 'employee')));
        if (!day) return skip('Kuupäeva ei saa lugeda');
        if (!first.length) return skip('Kellaaega ei saa lugeda');
        if (!employee) return skip(cell(row, 'employee') ? 'Teenindajat ei toodud üle' : 'Teenindaja puudub');
        const length = parseDuration(cell(row, 'duration')), end = parseTimes(cell(row, 'end'))[0] ?? first[1] ?? (length ? first[0] + length : null);
        if (end !== null && (end <= first[0] || end > 1440)) return skip('Lõpp on enne algust');
        ready.push({ ...person, day, start: first[0], end, employee, service: picked('service', same(cell(row, 'service'))), serviceName: cell(row, 'service').slice(0, 100), cents: parseMoney(cell(row, 'price')), noshow: /ei ilmunud|no.?show/i.test(status), note: cell(row, 'note').slice(0, 500) });
      });
      return { ready, bad };
    }
    onClick(mapBox, '#preview', async () => {
      const { ready, bad } = collect();
      const regular = Number(links.querySelector('#regular')?.value) || null;
      const send = preview => api('import', { kind, rows: ready, regular, preview });
      const sum = ready.length ? await send(true) : null;
      const figures = !sum ? [] : kind === 'clients' ? [['Uusi kliente', sum.added], ['Juba olemas', sum.known]] : [['Lisatavaid aegu', sum.added], ['Neist tulevasi', sum.future], ['Uusi kliente', sum.newClients], ['Juba olemas', sum.known]];
      const total = sum ? sum.added + (kind === 'clients' ? sum.updated : 0) : 0;
      resultBox.innerHTML = `<section class="panel stack"><h2>3. Vaata üle ja lisa</h2>${sum ? `<dl class="figures wide">${figures.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>` : ''}
        ${sum?.updated ? `<p>Olemasolevatest klientidest ${count(sum.updated, 'saab', 'saavad')} juurde puuduvaid andmeid või püsikliendi märke.</p>` : ''}
        ${sum?.dropped ? `<p class="note warn">Vigaseid telefone, e-poste või sünnikuupäevi jäi välja: ${sum.dropped}. Inimesed ise lisatakse.</p>` : ''}
        ${sum?.overlaps ? `<p class="note warn">Tulevasi aegu, mis kattuvad sama teenindaja teise ajaga: ${sum.overlaps}. Need lisatakse, vaata need pärast kalendris üle.</p>` : ''}
        ${ready.length ? `<h3>Esimesed read</h3>${kind === 'clients' ? table(['Nimi', 'Telefon', 'E-post', 'Sünnikuupäev'], ready.slice(0, 5).map(r => [esc(`${r.firstName} ${r.lastName}`), esc(r.phone), esc(r.email), dateLabel(r.birthDate)]))
          : table(['Aeg', 'Klient', 'Teenindaja', 'Teenus', 'Hind'], ready.slice(0, 5).map(r => [`${dateLabel(r.day)} ${time(r.start)}${r.end ? `–${time(r.end)}` : ''}`, esc(`${r.firstName} ${r.lastName}`), esc(people.find(e => e.id === r.employee)?.name), esc(setup.services.find(s => s.id === r.service)?.name ?? r.serviceName), r.cents === null ? '' : money(r.cents)]))}` : '<p class="note warn">Ühtegi rida ei saa üle tuua. Kontrolli veerge.</p>'}
        ${bad.length ? `<details><summary>Välja jäävad read (${bad.length})</summary>${table(['Rida', 'Sisu', 'Põhjus'], bad.slice(0, 200).map(([n, text, why]) => [n, esc(text), why]))}</details>` : ''}
        ${total ? `<div class="form-actions"><button type="button" id="save">${icon('check')}${kind === 'clients' ? 'Too kliendid üle' : 'Too ajad üle'}</button></div><p class="muted">Enne lisamist teeb AJORA varukoopia. Klientidele kirju ei saadeta.</p>` : sum ? '<p class="note">Kõik need andmed on AJORAs juba olemas.</p>' : ''}</section>`;
      onClick(resultBox, '#save', async () => {
        const done = await send(false);
        location.hash = kind === 'clients' ? 'clients' : 'calendar';
        await refresh(kind === 'clients' ? `Lisatud: ${count(done.added, 'klient', 'klienti')}.` : `Lisatud: ${count(done.added, 'aeg', 'aega')}.`);
      });
      resultBox.scrollIntoView({ block: 'start' });
    });
    mapBox.scrollIntoView({ block: 'start' });
  }
}
