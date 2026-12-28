import { existsSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';

export function runtimeConfig(env = process.env) {
  const appEnv = env.AJORA_ENV || (env.NODE_ENV === 'production' ? 'production' : 'development');
  if (!['development', 'test', 'production'].includes(appEnv)) throw new Error('AJORA_ENV peab olema development, test või production.');
  const production = appEnv === 'production';
  const demo = env.AJORA_DEMO === '1';
  const host = env.HOST || '127.0.0.1';
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT peab olema täisarv vahemikus 0–65535.');
  if (demo && (production || !['127.0.0.1', '::1', 'localhost'].includes(host))) {
    throw new Error('AJORA demo on lubatud ainult kohalikus mitte-päriskeskkonnas.');
  }
  if (appEnv === 'test' && !env.AJORA_DB) throw new Error('Testikeskkond nõuab eraldi AJORA_DB seadistust.');
  const dbPath = env.AJORA_DB || (demo ? 'ajora-demo.sqlite' : 'ajora.sqlite');
  if ((demo || appEnv === 'test') && resolve(dbPath) === resolve('ajora.sqlite')) throw new Error('Demo ja testide jaoks kasuta eraldi andmebaasi.');
  const secure = env.AJORA_SECURE === '1';
  if (production && (!env.AJORA_DB || !isAbsolute(dbPath) || !existsSync(dbPath) || !secure)) {
    throw new Error('Päriskeskkond nõuab olemasoleva andmebaasi absoluutset AJORA_DB teed ja AJORA_SECURE=1.');
  }
  const mailKey = env.AJORA_RESEND_KEY;
  const mailFrom = env.AJORA_EMAIL_FROM;
  const mailEnabled = production && env.AJORA_MAIL_DISABLED !== '1' && Boolean(mailKey && mailFrom);
  const publicUrl = env.AJORA_PUBLIC_URL && new URL(env.AJORA_PUBLIC_URL);
  if (publicUrl && (publicUrl.protocol !== 'https:' || publicUrl.pathname !== '/' || publicUrl.search || publicUrl.hash || publicUrl.username || publicUrl.password)) {
    throw new Error('AJORA_PUBLIC_URL peab olema AJORA HTTPS-juuraadress.');
  }
  return { openSignup: !production || env.AJORA_OPEN_SIGNUP === '1', trustProxy: env.AJORA_TRUST_PROXY === '1', appEnv, production, demo, host, port, dbPath, secure, mailKey, mailFrom, mailEnabled, publicUrl,
    allowMigration: !production || env.AJORA_MIGRATE === '1' };
}
