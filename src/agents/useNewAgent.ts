/**
 * Making an agent of your own: the form, the strategies picked for it and `make()`, shared by the phone screen and the
 * desktop page (2026-11-13: lifted out of `app/agent/new.tsx` unchanged).
 *
 * Made on the executor (`POST /agents/custom`), hired as it is made; each picked strategy is created for it, and its page
 * opens. A strategy the executor refuses says why, with the agent already made, and can be tried again without making
 * the agent twice.
 */
import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { system } from '@/data/system';
import { useAsync } from '@/data/useAsync';
import { isSolana } from '@/chain';
import { CHAT_AGENTS, useMadeAgents } from '@/chat/agents';
import { useSignedOut } from '@/auth/useSignedOut';
import { repos } from '@/data';
import { errorText } from '@/data/apiError';
import { usePrices } from '@/data/usePrices';
import {
  PRICED,
  STRATEGY_TEMPLATES,
  solanaTemplates,
  marksOf,
  useAgentStrategies,
  useStrategyReplays,
} from '@/strategies/agentStrategies';
import type { Agent } from '@/data/types';

/** The executor's bounds (`server/src/agents/routes.ts`), so nothing typed here is refused for its length there. */
export const NAME_MIN = 2;
export const NAME_MAX = 24;
export const ROLE_MIN = 3;
export const ROLE_MAX = 80;
/** What each run of a picked strategy spends, until it is changed. */
const DEFAULT_EACH_RUN = '25';

export function useNewAgent() {
  const router = useRouter();
  const signedOut = useSignedOut();
  const addMade = useMadeAgents((s) => s.add);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [style, setStyle] = useState<string>(CHAT_AGENTS[0]!.id);
  const [limit, setLimit] = useState('');
  const [eachRun, setEachRun] = useState(DEFAULT_EACH_RUN);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  /** Set once the agent exists, so trying the strategies again does not make it twice. */
  const [made, setMade] = useState<Agent>();

  const { quotes } = usePrices(PRICED);
  const marks = marksOf(quotes);
  // Solana: recurring buys of what this cluster can settle, read from the executor (`solanaTemplates`).
  const tradable = useAsync(() => (isSolana ? system.tradable() : Promise.resolve(null)), []);
  const templates = isSolana
    ? solanaTemplates((tradable.data ?? []).map((t) => t.symbol).filter((sym) => sym !== 'USDC'))
    : STRATEGY_TEMPLATES;
  // Started here, so the picker opens on replays already on their way.
  // No replays on Solana: the Solana templates have none (no xStock price history to replay).
  useStrategyReplays(marks, !signedOut && !isSolana);
  const chosen = useAgentStrategies((s) => s.chosen);
  const replays = useAgentStrategies((s) => s.replays);
  const toggle = useAgentStrategies((s) => s.toggle);
  const unchoose = useAgentStrategies((s) => s.unchoose);
  const clear = useAgentStrategies((s) => s.clear);
  const forgetFailures = useAgentStrategies((s) => s.forgetFailures);
  // A fresh pick for each agent: what was picked for the last one is not carried into the next.
  useEffect(() => {
    forgetFailures();
    return clear;
  }, [forgetFailures, clear]);

  const picked = templates.filter((t) => chosen.has(t.key));
  const shownName = name.trim();
  const limitUsd = limit.trim() === '' ? undefined : Number(limit);
  const limitOk = limitUsd === undefined || (Number.isFinite(limitUsd) && limitUsd > 0);
  const eachRunUsd = Number(eachRun);
  const eachRunOk = picked.length === 0 || (Number.isFinite(eachRunUsd) && eachRunUsd > 0);
  const ready = shownName.length >= NAME_MIN && role.trim().length >= ROLE_MIN && limitOk && eachRunOk && !busy;

  const openAgent = (agent: Agent) => router.replace({ pathname: '/agent/[id]', params: { id: agent.id } });

  async function make() {
    if (!ready) return;
    setBusy(true);
    setError(undefined);
    try {
      let agent = made;
      if (!agent) {
        agent = await repos.bot.createAgent({
          name: shownName,
          role: role.trim(),
          style,
          ...(limitUsd !== undefined ? { riskLimits: { maxUsdPerDay: limitUsd } } : {}),
        });
        addMade(agent);
        setMade(agent);
      }
      // Never more a run than the agent may spend in a day.
      const usd = limitUsd !== undefined ? Math.min(eachRunUsd, limitUsd) : eachRunUsd;
      const refused: string[] = [];
      const added: string[] = [];
      for (const t of picked) {
        if (t.needs && !marks[t.needs]) {
          refused.push(`${t.title}: today’s price is not in yet, so its levels cannot be drawn.`);
          continue;
        }
        try {
          await repos.strategies.create({ ...t.build(usd, marks), agentId: agent.id });
          added.push(t.key);
        } catch (e) {
          refused.push(`${t.title}: ${errorText(e)}`);
        }
      }
      if (refused.length === 0) {
        openAgent(agent);
        return;
      }
      // What went through is not asked for twice.
      unchoose(added);
      setError(`${agent.name} is made. ${refused.join(' ')}`);
    } catch (e) {
      // The executor's sentence: a name already taken says so, and says what to do.
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return {
    signedOut,
    name,
    setName,
    role,
    setRole,
    style,
    setStyle,
    limit,
    setLimit,
    eachRun,
    setEachRun,
    busy,
    error,
    made,
    marks,
    tradable,
    templates,
    replays,
    chosen,
    toggle,
    picked,
    shownName,
    ready,
    openAgent,
    make,
  };
}
