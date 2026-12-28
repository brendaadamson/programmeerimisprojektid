// Sisselogimine, kontod, paroolid ja andmekaitse leht.
import { app, api, contactLines, dateField, download, esc, field, formEnd, onClick, onSubmit, pageHead, refresh, reloadCatalog, toast } from './core.js';

const newPassword = (label = 'Parool') => field('password', label, '', { type: 'password', attrs: 'minlength="10" maxlength="128" autocomplete="new-password"', hint: 'Vähemalt 10 märki.' });
const profileFields = (p = {}, birthday = false) => `<div class="pair">${field('firstName', 'Eesnimi', p.firstName, { attrs: 'autocomplete="given-name" maxlength="100"' })}${field('lastName', 'Perekonnanimi', p.lastName, { attrs: 'autocomplete="family-name" maxlength="100"' })}</div>
  ${field('phone', 'Telefon', p.phone, { type: 'tel', attrs: 'autocomplete="tel" maxlength="32"' })}${dateField('birthDate', 'Sünnikuupäev', { value: p.birthDate ?? '', min: '1900-01-01', max: app.catalog.today, required: birthday })}`;

async function enter(action, values) {
  const { slug } = await api(action, { slug: app.slug, ...values });
  app.slug = slug;
  history.replaceState(null, '', `/?company=${encodeURIComponent(slug)}${action === 'register' ? '#book' : ''}`);
  await reloadCatalog();
  await app.render();
  toast(action === 'company' ? 'Tere tulemast! Alustame seadistamisest.' : action === 'register' ? 'Konto on loodud. Vali teenus.' : 'Oled sisse logitud.');
}
const companyForm = () => `<form id="company" class="stack">${field('name', 'Ettevõtte nimi', '', { attrs: 'maxlength="100"' })}${field('slug', 'Lühinimi lingis', '', { attrs: 'pattern="[a-z0-9]+(-[a-z0-9]+)*" maxlength="64"', hint: 'Väiketähed, numbrid ja sidekriips, näiteks minu-stuudio.' })}
  ${field('email', 'Sinu e-post', '', { type: 'email', attrs: 'autocomplete="email"' })}${newPassword()}${formEnd('Loo ettevõte')}</form>`;
export function accountPage(root) {
  const { business, signup, demo } = app.catalog;
  if (!business) {
    root.innerHTML = pageHead(signup ? 'Alusta AJORAga' : 'Ettevõtet ei leitud') + (signup ? `<section class="panel narrow"><p>Loo oma ettevõte. Seejärel lisad teenused ja tööajad ning saad klientidele lingi jagada.</p>${companyForm()}</section>` : '<p>Kontrolli linki, mille ettevõte sulle andis.</p>');
    if (signup) bindCompany();
    return;
  }
  root.innerHTML = pageHead('Logi sisse') + `<div class="cards"><section class="panel"><form id="login" class="stack">${field('email', 'E-post', '', { type: 'email', attrs: 'autocomplete="username"' })}${field('password', 'Parool', '', { type: 'password', attrs: 'autocomplete="current-password"' })}${formEnd('Logi sisse', '<a href="#forgot">Unustasid parooli?</a>')}</form>
      ${demo ? '<p class="note">Näidiskonto: demo@ajora.test. Parooli kuvas Terminal demo esimesel käivitamisel.</p>' : ''}</section>
    <section class="panel"><h2>Uus klient?</h2><p>Kontoga näed kõiki oma aegu ega pea andmeid uuesti sisestama. Broneerida saad ka <a href="#book">ilma kontota</a>.</p><details><summary>Loo kliendikonto</summary><form id="register" class="stack">${profileFields({}, true)}<p class="muted">Sünnikuupäeva küsime selleks, et saaksime sind õigel päeval meeles pidada.</p>${field('email', 'E-post', '', { type: 'email', attrs: 'autocomplete="email" maxlength="254"' })}${newPassword()}${formEnd('Loo konto')}</form></details>
      ${signup ? `<details><summary>Lisa uus ettevõte</summary>${companyForm()}</details>` : ''}</section></div>`;
  onSubmit(root.querySelector('#login'), v => enter('login', v));
  onSubmit(root.querySelector('#register'), v => enter('register', v));
  if (signup) bindCompany();
  function bindCompany() {
    const form = root.querySelector('#company'), { name, slug } = form.elements;
    let own = false;
    slug.addEventListener('input', () => { own = true; });
    // Pakub lühinime ettevõtte nime järgi: „Stuudio Õnn“ → „stuudio-onn“.
    name.addEventListener('input', () => { if (!own) slug.value = name.value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); });
    onSubmit(form, v => enter('company', v));
  }
}
const passwordPanel = '<section class="panel"><h2>Parool</h2><form id="password" class="stack">' + '%' + '</form></section>';
function passwordForm() {
  return passwordPanel.replace('%', field('current', 'Praegune parool', '', { type: 'password', attrs: 'autocomplete="current-password"' }) + newPassword('Uus parool') + formEnd('Muuda parool'));
}
function bindPassword(root) {
  const form = root.querySelector('#password');
  onSubmit(form, async v => { await api('password', v); form.reset(); toast('Parool on muudetud. Teised seadmed logiti välja.'); });
}
export async function logout() {
  await api('logout', {});
  history.replaceState(null, '', `/?company=${encodeURIComponent(app.slug)}`);
  await refresh('Oled välja logitud.');
}
export async function profilePage(root, current) {
  const client = app.catalog.user.role === 'client';
  const profile = client ? await api('client-profile') : null;
  if (!current()) return;
  root.innerHTML = pageHead(client ? 'Minu andmed' : 'Minu konto', '<button type="button" class="secondary" id="logout">Logi välja</button>') + `<p>${esc(app.catalog.user.email)}</p><div class="cards">${client ? `<section class="panel"><h2>Kontaktandmed</h2><form id="profile" class="stack">${profileFields(profile)}${formEnd('Salvesta andmed')}</form></section>` : ''}${passwordForm()}
    ${client ? `<section class="panel"><h2>Andmete koopia</h2><p>Laadi alla kõik, mida ${esc(app.catalog.business.name)} sinu kohta AJORAs hoiab. Kustutamiseks võta meiega ühendust.</p><div class="contacts">${contactLines()}</div><button type="button" class="secondary" id="my-data">Laadi andmed alla</button></section>` : ''}</div>`;
  bindPassword(root);
  onClick(root, '#logout', logout);
  if (!client) return;
  onSubmit(root.querySelector('#profile'), async v => { await api('client-profile', v); await refresh('Andmed on salvestatud.'); });
  onClick(root, '#my-data', async () => download('minu-andmed.json', JSON.stringify(await api('my-data'), null, 2), 'application/json'));
}
export function resetPage(root, token) {
  root.innerHTML = pageHead('Määra uus parool') + `<section class="panel narrow"><form class="stack">${newPassword('Uus parool')}${formEnd('Salvesta parool')}</form></section>`;
  onSubmit(root.querySelector('form'), async ({ password }) => {
    await api('reset-password', { token, password });
    history.replaceState(null, '', `/?company=${encodeURIComponent(app.slug)}#account`);
    await refresh('Parool on salvestatud. Logi uue parooliga sisse.');
  });
}
export function forgotPage(root) {
  const { passwordEmail } = app.catalog;
  root.innerHTML = pageHead('Unustasid parooli?') + `<section class="panel narrow">${passwordEmail ? `<p>Saadame sulle lingi, millega saad uue parooli määrata.</p><form class="stack">${field('email', 'E-post', '', { type: 'email', attrs: 'autocomplete="email"' })}${formEnd('Saada link')}</form>` : `<p>Võta meiega ühendust ja saadame sulle lingi uue parooli määramiseks.</p><div class="contacts">${contactLines()}</div>`}</section>`;
  if (passwordEmail) onSubmit(root.querySelector('form'), async v => { await api('forgot-password', v); toast('Kui sellel aadressil on konto, saatsime sinna lingi. See kehtib ühe tunni.'); });
}
export function privacyPage(root) {
  const { name, privacy } = app.catalog.business;
  root.innerHTML = pageHead('Sinu andmed') + `<section class="panel prose"><h2>Mida me salvestame</h2><p>Broneerimiseks salvestab ${esc(name)} sinu nime, telefoni, e-posti, broneeringud ja märkused, mille ise lisad. Konto loomisel küsime ka sünnikuupäeva. Ilma kontota broneerides on see vabatahtlik.</p><p>Teenindaja võib märkida sind oma püsikliendiks. Siis näeb ta sinu sünnipäeva oma kalendris, et sind meeles pidada. Kui sa seda ei soovi, anna meile teada.</p><p>Andmeid näevad ettevõtte omanik ja töötajad. Broneeringu teated saadetakse sinu e-postile.</p>
    <p>AJORA kasutab ühte küpsist, mis hoiab sind sisse logituna. Jälgimisküpsiseid ei ole.</p>${privacy ? `<h2>Lisainfo</h2><p class="lines">${esc(privacy)}</p>` : ''}<h2>Küsimused ja kustutamine</h2><div class="contacts">${contactLines() || '<p>Pöördu otse ettevõtte poole.</p>'}</div></section>`;
}
