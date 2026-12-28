// Loeb tabeleid CSV-, Exceli (.xlsx) ja kalendrifailist (.ics). Fail loetakse brauseris, serverisse lähevad ainult valitud veerud.
const decode = bytes => {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  // Vanem Excel salvestab eesti tähed Windowsi kodeeringus.
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1257').decode(bytes); }
};
export async function readTable(bytes, name = '') {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsx(bytes);
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error('See on vana Exceli fail (.xls). Ava see Excelis ja salvesta kujul .xlsx või .csv.');
  const text = decode(bytes);
  if (/^\s*BEGIN:VCALENDAR/i.test(text)) return readCalendar(text);
  if (/\.(pdf|docx?|png|jpe?g)$/i.test(name) || text.startsWith('%PDF')) throw new Error('Seda faili ei saa lugeda. Sobivad Exceli (.xlsx), CSV- ja kalendrifail (.ics).');
  return parseCsv(text);
}
export function parseCsv(text) {
  text = text.replace(/^\ufeff/, '').replace(/^sep=(.)\r?\n/i, '');
  const sample = text.split(/\r?\n/).slice(0, 10).join('\n').replace(/"[^"]*"/g, '');
  const separator = ['\t', ';', ',', '|'].map(s => [s, sample.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === separator) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return { rows: rows.filter(r => r.some(Boolean)), warning: '' };
}

const xml = text => text.replace(/&(#x?[\da-f]+|\w+);/gi, (all, code) => code[0] === '#' ? String.fromCodePoint(code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1))) : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[code] ?? all);
const texts = part => [...part.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => xml(m[1])).join('');
async function readXlsx(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), files = new Map();
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Exceli fail on katki. Salvesta see uuesti.');
  for (let i = 0, at = view.getUint32(end + 16, true); i < view.getUint16(end + 10, true); i++) {
    const length = view.getUint16(at + 28, true);
    files.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + length)), { packed: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), at: view.getUint32(at + 42, true) });
    at += 46 + length + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  const read = async name => {
    const file = files.get(name);
    if (!file) return '';
    const start = file.at + 30 + view.getUint16(file.at + 26, true) + view.getUint16(file.at + 28, true), data = bytes.subarray(start, start + file.size);
    return new TextDecoder().decode(file.packed ? await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer() : data);
  };
  const shared = [...(await read('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => texts(m[1]));
  const sheets = [...files.keys()].filter(name => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).sort((a, b) => a.length - b.length || a.localeCompare(b));
  if (!sheets.length) throw new Error('Failis pole ühtegi tabelit.');
  let best = [];
  for (const name of sheets) {
    const rows = [];
    for (const [, content] of (await read(name)).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const row = [];
      for (const [, attributes, inner = ''] of content.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const letters = attributes.match(/\br="([A-Z]+)/)?.[1], type = attributes.match(/\bt="(\w+)"/)?.[1];
        const index = letters ? [...letters].reduce((sum, c) => sum * 26 + c.charCodeAt(0) - 64, 0) - 1 : row.length;
        const value = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? '';
        row[index] = (type === 's' ? shared[Number(value)] ?? '' : type === 'inlineStr' ? texts(inner) : !type && /e/i.test(value) ? String(Number(value)) : xml(value)).trim();
      }
      const full = Array.from(row, cell => cell ?? '');
      if (full.some(Boolean)) rows.push(full);
    }
    if (rows.length > best.length) best = rows;
  }
  return { rows: best, warning: sheets.length > 1 ? 'Failis on mitu lehte. Kasutame seda, kus on kõige rohkem ridu.' : '' };
}

const tallinn = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Tallinn', dateStyle: 'short', timeStyle: 'short' });
export function readCalendar(text) {
  const rows = [['Algus', 'Lõpp', 'Pealkiri', 'Kirjeldus', 'Asukoht', 'Olek']];
  let event = null, allDay = 0, repeating = 0;
  const plain = value => value.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
  const stamp = value => {
    const m = value.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)?(Z)?$/);
    if (!m) return '';
    return m[7] ? tallinn.format(new Date(Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5]))) : `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`;
  };
  for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    const m = line.match(/^([\w-]+)((?:;(?:"[^"]*"|[^":])*)?):(.*)$/);
    if (!m) continue;
    const key = m[1].toUpperCase(), value = m[3].trim();
    if (key === 'BEGIN' && /^VEVENT$/i.test(value)) event = {};
    else if (key === 'BEGIN' && event) event.inner = (event.inner ?? 0) + 1;
    else if (key === 'END' && /^VEVENT$/i.test(value) && event) {
      if (!event.DTSTART) allDay++;
      else { if (event.RRULE) repeating++; rows.push([event.DTSTART, event.DTEND ?? '', event.SUMMARY ?? '', event.DESCRIPTION ?? '', event.LOCATION ?? '', event.STATUS ?? '']); }
      event = null;
    } else if (key === 'END' && event) event.inner--;
    else if (event && !event.inner) event[key] = key.startsWith('DT') ? stamp(value) : plain(value);
  }
  return { rows, warning: [allDay && `Terve päeva sündmusi ei tooda üle: ${allDay}.`, repeating && `Korduvatest sündmustest tuuakse üle ainult esimene kord: ${repeating}. Lisa ülejäänud ise.`].filter(Boolean).join(' ') };
}

// Kuupäev ja kellaaeg eri kujudel: 28.12.2026, 2026-12-28 10:00, 28/12/2026, 28. dets 2026 ja Exceli päevanumber.
const monthNames = ['jaan|jan', 'veeb|feb', 'märts|mär|mar', 'apr', 'mai|may', 'juuni|jun', 'juuli|jul', 'aug', 'sept|sep', 'okt|oct', 'nov', 'dets|dec'];
const pad = value => String(value).padStart(2, '0');
export function parseDay(value) {
  value = String(value ?? '').trim();
  let m, y, mo, d;
  if (/^\d{4,5}(\.\d+)?$/.test(value) && Number(value) > 3000) return new Date((Math.floor(Number(value)) - 25569) * 86400000).toISOString().slice(0, 10);
  if ((m = value.match(/^\D{0,14}(\d{4})[-./](\d{1,2})[-./](\d{1,2})/))) [, y, mo, d] = m;
  else if ((m = value.match(/(\d{1,2})\s?[-./]\s?(\d{1,2})\s?[-./]\s?(\d{4}|\d{2})(?!\d)/))) { [, d, mo, y] = m; if (mo > 12 && d <= 12) [d, mo] = [mo, d]; }
  else {
    const index = monthNames.findIndex(names => new RegExp(`(^|[^a-zäöõü])(${names})`, 'i').test(value));
    if (index < 0) return '';
    mo = index + 1; y = value.match(/\d{4}/)?.[0]; d = value.match(/(?<!\d)\d{1,2}(?![\d:])/)?.[0];
  }
  if (!y || !d) return '';
  if (y.length === 2) y = Number(y) > 40 ? `19${y}` : `20${y}`;
  const day = `${y}-${pad(mo)}-${pad(d)}`, instant = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(+instant) && instant.toISOString().slice(0, 10) === day ? day : '';
}
// Kõik kellaajad lahtris minutites, näiteks „10:00–11:30“ annab [600, 690].
export function parseTimes(value) {
  value = String(value ?? '').trim();
  if (/^(\d{5})?0?\.\d+$/.test(value) || /^\d{5}\.\d+$/.test(value)) return [Math.round(Number(value) % 1 * 1440)];
  const clocks = [...value.matchAll(/(?<![\d.:])(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?\.?m?/gi)];
  const found = clocks.length ? clocks : [...value.matchAll(/^(?:kell\s*)?(\d{1,2})[.](\d{2})(?:\s*[-–]\s*(\d{1,2})[.](\d{2}))?$/g)].flatMap(m => m[3] ? [m, [0, m[3], m[4]]] : [[0, m[1], m[2]]]);
  return found.map(m => (Number(m[1]) % (/[ap]/i.test(clocks.length && m[3] || '') ? 12 : 24) + (clocks.length && /p/i.test(m[3] ?? '') ? 12 : 0)) * 60 + Number(m[2]));
}
export function parseDuration(value) {
  value = String(value ?? '').trim().toLowerCase().replace(',', '.');
  const clock = value.match(/^(\d{1,2}):(\d{2})/);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  const hours = value.match(/([\d.]+)\s*(h|t)/), minutes = value.match(/(\d+)\s*m/);
  if (hours || minutes) return Math.round((hours ? Number(hours[1]) * 60 : 0) + (minutes ? Number(minutes[1]) : 0));
  return /^\d+$/.test(value) ? Number(value) : 0;
}
export function parseMoney(value) {
  const text = String(value ?? '').replace(/[^\d.,]/g, '').replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.');
  return text && Number.isFinite(Number(text)) ? Math.round(Number(text) * 100) : null;
}
export function splitName(value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim(), comma = text.match(/^([^,]+), ([^,]+)$/);
  if (comma) return { firstName: comma[2], lastName: comma[1] };
  const parts = text.split(' ');
  return parts.length < 2 ? { firstName: text, lastName: '' } : { firstName: parts.slice(0, -1).join(' '), lastName: parts.at(-1) };
}

// Kui täisnimi on kogemata mõlemas nimelahtris või eesnime veerus, jagatakse see õigesti kaheks.
export function personName(first, last, full) {
  const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim(), a = clean(first), b = clean(last), low = a.toLowerCase(), end = b.toLowerCase();
  if (!a && !b) return splitName(full);
  if (!a || !b || low === end) return splitName(a || b);
  if (low.endsWith(` ${end}`)) return { firstName: a.slice(0, -b.length - 1), lastName: b };
  if (low.startsWith(`${end} `)) return { firstName: a.slice(b.length + 1), lastName: b };
  if (end.startsWith(`${low} `)) return { firstName: a, lastName: b.slice(a.length + 1) };
  return { firstName: a, lastName: b };
}

const bothNames = /ees.*pere|pere.*ees|first.*last|täisnimi|full.?name/i;
const guesses = {
  birthDate: /sünni|birth|\bdob\b/i, firstName: /eesnimi|first.?name|given/i, lastName: /perek|perenimi|last.?name|surname|family/i,
  email: /e-?post|e-?mail|meil/i, phone: /telef|phone|mobii?l|gsm/i,
  employee: /töötaja|teenindaja|spetsialist|meister|staff|employee|team|provider|resource/i, service: /teenus|service|protseduur|treatment/i,
  duration: /kestus|duration|pikkus/i, end: /lõpp|lõpeb|\bend|until/i, price: /hind|price|summa|amount|total|maksumus/i, status: /staatus|olek|status|seisund/i,
  day: /kuupäev|\bdate|päev|algus|algab|start|\baeg/i, start: /\bkell|algus|algab|start|time|\baeg/i, note: /märk|lisainfo|note|kommentaar|comment|kirjeldus/i, name: /klien|client|customer|nimi|name|pealkiri|title/i
};
const wrong = /loodud|created|muudetud|updated|modified|booked on|\bid\b/i;
export function guessColumns(header, fields) {
  const used = new Set(), result = {};
  for (const field of Object.keys(guesses).filter(name => fields.includes(name))) {
    const index = header.findIndex((title, i) => !used.has(i) && guesses[field].test(title) && !wrong.test(title) && !(['firstName', 'lastName'].includes(field) && bothNames.test(title)) && (field === 'birthDate' || !guesses.birthDate.test(title)));
    if (index >= 0) { result[field] = index; used.add(index); }
  }
  return result;
}
// Pealkirjarida ei pruugi olla esimene, sest mõni süsteem kirjutab ette aruande nime.
export function splitHeader(rows, fields) {
  let best = -1, most = 0;
  rows.slice(0, 10).forEach((row, index) => { const hits = Object.keys(guessColumns(row, fields)).length; if (hits > most && row.filter(Boolean).length >= hits) { best = index; most = hits; } });
  const width = Math.max(...rows.map(row => row.length));
  return { header: Array.from({ length: width }, (_, i) => best >= 0 && rows[best][i] || `Veerg ${i + 1}`), rows: rows.slice(best + 1) };
}
