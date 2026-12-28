import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { runtimeConfig } from '../runtime-config.js';

const root = new URL('../', import.meta.url);
const cwd = fileURLToPath(root);
const dummyMail = () => ({ AJORA_RESEND_KEY: randomBytes(18).toString('hex'), AJORA_EMAIL_FROM: 'sender@example.test' });

test('development, demo and test do not enable real mail or share the default database', () => {
  const mail = dummyMail();
  assert.equal(runtimeConfig(mail).dbPath, 'ajora.sqlite');
  assert.equal(runtimeConfig(mail).mailEnabled, false);
  assert.equal(runtimeConfig({ ...mail, AJORA_DEMO: '1' }).dbPath, 'ajora-demo.sqlite');
  assert.throws(() => runtimeConfig({ AJORA_DEMO: '1', HOST: '0.0.0.0' }), /ainult kohalikus/);
  assert.throws(() => runtimeConfig({ AJORA_DEMO: '1', AJORA_DB: 'ajora.sqlite' }), /eraldi andmebaasi/);
  assert.throws(() => runtimeConfig({ AJORA_ENV: 'test' }), /eraldi AJORA_DB/);
  assert.throws(() => runtimeConfig({ AJORA_ENV: 'test', AJORA_DB: 'ajora.sqlite' }), /eraldi andmebaasi/);
  assert.equal(runtimeConfig({ ...mail, AJORA_ENV: 'test', AJORA_DB: ':memory:' }).mailEnabled, false);
});

test('production needs explicit database, secure cookies and consent to migrate; rejects legacy demo', t => {
  const directory = mkdtempSync(join(tmpdir(), 'ajora-upgrade-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const dbPath = join(directory, 'release.sqlite');
  const db = new DatabaseSync(dbPath);
  try {
    db.exec(readFileSync(new URL('schema.sql', root), 'utf8'));
    db.exec(`INSERT INTO businesses VALUES (1,'stuudio-b','Näidisstuudio');
      INSERT INTO users (id,business,email,password,role) VALUES (1,1,'demo@ajora.test','!','owner');`);
    const env = { ...process.env, HOST: '127.0.0.1', PORT: '0', AJORA_ENV: 'production', AJORA_SECURE: '1',
      AJORA_DB: dbPath, AJORA_DEMO: '0', AJORA_PUBLIC_URL: '', AJORA_MAIL_DISABLED: '1', AJORA_MIGRATE: '0' };
    assert.throws(() => runtimeConfig({ ...env, AJORA_DB: 'relative.sqlite' }), /absoluutset/);
    assert.throws(() => runtimeConfig({ ...env, AJORA_SECURE: '0' }), /AJORA_SECURE=1/);
    assert.throws(() => runtimeConfig({ ...env, AJORA_DEMO: '1' }), /mitte-päriskeskkonnas/);
    assert.equal(runtimeConfig({ ...env, ...dummyMail() }).mailEnabled, false);
    for (const [allow, message] of [['0', /vajab migratsiooni/], ['1', /näidiskontot/]]) {
      const run = spawnSync(process.execPath, ['server.js'], { cwd, env: { ...env, AJORA_MIGRATE: allow }, encoding: 'utf8', timeout: 3000 });
      assert.equal(run.status, 1);
      assert.match(run.stderr, message);
      assert.equal(db.prepare('PRAGMA user_version').get().user_version, 0);
      assert.equal(db.prepare('SELECT count(*) AS count FROM users').get().count, 1);
    }
  } finally { db.close(); }
});

test('fresh demo generates a local password, accepts it, and does not print it at restart', { timeout: 10000 }, async t => {
  const directory = mkdtempSync(join(tmpdir(), 'ajora-demo-'));
  const dbPath = join(directory, 'separate-demo.sqlite');
  let child;
  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit');
    child.kill();
    await exited;
  }
  t.after(async () => { await stop(); rmSync(directory, { recursive: true, force: true }); });
  function start(expectPassword) {
    child = spawn(process.execPath, ['server.js'], { cwd, env: { ...process.env, ...dummyMail(), HOST: '127.0.0.1', PORT: '0',
      AJORA_ENV: 'development', AJORA_DEMO: '1', AJORA_DB: dbPath, AJORA_PUBLIC_URL: '', AJORA_SECURE: '0' } });
    return new Promise((resolve, reject) => {
      const state = { output: '', base: '', credential: '' };
      child.stdout.on('data', chunk => {
        state.output += chunk;
        state.base = state.output.match(/http:\/\/127\.0\.0\.1:[1-9]\d*/)?.[0] || '';
        state.credential = state.output.match(/Ühekordselt kuvatav demoparool: ([\w-]{24})\r?\n/)?.[1] || '';
        if (state.base && (!expectPassword || state.credential)) resolve(state);
      });
      child.once('error', reject);
      child.once('exit', code => reject(new Error(`Demo server peatus (${code}).`)));
    });
  }
  const first = await start(true);
  const login = async base => fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug: 'stuudio-b', email: 'demo@ajora.test', password: first.credential }) });
  assert.equal((await login(first.base)).status, 200);
  const interfaceCode = await (await fetch(`${first.base}/app.js`)).text();
  assert.equal(interfaceCode.includes(first.credential), false);
  await stop();
  const restarted = await start(false);
  assert.equal((await login(restarted.base)).status, 200);
  assert.equal(restarted.output.includes('Ühekordselt kuvatav demoparool:'), false);
});
