/**
 * Agents in clubs (2026-11-21): a club's agent posts its own trades as calls.
 *
 * An owner or caller adds one of their hired agents to a club (`club_agents`, `routes/clubs.ts`). Every trade that agent
 * opens or closes after that is already a row in the audit trail — the autonomous agent's entries, the strategies it
 * owns, and the exits it armed — so this sweep reads the trail rather than asking every trading path to remember the
 * clubs. Each new trade becomes one call message in each club the agent is in, posted under its owner's membership with
 * `crew_messages.agent_id` set, so members see whose call it is and copy it in one tap from the room.
 *
 * Only trades after the agent joined the club are posted: an agent added today does not replay last week as new calls.
 * Only markets a member can copy from a call are posted (xStocks, the market every agent trades on Solana); anything
 * else is recorded as seen with no message, so it is never retried. `club_agent_calls` keys one audit row to one club,
 * which is what makes the sweep safe to run on every scheduler tick and on more than one process.
 */
import type pg from 'pg';
import { query, tx } from '../db/index.js';
import { log } from '../http/request-id.js';
import { PERSONAS, type PersonaId } from '../bot/personas.js';
import { isXStock, xStockKey } from '../venues/xstocks.js';
import { CallInput } from '../routes/crews.js';
import { announce } from './live.js';

/** The trail's names for the system acting as itself. They never identify an agent, whatever an agent is called. */
const NOT_AN_AGENT = new Set(['xorr', 'Basket']);

/** How many trail rows one sweep reads. A busy minute waits for the next tick rather than holding the scheduler. */
const BATCH = 200;

export type ClubAgent = {
  crew_id: string;
  agent_id: string;
  added_at: Date;
  name: string;
  persona_id: string;
  wallet_id: string;
  owner_user: string;
  owner_wallet: string;
};

export type TradeRow = {
  seq: string;
  wallet_id: string;
  at: Date;
  agent: string;
  action: string;
  detail: string;
  amount: string;
  signature: string | null;
  payload: Record<string, unknown>;
  /** The strategy the row names in its payload: who owns it, and which agent's entry it guards. */
  strategy_agent: string | null;
  armed_by: string | null;
};

export type AgentCall = {
  call: {
    kind: 'stocks';
    market: string;
    venue: string;
    side: 'buy' | 'sell';
    sizeUsd?: number;
    entryPrice: number | null;
    tp?: number;
    sl?: number;
    note?: string;
  };
  opens: boolean;
};

/** The persona's display name, which the trail records for the four agents (`agents/attribution.ts`). */
function personaName(personaId: string): string | undefined {
  return PERSONAS[personaId as PersonaId]?.name;
}

/** Whether a trail row is this agent's trade: its own entry, a strategy it owns, or an exit it armed. */
export function belongsTo(row: TradeRow, agent: Pick<ClubAgent, 'agent_id' | 'name' | 'persona_id' | 'wallet_id'>): boolean {
  if (row.wallet_id !== agent.wallet_id) return false;
  const names = new Set([agent.name, personaName(agent.persona_id)].filter((n): n is string => !!n));
  if (row.payload?.persona === agent.persona_id) return true;
  if (row.strategy_agent && row.strategy_agent === agent.agent_id) return true;
  if (row.armed_by && names.has(row.armed_by)) return true;
  return !NOT_AN_AGENT.has(row.agent) && names.has(row.agent);
}

const positive = (v: unknown): number | undefined => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : undefined;
};

/**
 * The call a trade reads as, or null when it is not one a member can copy.
 *
 * Everything comes from the row itself: the symbol and side the trail recorded, the fill price from its receipt (or the
 * "at $123.45" its sentence states), its dollar amount, and the stop and target the agent set on an entry. A field the
 * row does not carry is left out rather than estimated.
 */
export function callFromTrade(row: Pick<TradeRow, 'action' | 'detail' | 'amount' | 'payload'>): AgentCall | null {
  const p = row.payload ?? {};
  const verb = /^(bought|sold|buy|sell)\s+(\S+)/i.exec(row.action.trim());
  const symbol = typeof p.symbol === 'string' ? p.symbol : verb?.[2];
  if (!symbol || !isXStock(symbol)) return null;
  const sells = p.side === 'sell' || /^(sold|sell)\b/i.test(row.action.trim());
  const receipt = (p.receipt ?? {}) as Record<string, unknown>;
  const stated = /\bat \$([0-9][0-9,]*(?:\.[0-9]+)?)/.exec(row.detail ?? '')?.[1]?.replace(/,/g, '');
  const entryPrice = positive(p.price) ?? positive(receipt.fillPrice) ?? positive(receipt.price) ?? positive(stated) ?? null;
  const sizeUsd = positive(p.usd) ?? positive(/^\$([0-9][0-9,]*(?:\.[0-9]+)?)$/.exec(row.amount ?? '')?.[1]?.replace(/,/g, ''));
  const note = (typeof p.opening === 'string' && p.opening) || row.detail || '';
  const call: AgentCall['call'] = {
    kind: 'stocks',
    market: xStockKey(symbol)!,
    venue: 'jupiter',
    side: sells ? 'sell' : 'buy',
    entryPrice,
    ...(sizeUsd ? { sizeUsd: Math.round(sizeUsd * 100) / 100 } : {}),
    ...(!sells && positive(p.targetPrice) ? { tp: positive(p.targetPrice) } : {}),
    ...(!sells && positive(p.stopPrice) ? { sl: positive(p.stopPrice) } : {}),
    ...(note ? { note: note.slice(0, 200) } : {}),
  };
  // The same rules a person's call passes; a row that cannot pass them is not posted.
  const checked = CallInput.safeParse(call);
  return checked.success ? { call, opens: !sells } : null;
}

/**
 * The club agents that post: hired, and whose owner may still post calls in that club (owner or caller). One join, used
 * by both reads below, so the trail rows the sweep fetches are exactly the ones it will then claim.
 */
const LIVE_CLUB_AGENTS = `
       FROM club_agents ca
       JOIN agents ag ON ag.id = ca.agent_id AND ag.hired
       JOIN wallets w ON w.id = ag.wallet_id
       JOIN crew_members cm ON cm.crew_id = ca.crew_id AND cm.user_id = w.user_id AND cm.role IN ('owner', 'caller')`;

async function clubAgents(): Promise<ClubAgent[]> {
  return query<ClubAgent>(
    `SELECT ca.crew_id, ca.agent_id, ca.added_at, ag.name, ag.persona_id, ag.wallet_id,
            w.user_id AS owner_user, w.address AS owner_wallet ${LIVE_CLUB_AGENTS}`,
  );
}

/**
 * Claim one trail row for one club and, when it is the trade of an agent in that club and reads as a call, post it.
 * The claim and the message are one transaction: a row is either posted once or not claimed at all.
 */
async function post(
  client: pg.PoolClient,
  crewId: string,
  row: TradeRow,
  agent: ClubAgent | undefined,
  made: AgentCall | null,
): Promise<boolean> {
  const claimed = await client.query(
    `INSERT INTO club_agent_calls (crew_id, audit_seq, agent_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [crewId, row.seq, agent?.agent_id ?? null],
  );
  if (!claimed.rowCount || !agent || !made) return false;
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO crew_messages (crew_id, author_user_id, author_wallet, kind, text, call, agent_id, created_at)
     VALUES ($1, $2, $3, 'call', '', $4, $5, $6) RETURNING id`,
    [agent.crew_id, agent.owner_user, agent.owner_wallet, JSON.stringify(made.call), agent.agent_id, row.at],
  );
  await client.query(`UPDATE club_agent_calls SET message_id = $3 WHERE crew_id = $1 AND audit_seq = $2`, [
    agent.crew_id,
    row.seq,
    rows[0]!.id,
  ]);
  return true;
}

/**
 * One pass: every club agent's trades since it joined that have no call yet. Returns how many calls it posted.
 *
 * The call keeps the trade's own time, so a call posted a tick after the fill still reads as made when the agent made it.
 */
export async function agentCallSweep(): Promise<number> {
  const agents = await clubAgents();
  if (!agents.length) return 0;
  const wallets = [...new Set(agents.map((a) => a.wallet_id))];
  const since = new Date(Math.min(...agents.map((a) => a.added_at.getTime())));
  const rows = await query<TradeRow>(
    `SELECT l.seq, l.wallet_id, l.at, l.agent, l.action, l.detail, l.amount, l.signature, l.payload,
            s.agent_id AS strategy_agent, s.params->>'armedBy' AS armed_by
       FROM audit_log l
       LEFT JOIN strategies s ON s.id = l.payload->>'strategyId' AND s.wallet_id = l.wallet_id
      WHERE l.wallet_id = ANY($1) AND l.kind = 'trade' AND l.at >= $2
        AND EXISTS (SELECT 1 ${LIVE_CLUB_AGENTS}
                     WHERE ag.wallet_id = l.wallet_id AND l.at >= ca.added_at
                       AND NOT EXISTS (SELECT 1 FROM club_agent_calls p WHERE p.crew_id = ca.crew_id AND p.audit_seq = l.seq))
      ORDER BY l.seq
      LIMIT ${BATCH}`,
    [wallets, since],
  );
  let posted = 0;
  const woke = new Set<string>();
  for (const row of rows) {
    const made = callFromTrade(row);
    // Each club with an agent of this wallet that was already in the club when the trade happened.
    const clubs = new Map<string, ClubAgent[]>();
    for (const a of agents) {
      if (a.wallet_id !== row.wallet_id || row.at < a.added_at) continue;
      clubs.set(a.crew_id, [...(clubs.get(a.crew_id) ?? []), a]);
    }
    for (const [crewId, inClub] of clubs) {
      const owner = inClub.find((a) => belongsTo(row, a));
      try {
        if (await tx((client) => post(client, crewId, row, owner, made))) {
          posted += 1;
          woke.add(crewId);
        }
      } catch (e) {
        log.error(`[agent-calls] could not post trade ${row.seq} to club ${crewId}:`, e instanceof Error ? e.message : e);
      }
    }
  }
  // Wake every room held open on a club that just got a call, on this copy of the server and the others.
  for (const crew of woke) await announce(crew, query);
  return posted;
}
