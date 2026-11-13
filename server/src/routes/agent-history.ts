/**
 * Agent history routes (2026-11-14), from the records `agents/history.ts` keeps:
 *
 *   GET /agents/history/:agent?range=1D|1W|1M|ALL  one agent's recorded P&L, trades, win rate and wallet USDC
 *   GET /agents/sparklines                         every agent's P&L over the last week, for the leaderboard
 *
 * Both are the signed-in wallet's own agents; a session with no wallet gets an empty answer, as the leaderboard does.
 */
import { Hono } from 'hono';
import { agentHistory, agentSparklines, isAgentRange, AGENT_SNAPSHOT_EVERY_MS } from '../agents/history.js';
import { currentWallet } from './wallet-context.js';

export const agentHistoryRoutes = new Hono();

const AGENT_ID = /^(momentum-scout|earnings-desk|yield-keeper|drawdown-guard|custom:[A-Za-z0-9-]{1,64})$/;

agentHistoryRoutes.get('/agents/sparklines', async (c) => {
  const wallet = await currentWallet(c);
  if (!wallet) return c.json({ agents: {}, everyMs: AGENT_SNAPSHOT_EVERY_MS });
  return c.json({ agents: await agentSparklines(wallet.id), everyMs: AGENT_SNAPSHOT_EVERY_MS });
});

agentHistoryRoutes.get('/agents/history/:agent', async (c) => {
  const agent = c.req.param('agent');
  if (!AGENT_ID.test(agent)) return c.json({ error: 'unknown_agent', detail: `No agent "${agent.slice(0, 80)}".` }, 404);
  const range = c.req.query('range') ?? '1W';
  if (!isAgentRange(range)) return c.json({ error: 'invalid_range', detail: 'range is 1D, 1W, 1M or ALL.' }, 400);
  const wallet = await currentWallet(c);
  if (!wallet) return c.json({ agent, range, points: [], everyMs: AGENT_SNAPSHOT_EVERY_MS });
  return c.json({ agent, range, points: await agentHistory(wallet.id, agent, range), everyMs: AGENT_SNAPSHOT_EVERY_MS });
});
