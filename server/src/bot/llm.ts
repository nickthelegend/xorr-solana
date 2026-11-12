/**
 * The bot runtime — PLAN.md 12.18 / 11.7.
 *
 * Calls a real model through OpenRouter. Everything it returns is treated as UNTRUSTED PROSE:
 * the output is validated against the voice contract before it can reach a screen, and any number
 * it invents is rejected rather than rendered.
 */
import 'dotenv/config';
import { PERSONAS, systemPrompt, type PersonaId, type Venue } from './personas.js';
import { CHAIN_KEY } from '../evm/chains.js';
import { TOKENS } from '../venues/oneinch.js';
import { ON_SOLANA } from '../solana/clusters.js';
import { tradableSymbols } from '../venues/tradable-token.js';

const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

/**
 * Overridable, because free-tier model availability moves around.
 *
 * MEASURED, not assumed (src/bot/bench.ts, 2026-09-05): across the five free models reachable on
 * this account, contract compliance ranged from 0/4 to 2/4. `liquid/lfm-2.5-2.6b:free` was the
 * best and is the default so the app works without a paid credential — but a production
 * deployment should set XORR_MODEL to a frontier model, where the constraint is easy. This is a
 * MODEL-QUALITY limitation, not an architectural one: every non-compliant output is rejected at
 * the gate, so a weak model makes the bot terser, never wrong.
 */
export const MODEL = process.env.XORR_MODEL ?? 'liquid/lfm-2.5-2.6b:free';

/**
 * Whether anything can write a line at all.
 *
 * Without a key every `speak` answers `no_key`, so an app offering questions to its agents offers a dead end. `/health`
 * publishes this, and the conversation offers the agent's own screens instead.
 */
export function voiceConfigured(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY || process.env.ANTHROPIC_API_KEY);
}

/** Anthropic directly, when there is no OpenRouter key (2026-11-12). Haiku: fast and cheap for one short line. */
const ANTHROPIC_MODEL = process.env.XORR_ANTHROPIC_MODEL ?? 'claude-haiku-5-5';
const ANTHROPIC_ENDPOINT = 'https://api.anthropic.com/v1/messages';

export type LlmResult =
  | { ok: true; text: string; model: string }
  | { ok: false; reason: 'no_key' | 'rejected' | 'error'; detail: string };

const DIGIT = /\d/;
const NUMBER_WORDS =
  /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|half|halves|quarter|quarters|third|thirds|double|doubled|doubles|doubling|triple|tripled|triples|tripling)\b/i;
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;

export type VoiceViolation = 'number' | 'number_word' | 'emoji' | 'exclamation' | 'empty' | 'too_long';

/**
 * The gate. PLAN.md §3.2: enforced structurally, not by prompting — a model that ignores the
 * system prompt does not get its prose on screen.
 */
export function validateVoice(text: string): { ok: true } | { ok: false; violations: VoiceViolation[] } {
  const violations: VoiceViolation[] = [];
  const t = text.trim();
  if (!t) violations.push('empty');
  if (DIGIT.test(t)) violations.push('number');
  if (NUMBER_WORDS.test(t)) violations.push('number_word');
  if (EMOJI.test(t)) violations.push('emoji');
  if (t.includes('!')) violations.push('exclamation');
  if (t.length > 400) violations.push('too_long');
  return violations.length === 0 ? { ok: true } : { ok: false, violations };
}

/**
 * The sentences of a rejected reply that pass the gate on their own, when at least one does (2026-11-13).
 *
 * A model asked "what would you buy today" wrote two good sentences and a third with "the one to watch", and the whole
 * answer was thrown away after three tries. Keeping only the sentences that pass loses the offending one and keeps
 * the answer. The gate does not loosen: what comes back passes `validateVoice` whole, or nothing comes back.
 */
export function salvage(text: string): string | null {
  const sentences = text.match(/[^.?]+[.?]+|[^.?]+$/g) ?? [];
  const kept = sentences.map((x) => x.trim()).filter((x) => x && validateVoice(x).ok);
  if (kept.length === 0) return null;
  const joined = kept.join(' ');
  // A lone fragment is not an answer: keep it only when it reads as a sentence of some length.
  if (joined.split(/\s+/).length < 4) return null;
  return validateVoice(joined).ok ? joined : null;
}

/** One earlier turn of the conversation: what the person asked, or what this agent answered. */
export type Turn = { role: 'user' | 'agent'; text: string };

/**
 * The conversation as alternating turns that start and end with the person, which both APIs require.
 *
 * Consecutive turns by the same side are joined, and anything before the person's first question is dropped.
 */
export function conversation(history: readonly Turn[], latest: string): { role: 'user' | 'assistant'; content: string }[] {
  const out: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const t of [...history, { role: 'user' as const, text: latest }]) {
    const role = t.role === 'user' ? 'user' : 'assistant';
    const text = t.text.trim();
    if (!text) continue;
    if (out.length === 0 && role !== 'user') continue;
    const last = out[out.length - 1];
    if (last && last.role === role) last.content = `${last.content}\n\n${text}`;
    else out.push({ role, content: text });
  }
  return out;
}

/** Strip the things a model adds by reflex, before validating. */
function tidy(text: string): string {
  return text
    .replace(/^["'\s]+|["'\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * One repair attempt before giving up.
 *
 * The free-tier models available here follow the "never write a number" rule only about a fifth
 * of the time — measured, not assumed (see llm.live.test.ts). Rejecting outright would make the
 * bot mute. Rejecting and then telling the model exactly which rule it broke recovers most of it,
 * and anything that fails twice falls back to the persona's own written line.
 *
 * The gate never loosens: a repaired message still has to pass validateVoice.
 */
const REPAIR_HINT: Record<VoiceViolation, string> = {
  number: 'You wrote a figure. Remove every digit; the app renders numbers itself.',
  number_word: 'You wrote a number in words. Remove it; the app renders numbers itself.',
  emoji: 'You used an emoji. Remove it.',
  exclamation: 'You used an exclamation mark. Remove it.',
  empty: 'You wrote nothing. Write one short sentence.',
  too_long: 'Too long. Two sentences at most.',
};

/**
 * The venue every persona is told about.
 *
 * `TOKENS` is the registry the executor actually routes against, so this cannot drift from what a
 * fill can touch — which is the whole point. It is deliberately NOT `/market/tradable`: that route
 * probes the chain to see whether the equities function on a fork, and a system prompt must not
 * cost an RPC round trip on every message. Naming a token the fork cannot settle is a much smaller
 * error than describing a market that does not exist here at all.
 */
const VENUE: Venue = ON_SOLANA
  ? {
      // On Solana the executor fills xStocks and Tessera's pre-IPO tokens through Jupiter, and nothing else (2026-09-25).
      chain: 'Solana',
      router: 'Jupiter',
      instruments: "tokenized US stocks (Backed's xStocks) and pre-IPO company tokens (Tessera)",
      alsoInApp: 'perpetual futures on the majors such as SOL, BTC and ETH, Solana memecoins and prediction markets',
      tradable: tradableSymbols(),
    }
  : {
      chain: CHAIN_KEY === 'base-sepolia' ? 'Base Sepolia' : 'Base',
      tradable: Object.keys(TOKENS),
    };

export async function speak(params: {
  persona: PersonaId;
  toneInstruction: string;
  /** What actually happened, in words with no figures — the model narrates, it does not compute. */
  situation: string;
  /** Earlier turns of this conversation, oldest first, so a follow-up question means something. */
  history?: readonly Turn[];
  timeoutMs?: number;
  /** Internal: the repair pass sets this false so a failure cannot recurse. */
  allowRepair?: boolean;
  /** Internal: repairs still allowed. Two, because a capable model fixes one rule and trips another about a third of the time. */
  repairsLeft?: number;
}): Promise<LlmResult> {
  const key = process.env.OPENROUTER_API_KEY;
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!key && !anthropicKey) {
    return { ok: false, reason: 'no_key', detail: 'Setup required: OPENROUTER_API_KEY or ANTHROPIC_API_KEY.' };
  }

  const persona = PERSONAS[params.persona];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), params.timeoutMs ?? 30_000);

  try {
    const res = !key
      ? await fetch(ANTHROPIC_ENDPOINT, {
          method: 'POST',
          signal: ctrl.signal,
          headers: {
            'x-api-key': anthropicKey!,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model: ANTHROPIC_MODEL,
            // One short line. Thinking off: with a long system prompt the model otherwise spends the budget thinking.
            max_tokens: 400,
            thinking: { type: 'disabled' },
            system: systemPrompt(persona, params.toneInstruction, VENUE),
            messages: conversation(params.history ?? [], params.situation),
          }),
        })
      : await fetch(ENDPOINT, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
        'x-title': 'xorr',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 160,
        temperature: 0.7,
        messages: [
          { role: 'system', content: systemPrompt(persona, params.toneInstruction, VENUE) },
          ...conversation(params.history ?? [], params.situation),
        ],
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { ok: false, reason: 'error', detail: `${res.status} ${body.slice(0, 200)}` };
    }

    const json = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
      content?: { type: string; text?: string }[];
    };
    const raw = key
      ? (json.choices?.[0]?.message?.content ?? '')
      : (json.content?.find((b) => b.type === 'text')?.text ?? '');
    const text = tidy(raw);
    const check = validateVoice(text);
    if (check.ok) return { ok: true, text, model: key ? MODEL : ANTHROPIC_MODEL };

    const left = params.repairsLeft ?? 2;
    const model = key ? MODEL : ANTHROPIC_MODEL;
    const kept = salvage(text);
    if (params.allowRepair === false || left <= 0) {
      return kept
        ? { ok: true, text: kept, model }
        : { ok: false, reason: 'rejected', detail: check.violations.join(',') };
    }

    // Shown its own answer, so it can fix the one word rather than write a new reply that trips another rule.
    const hints = check.violations.map((v) => REPAIR_HINT[v]).join(' ');
    const repaired = await speak({
      ...params,
      repairsLeft: left - 1,
      situation: `${params.situation}\n\nYour previous answer was: "${text.slice(0, 400)}". It broke the rules and was discarded. ${hints} Rewrite it with the same meaning.`,
    });
    if (repaired.ok) return repaired;
    if (kept) return { ok: true, text: kept, model };
    return { ok: false, reason: 'rejected', detail: check.violations.join(',') };
  } catch (e) {
    return { ok: false, reason: 'error', detail: e instanceof Error ? e.message : String(e) };
  } finally {
    clearTimeout(timer);
  }
}

