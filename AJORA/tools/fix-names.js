// Parandab kliendid, kellel on täisnimi nii ees- kui ka perekonnanime lahtris: npm run fix-names
// Peata enne AJORA. Skript teeb varukoopia ja muudab ainult neid kaarte, kus mõlemad lahtrid on täpselt samad.
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { splitName } from '../public/table-file.js';

const source = process.env.AJORA_DB;
if (!source || !existsSync(source)) throw new Error('Andmebaasi ei leitud. Lisa käsu ette AJORA_DB=faili-nimi.sqlite.');
const db = new DatabaseSync(source);
db.exec('PRAGMA busy_timeout = 5000');
const wrong = db.prepare("SELECT user,firstName FROM client_profiles WHERE firstName=lastName AND instr(trim(firstName),' ')>0").all();
if (!wrong.length) console.log('Topeltnimesid ei leitud, midagi ei muudetud.');
else {
  const folder = process.env.AJORA_BACKUP_DIR || 'backups';
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const target = join(folder, `enne-nimede-parandust-${new Date().toISOString().slice(0, 23).replace(/[:T.]/g, '-')}.sqlite`);
  db.prepare('VACUUM INTO ?').run(target);
  // Ühesõnalise nime puhul jääb perekonnanimi tühjaks.
  const single = db.prepare("UPDATE client_profiles SET lastName='' WHERE firstName=lastName AND instr(trim(firstName),' ')=0 AND user IN (SELECT user FROM guest_clients)");
  const update = db.prepare('UPDATE client_profiles SET firstName=?,lastName=? WHERE user=?');
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const { user, firstName } of wrong) { const name = splitName(firstName); update.run(name.firstName, name.lastName, user); }
    const { changes } = single.run();
    db.exec('COMMIT');
    console.log(`Parandatud kliente: ${wrong.length + Number(changes)}. Varukoopia: ${resolve(target)}`);
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
db.close();
