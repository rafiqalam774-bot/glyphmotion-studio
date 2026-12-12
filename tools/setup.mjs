#!/usr/bin/env node
// Asks for your prices, payment details and contact, and writes them into js/config.js.
// Press Enter to keep the value shown in [brackets]. Leave a field empty to hide it on the Pro screen.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { stdin as input, stdout as output } from 'node:process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'js', 'config.js');
const mod = await import('file://' + FILE + '?t=' + Date.now());
const C = mod.CONFIG;
const rl = readline.createInterface({ input, output, terminal: !!input.isTTY });
const lines = [], waiting = []; let closed = false;
rl.on('line', l => { const w = waiting.shift(); w ? w(l) : lines.push(l); });
rl.on('close', () => { closed = true; waiting.splice(0).forEach(w => w('')); });
const next = () => lines.length ? Promise.resolve(lines.shift()) : closed ? Promise.resolve('') : new Promise(r => waiting.push(r));
const ask = async (q, cur) => { output.write(`${q}${cur !== undefined && cur !== '' ? ` [${cur}]` : ''}: `); const a = String(await next()).trim(); if (!input.isTTY) output.write('\n'); return a === '' ? cur : (a === '-' ? '' : a); };

console.log('\nGlyphMotion Studio Pro: store setup  (type - to clear a field)\n');
C.price.usd = Number(await ask('Price in USD / USDT', C.price.usd)) || 12;
C.price.pkr = Number(await ask('Price in PKR', C.price.pkr)) || 3300;
console.log('\nBinance');
C.binance.payId = await ask('  Binance Pay ID (numbers)', C.binance.payId);
C.binance.payLink = await ask('  Binance Pay link from your QR (https://app.binance.com/...)', C.binance.payLink);
C.binance.usdtAddress = await ask('  USDT deposit address (optional)', C.binance.usdtAddress);
if (C.binance.usdtAddress) C.binance.network = await ask('  Network for that address (TRC20 / BEP20 / ...)', C.binance.network);
console.log('\nPakistan (local payments)');
C.local.accountName = await ask('  Account title (your name as shown in the app)', C.local.accountName);
C.local.easypaisa = await ask('  Easypaisa number', C.local.easypaisa);
C.local.nayapay = await ask('  NayaPay ID or number', C.local.nayapay);
C.local.sadapay = await ask('  SadaPay number', C.local.sadapay);
console.log('\nWhere buyers send their email + transaction ID');
C.contact.whatsapp = await ask('  WhatsApp number with country code (e.g. 923001234567)', C.contact.whatsapp);
C.contact.instagram = await ask('  Instagram username', C.contact.instagram);
C.contact.email = await ask('  Email', C.contact.email);
rl.close();

const src = fs.readFileSync(FILE, 'utf8');
const head = src.slice(0, src.indexOf('export const CONFIG'));
const body = `export const CONFIG = {
  product: ${JSON.stringify(C.product)},
  price: ${JSON.stringify(C.price)},
  plan: ${JSON.stringify(C.plan || { months: 3 })},
  binance: ${JSON.stringify(C.binance)},
  local: ${JSON.stringify(C.local)},
  telegram: ${JSON.stringify(C.telegram || { botToken: '', chatId: '' })},
  contact: ${JSON.stringify(C.contact)},
  publicKeyJwk: ${JSON.stringify(C.publicKeyJwk)},
};
`;
fs.writeFileSync(FILE, head + body);
console.log('\nSaved to js/config.js');
