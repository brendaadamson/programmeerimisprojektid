import { dateLabel, parseDateLabel, calendarDate, calendarDay, addCalendarDays, mondayOf, calendarMonthLabel } from './date-format.js';

const weekdays = ['Esmaspäev', 'Teisipäev', 'Kolmapäev', 'Neljapäev', 'Reede', 'Laupäev', 'Pühapäev'];
const initials = 'ETKNRLP';
const inRange = (input, value) => Boolean(value && (!input.dataset.min || value >= input.dataset.min) && (!input.dataset.max || value <= input.dataset.max));
export const dateValue = input => {
  const value = parseDateLabel(input.value.trim());
  return inRange(input, value) ? value : '';
};
function validate(input) {
  input.setCustomValidity(!input.value || dateValue(input) ? '' : 'Sisesta lubatud kuupäev vormingus PP.KK.AAAA.');
}
export function setDateValue(input, day) {
  input.value = dateLabel(day);
  validate(input);
}
export function setDateBounds(input, min, max) {
  input.dataset.min = min || '';
  input.dataset.max = max || '';
  const typed = parseDateLabel(input.value.trim());
  if (typed && min && typed < min) setDateValue(input, min);
  else if (typed && max && typed > max) setDateValue(input, max);
  else validate(input);
}

const mounted = new WeakSet();
export function mountDates(root, today) {
  for (const widget of root.querySelectorAll('.date-field')) {
    if (mounted.has(widget)) continue;
    mounted.add(widget);
    const input = widget.querySelector('[data-date]');
    const opener = widget.querySelector('.date-opener');
    const popup = widget.querySelector('.date-popup');
    let month;
    const close = (restoreFocus = false) => {
      popup.hidden = true;
      opener.setAttribute('aria-expanded', 'false');
      if (restoreFocus) opener.focus();
    };
    function render(focus) {
      const first = mondayOf(month);
      const dates = [];
      for (let offset = 0; offset < 42; offset += 7) {
        const weekStart = addCalendarDays(first, offset);
        if (offset > 0 && weekStart.slice(0, 7) !== month.slice(0, 7)) break;
        dates.push(Array.from({ length: 7 }, (_, index) => addCalendarDays(weekStart, index)));
      }
      const selected = dateValue(input);
      popup.innerHTML = `<div class="date-nav">
        <button type="button" class="secondary" data-month="-1" aria-label="Eelmine kuu">‹</button>
        <strong aria-live="polite">${calendarMonthLabel.format(calendarDate(month))}</strong>
        <button type="button" class="secondary" data-month="1" aria-label="Järgmine kuu">›</button>
      </div><table class="date-grid" aria-label="Kuupäeva valik"><thead><tr>${weekdays.map((day, index) => `<th scope="col" aria-label="${day}">${initials[index]}</th>`).join('')}</tr></thead>
      <tbody>${dates.map(week => `<tr>${week.map(day => day.slice(0, 7) !== month.slice(0, 7) ? '<td></td>' :
        `<td><button type="button" class="secondary" data-day="${day}" aria-label="${dateLabel(day)}" aria-pressed="${day === selected}"${day === today ? ' aria-current="date"' : ''}${inRange(input, day) ? '' : ' disabled'}>${day.slice(-2)}</button></td>`).join('')}</tr>`).join('')}</tbody></table>`;
      if (focus === 'open') (popup.querySelector('[aria-pressed="true"]:not(:disabled)') || popup.querySelector('[data-day]:not(:disabled)') || popup.querySelector('[data-month]'))?.focus();
      else if (focus) popup.querySelector(`[data-month="${focus}"]`)?.focus();
    }
    opener.addEventListener('click', () => {
      if (!popup.hidden) return close();
      for (const other of root.querySelectorAll('.date-popup:not([hidden])')) {
        other.hidden = true;
        other.parentElement.querySelector('.date-opener').setAttribute('aria-expanded', 'false');
      }
      const fallback = input.dataset.min && today < input.dataset.min ? input.dataset.min :
        input.dataset.max && today > input.dataset.max ? input.dataset.max : today;
      month = (dateValue(input) || fallback).slice(0, 7) + '-01';
      popup.hidden = false;
      opener.setAttribute('aria-expanded', 'true');
      render('open');
    });
    popup.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      if (button.dataset.month) {
        const next = calendarDate(month);
        next.setUTCMonth(next.getUTCMonth() + Number(button.dataset.month));
        if (next.getUTCFullYear() >= 1 && next.getUTCFullYear() <= 9999) {
          month = calendarDay(next);
          render(button.dataset.month);
        }
      } else if (button.dataset.day) {
        setDateValue(input, button.dataset.day);
        close(true);
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    widget.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !popup.hidden) { event.preventDefault(); close(true); }
    });
    input.addEventListener('input', () => validate(input));
    input.addEventListener('change', () => validate(input));
    validate(input);
  }
}
