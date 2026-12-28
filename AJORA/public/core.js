// Ühised abivahendid kõigile vaadetele.
import { dateLabel, calendarDate, addCalendarDays, mondayOf } from './date-format.js';
import { dateValue, mountDates } from './date-picker.js';

export const app = { catalog: null, slug: new URLSearchParams(location.search).get('company') || '', render: null };
export const weekdays = ['Pühapäev', 'Esmaspäev', 'Teisipäev', 'Kolmapäev', 'Neljapäev', 'Reede', 'Laupäev'];
export const weekOrder = [1, 2, 3, 4, 5, 6, 0];
export const methodNames = { card: 'Kaart', cash: 'Sularaha', transfer: 'Ülekanne', other: 'Muu' };
const months = ['jaanuar', 'veebruar', 'märts', 'aprill', 'mai', 'juuni', 'juuli', 'august', 'september', 'oktoober', 'november', 'detsember'];

export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
export const money = cents => new Intl.NumberFormat('et-EE', { style: 'currency', currency: 'EUR' }).format(cents / 100);
export const toCents = value => Math.round(Number(value) * 100);
export const time = minute => [Math.floor(minute / 60), minute % 60].map(value => String(value).padStart(2, '0')).join(':');
export const toMinutes = value => { const [hour, minute] = value.split(':').map(Number); return hour * 60 + minute; };
export const duration = minutes => minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
export const weekdayOf = day => weekdays[calendarDate(day).getUTCDay()];
export const longDate = day => `${weekdayOf(day)}, ${Number(day.slice(8))}. ${months[Number(day.slice(5, 7)) - 1]}`;
export const monthName = month => `${months[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
export const count = (number, one, many) => `${number} ${number === 1 ? one : many}`;
export { dateLabel, calendarDate, addCalendarDays, mondayOf, dateValue, mountDates };

const icons = {
  today: '<path d="M4 11.5 12 5l8 6.500V20H4z"/><path d="M10 20v-5h4v5"/>', calendar: '<rect x="4" y="5.500" width="16" height="14.500" rx="2"/><path d="M4 10h16M8.500 3.500v4M15.500 3.500v4"/>',
  clients: '<circle cx="9" cy="8.500" r="3.500"/><path d="M3 19.500c.6-3.500 3-5 6-5s5.400 1.500 6 5M16 5.500a3.200 3.200 0 0 1 0 6M17.500 14.800c2 .6 3.200 2.200 3.500 4.700"/>',
  stock: '<path d="m12 3.500 8 4v9l-8 4-8-4v-9z"/><path d="m4 7.500 8 4 8-4M12 11.500v9"/>', reports: '<path d="M4 20h16M7 16.500v-5M12 16.500V6M17 16.500v-8"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', account: '<circle cx="12" cy="8.500" r="4"/><path d="M4.500 20c.8-4 3.800-5.500 7.500-5.500s6.700 1.500 7.500 5.500"/>',
  more: '<path d="M5 7h14M5 12h14M5 17h14"/>', plus: '<path d="M12 5v14M5 12h14"/>', back: '<path d="m14.500 5-7 7 7 7"/>', next: '<path d="m9.500 5 7 7-7 7"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>', phone: '<path d="M7 4h3l1.500 4-2 1.500a11 11 0 0 0 5 5l1.500-2 4 1.500v3c0 1.200-1 2-2.200 2C10.500 18.500 5.500 13 5 6.200 5 5 5.800 4 7 4z"/>',
  mail: '<rect x="3.500" y="5.500" width="17" height="13" rx="2"/><path d="m4 7 8 6 8-6"/>', place: '<path d="M12 21c4.500-4.700 6.500-8 6.500-11a6.500 6.500 0 0 0-13 0c0 3 2 6.300 6.500 11z"/><circle cx="12" cy="10" r="2.300"/>'
};
export const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;

export async function api(path, body, query = {}) {
  const params = new URLSearchParams({ ...(app.slug ? { company: app.slug } : {}), ...query });
  let result;
  try {
    result = await fetch(`/api/${path}?${params}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  } catch { throw new Error('Serveriga ei saa ühendust. Kontrolli internetti ja proovi uuesti.'); }
  const data = await result.json();
  if (!result.ok) throw Object.assign(new Error(data.error), { status: result.status });
  return data;
}
export async function reloadCatalog() {
  app.catalog = await api('catalog');
  app.slug = app.catalog.business?.slug ?? app.slug;
  document.documentElement.dataset.theme = app.catalog.business?.theme ?? 'kirss';
}
// Laeb pärast salvestamist andmed uuesti ja joonistab sama lehe.
export async function refresh(text) {
  await reloadCatalog();
  await app.render();
  if (text) toast(text);
}

let toastTimer;
export function toast(text, error = false) {
  const box = document.querySelector('#toast');
  box.textContent = text;
  box.className = error ? 'toast error' : 'toast';
  // Popover-kiht hoiab teate nähtaval ka avatud akna kohal.
  if (box.matches(':popover-open')) box.hidePopover();
  if (text) box.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.matches(':popover-open') && box.hidePopover(), error ? 8000 : 4500);
}

// Vormiväljad
export const field = (name, label, value = '', { type = 'text', required = true, hint = '', attrs = '' } = {}) =>
  `<label class="field"><span>${label}${required ? '' : ' <small>soovi korral</small>'}</span><input name="${name}" type="${type}" value="${esc(value)}" ${required ? 'required' : ''} ${attrs}>${hint ? `<small>${hint}</small>` : ''}</label>`;
export const options = (items, selected) => items.map(([id, name]) => `<option value="${esc(id)}"${String(id) === String(selected) ? ' selected' : ''}>${esc(name)}</option>`).join('');
export const select = (name, label, items, selected) => `<label class="field"><span>${label}</span><select name="${name}">${options(items, selected)}</select></label>`;
export const check = (name, label, checked = false, hint = '') => `<label class="check"><input name="${name}" type="checkbox"${checked ? ' checked' : ''}><span>${label}${hint ? `<small>${hint}</small>` : ''}</span></label>`;
export const area = (name, label, value = '', { rows = 3, max = 500, hint = '' } = {}) =>
  `<label class="field"><span>${label} <small>soovi korral</small></span><textarea name="${name}" rows="${rows}" maxlength="${max}">${esc(value)}</textarea>${hint ? `<small>${hint}</small>` : ''}</label>`;
export const euros = (name, label, cents, options = {}) => field(name, label, cents == null ? '' : (cents / 100).toFixed(2), { type: 'number', ...options, attrs: `min="${options.min ?? 0}" step="0.01" inputmode="decimal" ${options.attrs ?? ''}` });
export const number = (name, label, value, { min = 0, max = 1000000, ...rest } = {}) => field(name, label, value ?? '', { type: 'number', ...rest, attrs: `min="${min}" max="${max}" step="1" inputmode="numeric"` });
let dateSequence = 0;
export function dateField(name, label, { value = '', min = '', max = '', required = true } = {}) {
  const popup = `date-popup-${++dateSequence}`;
  return `<div class="date-field"><label class="field"><span>${label}${required ? '' : ' <small>soovi korral</small>'}</span><input type="text" name="${name}" data-date data-min="${min}" data-max="${max}"
    inputmode="numeric" maxlength="10" placeholder="PP.KK.AAAA" autocomplete="off" value="${esc(dateLabel(value))}" ${required ? 'required' : ''}></label>
    <button type="button" class="quiet date-opener" aria-label="Ava kalender: ${label}" aria-controls="${popup}" aria-expanded="false">${icon('calendar')}</button>
    <div id="${popup}" class="date-popup" hidden></div></div>`;
}
export const formEnd = (action, extra = '') => `<p class="form-error" role="alert" hidden></p><div class="form-actions"><button type="submit">${action}</button>${extra}</div>`;

// Seob vormi: loeb väljad, näitab viga vormi sees ja väldib topeltsaatmist.
export function onSubmit(form, handler) {
  mountDates(form, app.catalog.today);
  const error = form.querySelector('.form-error');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    if (error) error.hidden = true;
    try {
      const values = Object.fromEntries(new FormData(form));
      for (const input of form.querySelectorAll('[data-date]')) values[input.name] = dateValue(input);
      await handler(values);
    } catch (problem) {
      if (error) { error.textContent = problem.message; error.hidden = false; error.scrollIntoView({ block: 'nearest' }); }
      else toast(problem.message, true);
    } finally { button.disabled = false; }
  });
}
export function onClick(root, selector, handler) {
  for (const element of root.querySelectorAll(selector)) element.addEventListener('click', async event => {
    if (element.tagName === 'BUTTON') element.disabled = true;
    try { await handler(element, event); }
    catch (error) { toast(error.message, true); }
    finally { element.disabled = false; }
  });
}
export const checkedIds = (values, prefix) => Object.keys(values).filter(key => key.startsWith(prefix)).map(key => Number(key.slice(prefix.length)));

// Külgaken (telefonis alt avanev leht). Tagastab elemendi, mille sisu saab uuesti joonistada.
export function openSheet(title, content) {
  const sheet = document.createElement('dialog');
  sheet.className = 'sheet';
  sheet.setAttribute('aria-label', title);
  sheet.innerHTML = `<header><h2>${esc(title)}</h2><button type="button" class="quiet" data-close aria-label="Sulge">${icon('close')}</button></header><div class="sheet-body">${content}</div>`;
  document.body.append(sheet);
  sheet.addEventListener('close', () => sheet.remove());
  sheet.addEventListener('click', event => { if (event.target === sheet || event.target.closest('[data-close]')) sheet.close(); });
  sheet.showModal();
  return sheet;
}
export const closeSheets = () => { for (const sheet of document.querySelectorAll('dialog[open]')) sheet.close(); };
export function ask(title, text, action) {
  return new Promise(resolve => {
    const box = document.createElement('dialog');
    box.className = 'ask';
    box.innerHTML = `<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="form-actions"><button type="button" class="danger" data-yes>${esc(action)}</button><button type="button" class="quiet" data-no>Jäta alles</button></div>`;
    document.body.append(box);
    let answer = false;
    box.querySelector('[data-yes]').addEventListener('click', () => { answer = true; box.close(); });
    box.querySelector('[data-no]').addEventListener('click', () => box.close());
    box.addEventListener('close', () => { box.remove(); resolve(answer); });
    box.showModal();
    box.querySelector('[data-no]').focus();
  });
}

export function table(headers, rows, empty) {
  if (!rows.length) return `<p class="empty">${empty}</p>`;
  return `<div class="scroll"><table><thead><tr>${headers.map(header => `<th scope="col">${header}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
export const pageHead = (title, actions = '') => `<div class="page-head"><h1 tabindex="-1">${title}</h1>${actions ? `<div class="page-actions">${actions}</div>` : ''}</div>`;
export const tone = id => `tone-${(id - 1) % 6}`;
export const initials = name => String(name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join('');
export function download(name, content, type) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export function contactLines() {
  const { address, phone, email } = app.catalog.business;
  return [address && `<span>${icon('place')}${esc(address)}</span>`,
    phone && `<a href="tel:${esc(phone.replace(/[^+\d]/g, ''))}">${icon('phone')}${esc(phone)}</a>`,
    email && `<a href="mailto:${esc(email)}">${icon('mail')}${esc(email)}</a>`].filter(Boolean).join('');
}
