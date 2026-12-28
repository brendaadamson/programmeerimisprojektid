// Aja valik: kahe nädala päevad reas ja valitud päeva vabad kellaajad nuppudena.
// Sama osa kasutavad klient, külaline ja meeskond.
import { app, addCalendarDays, calendarDate, dateField, dateValue, esc, icon, longDate, monthName, mountDates, time } from './core.js';

const shortDays = ['P', 'E', 'T', 'K', 'N', 'R', 'L'];
const parts = [['Hommik', 0, 720], ['Päev', 720, 1020], ['Õhtu', 1020, 1441]];

export function timePicker(container, { load, onPick, day = '', start = null, search = true }) {
  const today = app.catalog.today;
  let from = day && day > today ? day : today;
  let selectedDay = day && day >= today ? day : '';
  let selectedStart = start;
  let days = [];
  let request = 0;

  container.classList.add('time-picker');
  async function show(searchAhead = false) {
    const sequence = ++request;
    container.setAttribute('aria-busy', 'true');
    if (!days.length) container.innerHTML = '<p class="empty">Otsin vabu aegu…</p>';
    try {
      let result = await load(from);
      // Kui kahe nädala jooksul pole ühtegi aega, vaadatakse kuni kaheksa nädalat edasi.
      for (let ahead = 14; searchAhead && ahead <= 42 && !result.some(item => item.times.length); ahead += 14) {
        const later = await load(addCalendarDays(from, ahead));
        if (sequence !== request) return;
        if (later.some(item => item.times.length)) { from = later[0].day; result = later; }
      }
      if (sequence !== request || !container.isConnected) return;
      days = result;
      if (!days.some(item => item.day === selectedDay)) { selectedDay = ''; }
      if (!selectedDay) selectedDay = (days.find(item => item.times.some(x => !x.outside)) ?? days.find(item => item.times.length) ?? days[0]).day;
      draw();
    } catch (error) {
      if (sequence === request && container.isConnected) {
        container.innerHTML = `<p class="form-error" role="alert">${esc(error.message)}</p><button type="button" class="secondary" data-retry>Proovi uuesti</button>`;
        container.querySelector('[data-retry]').addEventListener('click', () => show());
      }
    } finally { if (sequence === request) container.removeAttribute('aria-busy'); }
  }
  const button = item => `<button type="button" class="time${item.outside ? ' outside' : ''}" data-start="${item.start}" aria-pressed="${item.start === selectedStart}">${time(item.start)}</button>`;
  function draw(focus) {
    const current = days.find(item => item.day === selectedDay);
    const inside = current.times.filter(item => !item.outside), outside = current.times.filter(item => item.outside);
    const groups = parts.map(([name, low, high]) => [name, inside.filter(item => item.start >= low && item.start < high)]).filter(([, times]) => times.length);
    const first = days[0].day.slice(0, 7), last = days.at(-1).day.slice(0, 7);
    container.innerHTML = `<div class="picker-head"><strong>${monthName(first)}${last === first ? '' : ` – ${monthName(last)}`}</strong>
        <button type="button" class="quiet" data-shift="-14" aria-label="Varasemad päevad"${from <= today ? ' disabled' : ''}>${icon('back')}</button>
        <button type="button" class="quiet" data-shift="14" aria-label="Hilisemad päevad">${icon('next')}</button></div>
      <div class="days">${days.map(item => `<button type="button" class="day${item.times.some(x => !x.outside) ? '' : ' full'}" data-day="${item.day}" aria-pressed="${item.day === selectedDay}"
        aria-label="${longDate(item.day)}, ${item.times.length ? 'vabu aegu on' : 'vabu aegu pole'}"><small>${shortDays[calendarDate(item.day).getUTCDay()]}</small>${Number(item.day.slice(8))}</button>`).join('')}</div>
      <p class="picker-day" aria-live="polite">${longDate(selectedDay)}</p>
      ${groups.map(([name, times]) => `<div class="times"><h3>${name}</h3><div>${times.map(button).join('')}</div></div>`).join('')
        || (outside.length ? '' : `<p class="empty">${esc(current.note ?? 'Sel päeval vabu aegu pole.')} ${days.some(item => item.times.length) ? 'Vali mõni teine päev.' : 'Vaata hilisemaid päevi.'}</p>`)}
      ${outside.length ? `<details class="times outside-times"${!inside.length || outside.some(item => item.start === selectedStart) ? ' open' : ''}><summary>${inside.length ? 'Muud ajad' : 'Ajad väljaspool avalikku tööaega'}</summary><p class="muted">Kliendid neid aegu ei näe.</p><div>${outside.map(button).join('')}</div></details>` : ''}
      ${search ? `<details class="picker-jump"><summary>Vali kuupäev kalendrist</summary>${dateField('jump', 'Kuupäev', { min: today, value: selectedDay, required: false })}</details>` : ''}`;
    if (focus) container.querySelector(focus)?.focus();
    for (const button of container.querySelectorAll('[data-shift]')) button.addEventListener('click', () => {
      const next = addCalendarDays(from, Number(button.dataset.shift));
      from = next < today ? today : next;
      selectedDay = ''; selectedStart = null;
      onPick(null);
      void show();
    });
    for (const button of container.querySelectorAll('[data-day]')) button.addEventListener('click', () => {
      selectedDay = button.dataset.day; selectedStart = null;
      onPick(null);
      draw(`[data-day="${selectedDay}"]`);
    });
    for (const button of container.querySelectorAll('[data-start]')) button.addEventListener('click', () => {
      selectedStart = Number(button.dataset.start);
      for (const other of container.querySelectorAll('[data-start]')) other.setAttribute('aria-pressed', String(other === button));
      onPick({ day: selectedDay, start: selectedStart, employees: current.times.find(item => item.start === selectedStart).employees });
    });
    if (search) {
      mountDates(container, today);
      const jump = container.querySelector('[name="jump"]');
      jump.addEventListener('change', () => {
        const value = dateValue(jump);
        if (!value || value === selectedDay) return;
        from = selectedDay = value; selectedStart = null;
        onPick(null);
        void show();
      });
    }
    // Kalendrist klõpsatud aeg on valitud ainult siis, kui see on päriselt vaba.
    if (selectedStart !== null) {
      const match = current.times.find(item => item.start === selectedStart);
      if (match) onPick({ day: selectedDay, start: selectedStart, employees: match.employees });
      else { selectedStart = null; onPick(null); }
    }
  }
  void show(!day);
  return { reload: () => { selectedStart = null; onPick(null); return show(); } };
}
