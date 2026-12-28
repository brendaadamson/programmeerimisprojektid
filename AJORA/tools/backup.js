// Teeb töötavast andmebaasist tervikliku koopia: npm run backup
// Koopia sisaldab klientide andmeid. Hoia seda kaitstud kohas ja mitte GitHubis.
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const source = process.env.AJORA_DB || 'ajora.sqlite';
const folder = process.env.AJORA_BACKUP_DIR || 'backups';
if (!existsSync(source)) throw new Error(`Andmebaasi ei leitud: ${resolve(source)}`);
mkdirSync(folder, { recursive: true, mode: 0o700 });
const target = join(folder, `ajora-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.sqlite`);
const db = new DatabaseSync(source);
db.exec('PRAGMA busy_timeout = 5000');
db.prepare('VACUUM INTO ?').run(target);
db.close();
const copy = new DatabaseSync(target, { readOnly: true });
const state = copy.prepare('PRAGMA integrity_check').get().integrity_check;
copy.close();
if (state !== 'ok') throw new Error(`Koopia pole terve: ${state}`);
console.log(`Varukoopia on tehtud ja kontrollitud: ${resolve(target)}`);
