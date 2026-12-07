// MIT · Copyright (c) 2026 Nivesh Gajengi
/**
 * Radar alerts on Telegram (2026-12-07), when the server has a bot of its own (`TELEGRAM_BOT_TOKEN`). Without one, every
 * Telegram route answers "Setup required" and nothing pretends to send.
 *
 * Linking: the browser posts its watchlist with a random code; the person opens t.me/<bot>?start=<code> and presses
 * Start; the server's getUpdates loop sees "/start <code>", binds that chat, and confirms in the chat. Every 10 minutes
 * the server runs the same check as the browser (alerts.ts) for each linked chat and sends what fired, each rule at most
 * once per token per 6 hours. Links live in RADAR_TELEGRAM_FILE (default data/radar-telegram.json).
 *
 * The bot must be Radar's own: Telegram lets one process long-poll a bot at a time.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { checkWatchlist, type WatchItem } from './alerts.js';

const token = () => process.env.TELEGRAM_BOT_TOKEN?.trim() || null;
const file = () => resolve(process.env.RADAR_TELEGRAM_FILE ?? 'data/radar-telegram.json');
const api = (method: string) => `https://api.telegram.org/bot${token()}/${method}`;

export class TelegramSetupRequired extends Error {
  constructor() {
    super('Setup required: TELEGRAM_BOT_TOKEN (a bot of its own for Radar) is not set on this server');
    this.name = 'TelegramSetupRequired';
  }
}

type Link = { code: string; chatId: number | null; items: WatchItem[]; createdAt: string; sent: Record<string, number> };
let links: Link[] | null = null;
let bot: { username: string } | null = null;

async function load(): Promise<Link[]> {
  if (links) return links;
  try {
    links = JSON.parse(await readFile(file(), 'utf8')) as Link[];
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    links = [];
  }
  return links;
}

async function save(): Promise<void> {
  await mkdir(dirname(file()), { recursive: true });
  await writeFile(file(), JSON.stringify(links ?? [], null, 1));
}

async function call<T>(method: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(api(method), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(40_000) });
  const j = (await res.json()) as { ok: boolean; result?: T; description?: string };
  if (!j.ok) throw new Error(`Telegram ${method} failed: ${j.description ?? res.status}`);
  return j.result as T;
}

/** Whether Telegram alerts can work here, and the bot to open. */
export async function telegramStatus(): Promise<{ ready: boolean; bot: string | null; setup: string | null }> {
  if (!token()) return { ready: false, bot: null, setup: new TelegramSetupRequired().message };
  bot ??= await call<{ username: string }>('getMe', {});
  return { ready: true, bot: bot.username, setup: null };
}

/** Start (or update) a link for a watchlist; returns the t.me link that binds it. */
export async function linkWatchlist(code: string, items: WatchItem[]): Promise<{ url: string; linked: boolean }> {
  const status = await telegramStatus();
  if (!status.ready) throw new TelegramSetupRequired();
  const all = await load();
  const found = all.find((l) => l.code === code);
  if (found) found.items = items.slice(0, 20);
  else all.push({ code, chatId: null, items: items.slice(0, 20), createdAt: new Date().toISOString(), sent: {} });
  if (all.length > 2_000) all.splice(0, all.length - 2_000);
  await save();
  return { url: `https://t.me/${status.bot}?start=${code}`, linked: Boolean(found?.chatId) };
}

/** The getUpdates loop and the 10-minute alert check. Does nothing without a token. */
export function startTelegram(): void {
  if (!token()) return;
  let offset = 0;
  const poll = async (): Promise<void> => {
    try {
      const updates = await call<{ update_id: number; message?: { chat: { id: number }; text?: string } }[]>('getUpdates', { offset, timeout: 30, allowed_updates: ['message'] });
      for (const u of updates) {
        offset = u.update_id + 1;
        const m = /^\/start\s+([A-Za-z0-9_-]{8,64})$/.exec(u.message?.text?.trim() ?? '');
        if (!m || !u.message) continue;
        const link = (await load()).find((l) => l.code === m[1]);
        if (!link) {
          await call('sendMessage', { chat_id: u.message.chat.id, text: 'That Radar link has expired. Open Radar and press Telegram again.' });
          continue;
        }
        link.chatId = u.message.chat.id;
        await save();
        await call('sendMessage', { chat_id: link.chatId, text: `Radar alerts on: ${link.items.length} token(s). Data provided by CoinGecko.` });
      }
    } catch (e) {
      console.warn(`Radar Telegram: ${e instanceof Error ? e.message : e}`);
      await new Promise((r) => setTimeout(r, 15_000));
    }
    setTimeout(() => void poll(), 500).unref();
  };
  void poll();
  const check = async () => {
    for (const link of (await load()).filter((l) => l.chatId && l.items.length)) {
      try {
        const res = await checkWatchlist(link.items);
        const now = Date.now();
        const fresh = res.items.flatMap((s) => s.alerts.map((a) => ({ key: `${s.mint}:${a.rule}`, text: a.text }))).filter((a) => now - (link.sent[a.key] ?? 0) > 6 * 3_600_000);
        if (!fresh.length) continue;
        await call('sendMessage', { chat_id: link.chatId, text: `${fresh.map((a) => `• ${a.text}`).join('\n')}\n\nData provided by CoinGecko` });
        for (const a of fresh) link.sent[a.key] = now;
        await save();
      } catch (e) {
        console.warn(`Radar Telegram check: ${e instanceof Error ? e.message : e}`);
      }
    }
  };
  setInterval(() => void check(), 10 * 60_000).unref();
}
