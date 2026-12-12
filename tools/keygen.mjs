#!/usr/bin/env node
// GlyphMotion Studio licence keys (run in Termux / any Node 18+).
//   node tools/keygen.mjs init               create your signing key (once) and put the public half in js/config.js
//   node tools/keygen.mjs issue buyer@mail [months]   print a Pro key for that buyer (default 3 months)
//   node tools/keygen.mjs verify <key>       check a key
// The private key stays in ~/.glyphmotion/license-private.pem. Never upload or share that file:
// anyone who has it can make licence keys. Back it up somewhere safe (if you lose it, old keys
// still work but you cannot make new ones without re-deploying a new public key).
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOME = path.join(os.homedir(), '.glyphmotion');
const PRIV = path.join(HOME, 'license-private.pem');
const LOG = path.join(HOME, 'issued.csv');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = path.join(ROOT, 'js', 'config.js');

function loadKey() {
  if (!fs.existsSync(PRIV)) { console.error('No signing key yet. Run: node tools/keygen.mjs init'); process.exit(1); }
  return crypto.createPrivateKey(fs.readFileSync(PRIV));
}
function writePublic(priv) {
  const jwk = crypto.createPublicKey(priv).export({ format: 'jwk' });
  const pub = JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y });
  let src = fs.readFileSync(CONFIG, 'utf8');
  src = src.replace(/publicKeyJwk:\s*[^\n]*\n/, `publicKeyJwk: ${pub},\n`);
  fs.writeFileSync(CONFIG, src);
  return pub;
}
function addMonths(d, m) { const x = new Date(d); x.setUTCMonth(x.getUTCMonth() + m); return x; }
function sign(priv, email, months) {
  const now = new Date(), data = { e: email, p: 'pro', i: now.toISOString().slice(0, 10) };
  if (months > 0) data.x = addMonths(now, months).toISOString().slice(0, 10);
  const payload = Buffer.from(JSON.stringify(data)).toString('base64url');
  const sig = crypto.sign('sha256', Buffer.from(payload), { key: priv, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `GMS-${payload}.${sig}`;
}

const [cmd, arg, arg2] = process.argv.slice(2);
if (cmd === 'init') {
  fs.mkdirSync(HOME, { recursive: true, mode: 0o700 });
  let priv;
  if (fs.existsSync(PRIV)) { priv = loadKey(); console.log('Using your existing signing key.'); }
  else {
    priv = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
    fs.writeFileSync(PRIV, priv.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600 });
    console.log('New signing key saved to ' + PRIV + '  (keep a backup, never share it)');
  }
  writePublic(priv);
  console.log('Public key written to js/config.js');
} else if (cmd === 'issue') {
  const email = String(arg || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { console.error('Usage: node tools/keygen.mjs issue buyer@email.com'); process.exit(1); }
  const months = arg2 === undefined ? 3 : Number(arg2);
  if (!Number.isInteger(months) || months < 0) { console.error('Months must be a whole number (0 = never ends)'); process.exit(1); }
  const key = sign(loadKey(), email, months);
  const until = JSON.parse(Buffer.from(key.slice(4).split('.')[0], 'base64url').toString()).x || 'never';
  fs.mkdirSync(HOME, { recursive: true, mode: 0o700 });
  fs.appendFileSync(LOG, `${new Date().toISOString()},${email},${until}\n`);
  console.log('\nLicence key for ' + email + '  (Pro until ' + until + '):\n\n' + key + '\n\nSend this whole key to the buyer. They paste it in GlyphMotion Studio > Go Pro > Activate.\n');
} else if (cmd === 'verify') {
  const raw = String(arg || '').replace(/^GMS-/i, '');
  const [p, s] = raw.split('.');
  try {
    const ok = crypto.verify('sha256', Buffer.from(p), { key: crypto.createPublicKey(loadKey()), dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'));
    console.log(ok ? 'VALID · ' + Buffer.from(p, 'base64url').toString() : 'NOT VALID');
  } catch (e) { console.log('NOT VALID'); }
} else {
  console.log('Usage:\n  node tools/keygen.mjs init\n  node tools/keygen.mjs issue buyer@email.com [months]\n  node tools/keygen.mjs verify <key>');
}
