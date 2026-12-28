// Omaniku parooli taastamine serveri arvutis:
// npm run owner-reset -- ettevõtte-tunnus omanik@example.ee
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';

const [slug, email] = process.argv.slice(2);
const path = process.env.AJORA_DB || 'ajora.sqlite';
if (!slug || !email) throw new Error('Kasutus: npm run owner-reset -- ettevõtte-tunnus omanik@example.ee');
if (!existsSync(path)) throw new Error(`Andmebaasi ei leitud: ${path}`);
const db = new DatabaseSync(path);
db.exec('PRAGMA busy_timeout = 5000');
const owner = db.prepare("SELECT u.id FROM users u JOIN businesses b ON b.id=u.business WHERE b.slug=? AND u.email=? AND u.role='owner'").get(slug, email.toLowerCase());
if (!owner) throw new Error('Sellist omaniku kontot ei leitud.');
const token = randomBytes(32).toString('hex');
db.prepare('DELETE FROM password_resets WHERE user=?').run(owner.id);
db.prepare('INSERT INTO password_resets VALUES (?,?,?)').run(createHash('sha256').update(token).digest('hex'), owner.id, Date.now() + 3600000);
console.log(`Ava see aadress oma AJORA lehel. Link kehtib ühe tunni ja ühe korra:\n/?company=${slug}#reset=${token}`);
