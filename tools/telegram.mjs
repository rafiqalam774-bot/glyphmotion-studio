#!/usr/bin/env node
// Connects the "upload payment screenshot" form to YOUR Telegram.
//   1. In Telegram, open @BotFather, send /newbot, pick any name, copy the token it gives you.
//   2. Open your new bot and press Start (or send it "hi").
//   3. node tools/telegram.mjs <token>
// Use a bot made only for this: its token is part of the public website, so someone could
// use it to message you. If that ever happens, send /revoke to @BotFather and run this again.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), 'js', 'config.js');
const token = String(process.argv[2] || '').trim();
if (!/^\d+:[\w-]{30,}$/.test(token)) { console.error('Usage: node tools/telegram.mjs <bot token from @BotFather>'); process.exit(1); }
const api = (m, body) => fetch(`https://api.telegram.org/bot${token}/${m}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}).then(r => r.json());

const me = await api('getMe');
if (!me.ok) { console.error('Telegram did not accept that token: ' + (me.description || 'unknown error')); process.exit(1); }
const up = await api('getUpdates');
const chats = (up.result || []).map(u => (u.message || u.my_chat_member || {}).chat).filter(c => c && c.type === 'private');
if (!chats.length) { console.error(`Open @${me.result.username} in Telegram, press Start, then run this command again.`); process.exit(1); }
const chat = chats[chats.length - 1];

let src = fs.readFileSync(FILE, 'utf8');
const val = `telegram: ${JSON.stringify({ botToken: token, chatId: String(chat.id) })},`;
src = /telegram:\s*\{[^\n]*\},/.test(src) ? src.replace(/telegram:\s*\{[^\n]*\},/, val) : src.replace(/(\n\s*contact:)/, `\n  ${val}$1`);
fs.writeFileSync(FILE, src);
const t = await api('sendMessage', { chat_id: chat.id, text: '✅ GlyphMotion Studio is connected. Payment screenshots from buyers will arrive here.' });
console.log(t.ok ? `Connected to ${chat.first_name || 'you'} via @${me.result.username}. Check Telegram for a test message.` : 'Saved, but the test message failed: ' + t.description);
