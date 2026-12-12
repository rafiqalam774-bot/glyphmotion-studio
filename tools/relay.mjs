#!/usr/bin/env node
// Free relay for payment screenshots: Google Apps Script receives the upload from the website
// and forwards it to your Telegram bot. The bot token then lives only in your Google script,
// not in the public website.
//   node tools/relay.mjs            writes the script to Downloads/glyphmotion-relay.txt (copy it into script.google.com)
//   node tools/relay.mjs <web app URL>   connects the website to that relay and removes the token from the site
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'js', 'config.js');
const C = (await import('file://' + FILE + '?t=' + Date.now())).CONFIG;
const T = C.telegram || {};
const STORE = path.join(os.homedir(), '.glyphmotion', 'telegram.json');   // private copy, so the site can drop the token
const arg = String(process.argv[2] || '').trim();

let bot = { botToken: T.botToken || '', chatId: T.chatId || '' };
if (!bot.botToken && fs.existsSync(STORE)) bot = JSON.parse(fs.readFileSync(STORE, 'utf8'));
if (arg !== 'test' && (!bot.botToken || !bot.chatId)) { console.error('Connect Telegram first: node tools/telegram.mjs <bot token>'); process.exit(1); }
if (bot.botToken) { fs.mkdirSync(path.dirname(STORE), { recursive: true, mode: 0o700 }); fs.writeFileSync(STORE, JSON.stringify(bot), { mode: 0o600 }); }

if (arg === 'test') {
  if (!T.relay) { console.error('No relay connected yet. Run: node tools/relay.mjs <web app URL>'); process.exit(1); }
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const r = await fetch(T.relay, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ email: 'test@glyphmotion.test', months: 3, price: C.price.usd, image: png }) }).then(x => x.text()).catch(e => 'ERROR ' + e);
  console.log('Relay answered: ' + r.slice(0, 300) + (r.includes('"ok":true') ? '\n\nWorking. Check Telegram for a test photo.' : '\n\nNot working yet. Send this output to get help.'));
  process.exit(0);
}
if (!arg) {
  const code = `// GlyphMotion Studio payment relay. Paste ALL of this into script.google.com, then Deploy > New deployment > Web app.
const TOKEN = ${JSON.stringify(bot.botToken)};
const CHAT = ${JSON.stringify(String(bot.chatId))};

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    const email = String(d.email || '').trim().slice(0, 120);
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) return out({ ok: false, error: 'bad email' });
    if (!d.image || d.image.length > 14000000) return out({ ok: false, error: 'bad image' });
    const months = Math.max(0, Math.min(24, parseInt(d.months, 10) || 0));
    const caption = 'GlyphMotion Pro payment\\nEmail: ' + email + '\\nPlan: ' + (months ? months + ' months' : 'lifetime') + ' · $' + Number(d.price || 0) +
      '\\n\\nnode tools/keygen.mjs issue ' + email + ' ' + months;
    const photo = Utilities.newBlob(Utilities.base64Decode(d.image), 'image/jpeg', 'payment.jpg');
    let r = UrlFetchApp.fetch('https://api.telegram.org/bot' + TOKEN + '/sendPhoto', { method: 'post', payload: { chat_id: CHAT, caption: caption, photo: photo }, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) r = UrlFetchApp.fetch('https://api.telegram.org/bot' + TOKEN + '/sendDocument', { method: 'post', payload: { chat_id: CHAT, caption: caption, document: photo }, muteHttpExceptions: true });
    const j = JSON.parse(r.getContentText());
    return out(j.ok ? { ok: true } : { ok: false, error: j.description || 'telegram error' });
  } catch (err) { return out({ ok: false, error: String(err) }); }
}
function doGet() { return out({ ok: true, service: 'glyphmotion-relay' }); }
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
`;
  const dl = path.join(os.homedir(), 'storage', 'downloads');
  const dest = fs.existsSync(dl) ? path.join(dl, 'glyphmotion-relay.txt') : path.join(ROOT, 'glyphmotion-relay.txt');
  fs.writeFileSync(dest, code, { mode: 0o600 });
  console.log('Relay script saved to ' + dest + '\nIt contains your bot token: delete this file after pasting it into script.google.com.');
  process.exit(0);
}

if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(arg)) { console.error('That is not a web app URL. It looks like https://script.google.com/macros/s/..../exec'); process.exit(1); }
const test = await fetch(arg).then(r => r.json()).catch(e => ({ error: String(e) }));
if (test.service !== 'glyphmotion-relay') { console.error('The relay did not answer correctly: ' + JSON.stringify(test) + '\nCheck: Deploy as Web app, Execute as Me, Who has access: Anyone.'); process.exit(1); }
let src = fs.readFileSync(FILE, 'utf8');
src = src.replace(/telegram:\s*\{[^\n]*\},/, `telegram: ${JSON.stringify({ relay: arg })},`);
fs.writeFileSync(FILE, src);
console.log('Relay connected. The bot token is no longer in the website (a private copy is in ~/.glyphmotion/telegram.json).\nNow run: bash deploy.sh');
