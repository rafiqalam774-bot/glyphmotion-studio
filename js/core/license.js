// Pro licences: keys are signed on the seller's phone with an ECDSA P-256 private key (tools/keygen.mjs)
// and verified here with the public key from config.js. No server, no payment API needed.
// Key format: base64url(JSON {e: email, p: 'pro', i: issued date}) + '.' + base64url(signature)
import { CONFIG } from '../config.js';

const LS = 'gms.license.v1';
let state = null;   // {key, email, issued, expires}
let ended = null;   // date an expired saved key ended, so the app can say so

const b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));

export const licensingEnabled = () => !!CONFIG.publicKeyJwk;
export const isPro = () => !licensingEnabled() || !!state;
export const licensee = () => state && state.email;
export const expires = () => state && state.expires;
export const endedOn = () => ended;
const today = () => new Date().toISOString().slice(0, 10);

export async function verifyKey(raw) {
  const key = String(raw || '').trim().replace(/\s+/g, '').replace(/^GMS-/i, '');
  const [p, s] = key.split('.');
  if (!p || !s) return { ok: false, error: 'That does not look like a GlyphMotion licence key' };
  let payload;
  try { payload = JSON.parse(new TextDecoder().decode(b64u(p))); } catch (e) { return { ok: false, error: 'That licence key is damaged. Copy it again exactly as you received it.' }; }
  if (!crypto || !crypto.subtle) return { ok: false, error: 'This browser cannot check licence keys (open the app over https)' };
  try {
    const pub = await crypto.subtle.importKey('jwk', CONFIG.publicKeyJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const good = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, b64u(s), new TextEncoder().encode(p));
    if (!good || payload.p !== 'pro') return { ok: false, error: 'This licence key is not valid' };
  } catch (e) { return { ok: false, error: 'This licence key is not valid' }; }
  if (payload.x && today() > payload.x) return { ok: false, expired: payload.x, error: `This licence ended on ${payload.x}. Renew Pro to get a new key.` };
  return { ok: true, key, email: payload.e, issued: payload.i, expires: payload.x || null };
}

export async function activate(raw) {
  const r = await verifyKey(raw);
  if (r.ok) { ended = null; state = { key: r.key, email: r.email, issued: r.issued, expires: r.expires }; try { localStorage.setItem(LS, JSON.stringify(state)); } catch (e) {} }
  return r;
}

export async function restore() {
  if (!licensingEnabled()) return true;
  let saved = null; try { saved = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) {}
  if (!saved || !saved.key) return false;
  const r = await verifyKey(saved.key);       // re-checked on every launch, so an edited key stops working
  state = r.ok ? { key: r.key, email: r.email, issued: r.issued, expires: r.expires } : null;
  ended = r.expired || null;
  return !!state;
}

export function deactivate() { state = null; try { localStorage.removeItem(LS); } catch (e) {} }

export const PRO_FEATURES = {
  gradient: 'Gradients', effects: 'Shadows, blur & blend modes', builder: 'Shape builder', knife: 'Knife tool',
  offset: 'Offset path', divide: 'Divide', textOnPath: 'Text on path', export4x: '4× PNG export', projects: 'Unlimited saved projects',
};
export const FREE_PROJECTS = 3;
