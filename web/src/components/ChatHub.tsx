"use client";
/**
 * Talking to XORR's agents through `POST /bot/say`, sending the earlier turns as `history` so a follow-up makes sense.
 *
 * Each reply shows the steps the server took for it, as an agent's tool calls: it read XORR's live market tape, asked
 * the model (named), and matched the markets the reply names against that tape (`mentions`, rendered as quote chips
 * that open the market). When no model is available the server sends no text, and the step says so instead of a reply
 * being invented.
 *
 * `AgentConversation` is the conversation itself, used inline on the Trade with AI pages; `ChatHub` is the drawer
 * around it that every page can open from the status bar.
 */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { describe } from "@/lib/errors";
import { price } from "@/lib/format";
import { marketHref } from "@/lib/markets";
import { usePriceLookup } from "@/lib/useMarkets";
import type { Agent, Mention } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import { Icon } from "./Icon";
import { TokenAvatar, cx } from "./ui";

export type Persona = "momentum-scout" | "earnings-desk" | "yield-keeper" | "drawdown-guard";
export const PERSONAS: Persona[] = ["momentum-scout", "earnings-desk", "yield-keeper", "drawdown-guard"];

type Turn =
  | { role: "user"; text: string; at: number }
  | { role: "agent"; text: string | null; mentions: Mention[]; model?: string; note?: string; at: number; failed?: boolean; ms?: number };

const STORE = "xorr:web:chat";
const SUGGESTIONS = [
  "What is moving on the tape right now?",
  "Which xStock looks strongest today, and why?",
  "Any meme here you would not touch?",
];

function loadTurns(): Record<string, Turn[]> {
  try {
    return JSON.parse(window.sessionStorage.getItem(STORE) ?? "{}") as Record<string, Turn[]>;
  } catch {
    return {};
  }
}

export function AgentFace({ agent, size = 28 }: { agent?: Pick<Agent, "name" | "c1" | "c2">; size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(9, Math.round(size * 0.38)),
        background: agent ? `linear-gradient(135deg, ${agent.c1}, ${agent.c2})` : "#333",
      }}
      aria-hidden
    >
      {agent?.name.split(" ").map((w) => w[0]).join("").slice(0, 2) ?? "AI"}
    </span>
  );
}

/** One step the server took for a reply, drawn as a tool call: a name, its state, and what it returned. */
function Step({ state, name, children, reveal }: { state: "done" | "running" | "failed" | "skipped"; name: string; children?: React.ReactNode; reveal?: number }) {
  return (
    <li className={cx("flex items-start gap-2", reveal != null && "rise-in")} style={reveal != null ? { animationDelay: `${reveal * 180}ms` } : undefined}>
      <span
        className={cx(
          "mt-[3px] flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full",
          state === "done" && "bg-up/15 text-up",
          state === "failed" && "bg-down/15 text-down",
          state === "skipped" && "bg-white/[0.06] text-faint",
          state === "running" && "live-dot bg-white/10 text-ink",
        )}
        aria-hidden
      >
        {state === "done" ? <Icon name="check" size={9} strokeWidth={2.4} /> : state === "failed" ? <Icon name="close" size={8} strokeWidth={2.4} /> : <span className="h-1 w-1 rounded-full bg-current" />}
      </span>
      <span className="min-w-0">
        <code className="text-[11px] font-medium text-ink-2">{name}</code>
        {children ? <span className="text-[11px] text-mute"> {children}</span> : null}
      </span>
    </li>
  );
}

function Steps({ turn, busy, fresh }: { turn?: Extract<Turn, { role: "agent" }>; busy?: boolean; fresh?: boolean }) {
  if (busy)
    return (
      <ul className="space-y-1 rounded-xl border border-line bg-black/30 px-2.5 py-2" aria-label="Agent steps" aria-live="polite">
        <Step state="running" name="read_market_tape">reading XORR&apos;s live tape…</Step>
        <Step state="skipped" name="ask_model" />
        <Step state="skipped" name="match_markets" />
      </ul>
    );
  if (!turn) return null;
  const answered = !!turn.text;
  return (
    <ul className="space-y-1 rounded-xl border border-line bg-black/30 px-2.5 py-2" aria-label="Agent steps">
      <Step state={turn.failed ? "failed" : "done"} name="read_market_tape" reveal={fresh ? 0 : undefined}>
        {turn.failed ? "the request did not reach the agent" : "live xStocks, perps and memes"}
      </Step>
      <Step state={turn.failed ? "skipped" : answered ? "done" : "failed"} name="ask_model" reveal={fresh ? 1 : undefined}>
        {turn.failed ? "" : answered ? `${turn.model ?? "model"}${turn.ms ? ` · ${(turn.ms / 1000).toFixed(1)}s` : ""}` : "no model available"}
      </Step>
      <Step state={answered ? "done" : "skipped"} name="match_markets" reveal={fresh ? 2 : undefined}>
        {answered ? (turn.mentions.length ? `${turn.mentions.length} market${turn.mentions.length === 1 ? "" : "s"} named` : "none named") : ""}
      </Step>
    </ul>
  );
}

/**
 * A reply that has just arrived, revealed a few words at a time after its steps, the way a model streams. The server
 * sends the whole reply at once; this only paces drawing it. Shown whole under reduced motion.
 */
function StreamText({ text, delayMs = 0 }: { text: string; delayMs?: number }) {
  const words = useMemo(() => text.split(/(\s+)/), [text]);
  const [n, setN] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? Number.MAX_SAFE_INTEGER : 0,
  );
  useEffect(() => {
    let tick: ReturnType<typeof setInterval> | undefined;
    const start = setTimeout(() => {
      tick = setInterval(() => setN((k) => (k >= words.length ? k : k + 4)), 30);
    }, delayMs);
    return () => {
      clearTimeout(start);
      if (tick) clearInterval(tick);
    };
  }, [words, delayMs]);
  return (
    <>
      {words.slice(0, n).join("")}
      {n < words.length && <span aria-hidden className="ml-0.5 inline-block h-3 w-1.5 translate-y-0.5 rounded-sm bg-white/70" />}
    </>
  );
}

/**
 * The conversation with one agent: the agent tabs, the turns with their steps, and the composer. The persona can be
 * held by the caller (`persona` + `onPersona`) or kept here.
 */
export function AgentConversation({
  seed,
  agent: initialAgent,
  onNavigate,
  className,
  autoFocus,
}: {
  seed?: string;
  agent?: string;
  /** Called when a market chip is followed, so a drawer can close. */
  onNavigate?: () => void;
  className?: string;
  autoFocus?: boolean;
}) {
  const roster = useApi("agents", xorr.agents);
  const priceOf = usePriceLookup();
  const [persona, setPersona] = useState<Persona>(PERSONAS.includes(initialAgent as Persona) ? (initialAgent as Persona) : "momentum-scout");
  const [all, setAll] = useState<Record<string, Turn[]>>(() => (typeof window === "undefined" ? {} : loadTurns()));
  const [draft, setDraft] = useState(seed ?? "");
  const [busy, setBusy] = useState(false);
  // The reply that arrived during this visit (by its time), which streams in; earlier ones draw whole.
  const [fresh, setFresh] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const turns = all[persona] ?? [];
  const agent = roster.data?.find((a) => (a.personaId ?? a.id) === persona && !a.custom);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(STORE, JSON.stringify(all));
    } catch {
      // Storage blocked: the conversation lasts as long as the page.
    }
    end.current?.scrollIntoView({ block: "nearest" });
  }, [all, busy]);

  async function send(preset?: string) {
    const text = (preset ?? draft).trim();
    if (!text || busy) return;
    if (text.length < 3) return;
    const history = turns
      .filter((t) => t.role === "user" || (t.role === "agent" && t.text))
      .slice(-8)
      .map((t) => ({ role: t.role, text: (t.text ?? "").slice(0, 600) }));
    const mine: Turn = { role: "user", text, at: Date.now() };
    setAll((a) => ({ ...a, [persona]: [...(a[persona] ?? []), mine] }));
    setDraft("");
    setBusy(true);
    const t0 = performance.now();
    try {
      const r = await xorr.botSay({ persona, situation: text.slice(0, 600), history });
      const ms = Math.round(performance.now() - t0);
      const reply: Turn =
        r.source === "model"
          ? { role: "agent", text: r.text, mentions: r.mentions ?? [], model: r.model, at: Date.now(), ms }
          : {
              role: "agent",
              text: null,
              mentions: [],
              note: `No reply: the agent has no model available right now${r.detail ? ` (${r.detail})` : r.reason ? ` (${r.reason})` : ""}.`,
              at: Date.now(),
              ms,
            };
      setFresh(reply.at);
      setAll((a) => ({ ...a, [persona]: [...(a[persona] ?? []), reply] }));
    } catch (e) {
      const f = describe(e);
      setAll((a) => ({
        ...a,
        [persona]: [...(a[persona] ?? []), { role: "agent", text: null, mentions: [], note: `${f.title}: ${f.detail}`, at: Date.now(), failed: true }],
      }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cx("flex min-h-0 flex-col", className)}>
      <div role="tablist" aria-label="Agent" className="grid grid-cols-4 gap-1 border-b border-line px-2 py-2">
        {PERSONAS.map((p) => {
          const a = roster.data?.find((r) => (r.personaId ?? r.id) === p && !r.custom);
          return (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={p === persona}
              title={a?.name ?? p}
              onClick={() => setPersona(p)}
              className={cx(
                "flex min-h-[36px] min-w-0 items-center justify-center gap-1 rounded-lg px-1 py-1 text-[12px] transition-colors",
                p === persona ? "bg-white/[0.08] text-ink" : "text-mute hover:text-ink",
              )}
            >
              <AgentFace agent={a} size={16} />
              <span className="truncate">{(a?.name ?? p).split(/[ -]/)[0]}</span>
            </button>
          );
        })}
      </div>
      <div className="scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3" role="log" aria-live="polite" aria-label={`Conversation with ${agent?.name ?? "the agent"}`}>
        {turns.length === 0 && (
          <div className="rise-in flex flex-col items-center gap-2 py-6 text-center">
            <img src="/art/scenes/agent-thinking.png" alt="" width={96} height={96} className="float pop-in h-[84px] w-[84px] object-contain" />
            <p className="flex items-center gap-1.5 text-[14px] font-semibold">
              <AgentFace agent={agent} size={20} />
              {agent?.name ?? "Agent"}
            </p>
            <p className="max-w-[300px] text-[12px] text-mute">{agent?.role ?? "Loading the roster"}</p>
            <p className="max-w-[300px] text-[11px] text-faint">It reads live prices and shows every step. It spends only within limits you sign.</p>
            <div className="mt-3 flex w-full max-w-[340px] flex-col gap-1.5">
              {SUGGESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={busy}
                  data-q={q}
                  onClick={(e) => void send(e.currentTarget.dataset.q)}
                  className="min-h-[40px] rounded-xl border border-line-strong px-3 py-2 text-left text-[12px] text-ink-2 transition-colors hover:border-white/25 hover:text-ink disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t, i) =>
          t.role === "user" ? (
            <div key={i} className="flex justify-end">
              <p className={cx("max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-select px-3 py-2 text-[13px]", i === turns.length - 1 && "rise-in")}>{t.text}</p>
            </div>
          ) : (
            <div key={i} className="flex gap-2">
              <AgentFace agent={agent} size={26} />
              <div className="min-w-0 max-w-[88%] space-y-1.5">
                <Steps turn={t} fresh={t.at === fresh} />
                {t.text ? (
                  <p className={cx("whitespace-pre-wrap rounded-2xl rounded-tl-md bg-raise px-3 py-2 text-[13px] leading-relaxed", t.at === fresh && "rise-in")} style={t.at === fresh ? { animationDelay: "540ms" } : undefined}>
                    {t.at === fresh ? <StreamText text={t.text} delayMs={600} /> : t.text}
                  </p>
                ) : (
                  <p className={cx("rounded-xl border px-3 py-2 text-[12px]", t.failed ? "border-down/30 text-down" : "border-line-strong text-mute", t.at === fresh && "pop-in")}>{t.note}</p>
                )}
                {t.mentions.length > 0 && (
                  <div className={cx("flex flex-wrap gap-1.5", t.at === fresh && "rise-in")} style={t.at === fresh ? { animationDelay: "900ms" } : undefined}>
                    {t.mentions.map((m) => (
                      <Link
                        key={`${m.kind}:${m.market}`}
                        href={marketHref(m.kind, m.market)}
                        onClick={onNavigate}
                        className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-line-strong bg-panel py-1 pl-1 pr-2.5 text-[11px] transition-colors hover:border-white/25"
                      >
                        <TokenAvatar src={m.image} name={m.symbol} size={20} />
                        <span className="font-semibold">{m.symbol}</span>
                        <span className="num text-ink-2">{price(priceOf(m.kind, m.market))}</span>
                        <span className="text-mute">{m.kind === "stocks" ? "xStock" : m.kind === "perps" ? "Perp" : "Meme"}</span>
                        <Icon name="chevronRight" size={11} className="text-faint" />
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ),
        )}
        {busy && (
          <div className="rise-in flex gap-2">
            <AgentFace agent={agent} size={26} />
            <div className="min-w-0 max-w-[88%] space-y-1.5">
              <Steps busy />
              <span className="dot-typing inline-flex items-center gap-1 rounded-2xl rounded-tl-md bg-raise px-3 py-2.5 text-mute" aria-label={`${agent?.name ?? "The agent"} is writing`}>
                <span />
                <span />
                <span />
              </span>
            </div>
          </div>
        )}
        <div ref={end} />
      </div>
      <form
        className="flex items-end gap-2 border-t border-line p-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <textarea
          value={draft}
          autoFocus={autoFocus}
          aria-label={`Message ${agent?.name ?? "the agent"}`}
          onChange={(e) => setDraft(e.target.value.slice(0, 600))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          rows={2}
          placeholder={`Ask ${agent?.name ?? "the agent"}…`}
          className="scroll min-h-[44px] flex-1 resize-none rounded-xl border border-line-strong bg-bg px-3 py-2 text-[13px] outline-none placeholder:text-faint focus:border-lavender"
        />
        <button
          type="submit"
          disabled={busy || draft.trim().length < 3}
          aria-label="Send"
          className="flex h-[44px] w-[44px] items-center justify-center rounded-full bg-btn text-btn-ink transition-colors hover:bg-btn-hover disabled:opacity-40"
        >
          <Icon name="send" size={16} />
        </button>
      </form>
    </div>
  );
}

export function ChatHub({ onClose, seed, agent }: { onClose: () => void; seed?: string; agent?: string }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  return (
    <aside
      role="dialog"
      aria-label="Chat hub"
      className="sheet-in-right fixed bottom-[34px] right-0 top-0 z-[55] flex w-full max-w-[420px] flex-col border-l border-line-strong bg-[#0d0d0f] shadow-2xl shadow-black/70 sm:top-[52px]"
    >
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-3">
        <Icon name="chat" size={15} className="text-ink" />
        <span className="text-[13px] font-semibold">Chat hub</span>
        <span className="hidden text-[11px] text-mute sm:inline">Ask an agent about the tape</span>
        <Link href="/agents" onClick={onClose} className="ml-auto text-[11px] text-mute hover:text-ink">
          Open full screen
        </Link>
        <button type="button" aria-label="Close chat" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full text-mute hover:bg-white/5 hover:text-ink">
          <Icon name="close" size={16} />
        </button>
      </div>
      <AgentConversation seed={seed} agent={agent} onNavigate={onClose} className="flex-1" autoFocus />
    </aside>
  );
}
