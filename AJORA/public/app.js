// Rakenduse raam: menüü ja lehtede valik.
import { app, esc, icon, openSheet, reloadCatalog, toast, closeSheets, wordmark } from './core.js';
import { bookingPage, guestPage, myBookingsPage } from './booking.js';
import { calendarPage, todayPage } from './calendar.js';
import { personPage, settingsPage } from './settings.js';
import { reportsPage, stockPage } from './business.js';
import { clientsPage } from './clients.js';
import { importPage } from './import.js';
import { accountPage, forgotPage, logout, privacyPage, profilePage, resetPage } from './account.js';

const main = document.querySelector('#view');
let version = 0, lastPage = '';
const open = { book: bookingPage, privacy: privacyPage };
const pages = {
  guest: { ...open, account: accountPage, forgot: forgotPage },
  client: { ...open, bookings: myBookingsPage, profile: profilePage },
  staff: { ...open, today: todayPage, calendar: calendarPage, clients: clientsPage, person: personPage, profile: profilePage },
  owner: { ...open, today: todayPage, calendar: calendarPage, clients: clientsPage, import: importPage, stock: stockPage, reports: reportsPage, settings: settingsPage, person: personPage, profile: profilePage }
};
const menus = {
  guest: [['book', 'Broneeri', 'calendar'], ['account', 'Logi sisse', 'account']],
  client: [['book', 'Broneeri', 'plus'], ['bookings', 'Minu ajad', 'calendar'], ['profile', 'Minu andmed', 'account']],
  staff: [['today', 'Täna', 'today'], ['calendar', 'Kalender', 'calendar'], ['clients', 'Kliendid', 'clients'], ['person', 'Minu profiil', 'account'], ['profile', 'Konto', 'settings']],
  owner: [['today', 'Täna', 'today'], ['calendar', 'Kalender', 'calendar'], ['clients', 'Kliendid', 'clients'], ['stock', 'Ladu', 'stock'], ['reports', 'Aruanded', 'reports'], ['settings', 'Seaded', 'settings'], ['person', 'Minu profiil', 'clients'], ['profile', 'Konto', 'account']]
};
const oldLinks = { bookings: 'calendar', manage: 'settings', calendarSettings: 'person' };

function menu(role, page, detail) {
  const { business, lowStock } = app.catalog;
  const active = page === 'import' ? 'clients' : page === 'person' && role === 'owner' && detail ? 'settings' : page;
  const link = ([id, name, symbol]) => `<a href="#${id}"${id === active ? ' aria-current="page"' : ''}>${icon(symbol)}<span>${name}</span>${id === 'stock' && lowStock ? `<b class="count" aria-label="${lowStock} toodet otsas">${lowStock}</b>` : ''}</a>`;
  const team = role === 'owner' || role === 'staff';
  document.body.classList.toggle('team', team);
  document.querySelector('#brand').innerHTML = wordmark + (team ? `<span>${esc(business.name)}</span>` : '');
  document.querySelector('#brand').setAttribute('aria-label', team ? `AJORA, ${business.name}` : 'AJORA');
  document.querySelector('#brand').href = `/?company=${encodeURIComponent(app.slug)}`;
  const items = menus[role];
  document.querySelector('#nav').innerHTML = items.map(link).join('') + (team ? `<button type="button" class="quiet" data-logout>Logi välja</button>` : '');
  // Telefonis mahub alla viis nuppu, ülejäänud on menüü „Rohkem“ all.
  const short = items.length > 5 ? items.slice(0, 4) : items;
  document.querySelector('#tabbar').innerHTML = short.map(link).join('') + (items.length > 5 ? `<button type="button" id="more"${items.slice(4).some(i => i[0] === active) ? ' class="current"' : ''}>${icon('more')}<span>Rohkem</span></button>` : '');
  document.querySelector('#more')?.addEventListener('click', () => {
    const sheet = openSheet('Rohkem', `<nav class="more-links">${items.slice(4).map(link).join('')}<button type="button" class="quiet" data-logout>Logi välja</button></nav>`);
    sheet.addEventListener('click', event => { if (event.target.closest('a')) sheet.close(); });
    bindLogout(sheet);
  });
  bindLogout(document.querySelector('#nav'));
}
function bindLogout(root) {
  root.querySelector('[data-logout]')?.addEventListener('click', async () => {
    closeSheets();
    try { await logout(); } catch (error) { toast(error.message, true); }
  });
}
app.render = async () => {
  const own = ++version;
  const current = () => own === version;
  const hash = location.hash.slice(1);
  const { user, business } = app.catalog;
  const role = !business ? 'guest' : user?.role ?? 'guest';
  const guest = hash.match(/^guest=([a-f0-9]{64})$/)?.[1], reset = hash.match(/^reset=([a-f0-9]{64})$/)?.[1];
  let [page, ...rest] = hash.split('/');
  if (!Object.hasOwn(pages[role], page)) page = Object.hasOwn(pages[role], oldLinks[page]) ? oldLinks[page] : !business ? 'account' : role === 'owner' || role === 'staff' ? 'today' : role === 'guest' && page && page !== 'book' && !guest ? 'account' : 'book';
  if (!business) page = 'account';
  menu(role, guest || reset ? '' : page, rest[0]);
  document.title = business ? `${business.name} – AJORA` : 'AJORA';
  const place = guest ? 'guest' : page + rest.join('/');
  const moved = place !== lastPage;
  lastPage = place;
  main.setAttribute('aria-busy', 'true');
  try {
    if (guest) await guestPage(main, guest, current);
    else if (reset) resetPage(main, reset);
    else await pages[role][page](main, current, rest.filter(Boolean));
  } catch (error) {
    if (!current()) return;
    main.innerHTML = `<div class="page-head"><h1 tabindex="-1">Lehte ei saanud avada</h1></div><p>${esc(error.message)}</p><button type="button" id="retry">Proovi uuesti</button>`;
    main.querySelector('#retry').addEventListener('click', async () => {
      try { await reloadCatalog(); await app.render(); } catch (problem) { toast(problem.message, true); }
    });
  } finally { if (current()) main.removeAttribute('aria-busy'); }
  if (moved && current()) { scrollTo(0, 0); main.querySelector('h1')?.focus({ preventScroll: true }); }
};
document.querySelector('.skip').addEventListener('click', () => main.focus());
try {
  await reloadCatalog();
  addEventListener('hashchange', () => { closeSheets(); void app.render(); });
  addEventListener('popstate', event => { if (!location.hash) void app.render(event); });
  await app.render();
} catch (error) {
  main.innerHTML = `<h1>AJORA ei avanenud</h1><p>${esc(error.message)}</p><p>Värskenda lehte.</p>`;
}
