"use client";
/**
 * The Chat hub: a conversation with one of XORR's four agents through `POST /bot/say`, sending the earlier turns as
 * `history` so a follow-up makes sense. Markets the reply names come back as `mentions` and render as quote chips that
 * open the market. When no model is available the server sends no text, and the hub says that instead of inventing one.
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { describe } from "@/lib/errors";
import { price } from "@/lib/format";
import { marketHref } from "@/lib/markets";
import { usePriceLookup } from "@/lib/useMarkets";
import type { Agent, Mention } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import { Icon } from "./Icon";
import { TokenAvatar, cx } from "./ui";

type Persona = "momentum-scout" | "earnings-desk" | "yield-keeper" | "drawdown-guard";
const PERSONAS: Persona[] = ["momentum-scout", "earnings-desk", "yield-keeper", "drawdown-guard"];

type Turn =
  | { role: "user"; text: string; at: number }
  | { role: "agent"; text: string | null; mentions: Mention[]; model?: string; note?: string; at: number; failed?: boolean };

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

function AgentFace({ agent, size = 28 }: { agent?: Pick<Agent, "name" | "c1" | "c2">; size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white"
      style={{
        width: size,
        height: size,
        background: agent ? `linear-gradient(135deg, ${agent.c1}, ${agent.c2})` : "#333",
      }}
      aria-hidden
    >
      {agent?.name.split(" ").map((w) => w[0]).join("").slice(0, 2) ?? "AI"}
    </span>
  );
}

export function ChatHub({ onClose, seed, agent: initialAgent }: { onClose: () => void; seed?: string; agent?: string }) {
  const roster = useApi("agents", xorr.agents);
  const priceOf = usePriceLookup();
  const [persona, setPersona] = useState<Persona>(PERSONAS.includes(initialAgent as Persona) ? (initialAgent as Persona) : "momentum-scout");
  const [all, setAll] = useState<Record<string, Turn[]>>(() => (typeof window === "undefined" ? {} : loadTurns()));
  const [draft, setDraft] = useState(seed ?? "");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const turns = all[persona] ?? [];
  const agent = roster.data?.find((a) => (a.personaId ?? a.id) === persona && !a.custom);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(STORE, JSON.stringify(all));
    } catch {
      // Storage blocked: the conversation lasts as long as the drawer.
    }
    end.current?.scrollIntoView({ block: "end" });
  }, [all]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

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
    try {
      const r = await xorr.botSay({ persona, situation: text.slice(0, 600), history });
      const reply: Turn =
        r.source === "model"
          ? { role: "agent", text: r.text, mentions: r.mentions ?? [], model: r.model, at: Date.now() }
          : {
              role: "agent",
              text: null,
              mentions: [],
              note: `No reply: the agent has no model available right now${r.detail ? ` (${r.detail})` : r.reason ? ` (${r.reason})` : ""}.`,
              at: Date.now(),
            };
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
    <aside
      role="dialog"
      aria-label="Chat hub"
      className="fixed bottom-[34px] right-0 top-0 z-[55] flex w-full max-w-[420px] flex-col border-l border-line-strong bg-[#0d0d0d] shadow-2xl shadow-black/70 sm:top-[52px]"
    >
      <div className="flex h-11 items-center gap-2 border-b border-line px-3">
        <Icon name="chat" size={15} className="text-peri" />
        <span className="text-[13px] font-semibold">Chat hub</span>
        <span className="text-[11px] text-mute">Ask an agent about the tape</span>
        <button type="button" aria-label="Close chat" onClick={onClose} className="ml-auto text-mute hover:text-ink">
          <Icon name="close" size={16} />
        </button>
      </div>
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
                "flex min-w-0 items-center justify-center gap-1.5 rounded-md px-1.5 py-1 text-[12px]",
                p === persona ? "bg-white/[0.08] text-ink" : "text-mute hover:text-ink",
              )}
            >
              <AgentFace agent={a} size={18} />
              <span className="truncate">{(a?.name ?? p).split(/[ -]/)[0]}</span>
            </button>
          );
        })}
      </div>
      <div className="scroll flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {turns.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-10 text-center">
            <AgentFace agent={agent} size={44} />
            <p className="text-[13px] font-medium">{agent?.name ?? "Agent"}</p>
            <p className="max-w-[280px] text-[12px] text-mute">{agent?.role ?? "Loading the roster"}</p>
            <p className="max-w-[280px] text-[11px] text-faint">Replies come from a language model reading XORR&apos;s live market tape.</p>
            <div className="mt-3 flex w-full max-w-[320px] flex-col gap-1.5">
              {SUGGESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={busy}
                  onClick={(e) => void send(e.currentTarget.dataset.q)}
                  data-q={q}
                  className="rounded-md border border-line-strong px-3 py-2 text-left text-[12px] text-ink-2 transition-colors hover:border-peri/50 hover:text-ink disabled:opacity-50"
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
              <p className="max-w-[85%] whitespace-pre-wrap rounded-lg rounded-br-sm bg-blue/20 px-3 py-2 text-[13px]">{t.text}</p>
            </div>
          ) : (
            <div key={i} className="flex gap-2">
              <AgentFace agent={agent} size={24} />
              <div className="min-w-0 max-w-[85%]">
                {t.text ? (
                  <p className="whitespace-pre-wrap rounded-lg rounded-tl-sm bg-white/[0.06] px-3 py-2 text-[13px] leading-relaxed">{t.text}</p>
                ) : (
                  <p className={cx("rounded-lg border px-3 py-2 text-[12px]", t.failed ? "border-down/30 text-down" : "border-line-strong text-mute")}>{t.note}</p>
                )}
                {t.mentions.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {t.mentions.map((m) => (
                      <Link
                        key={`${m.kind}:${m.market}`}
                        href={marketHref(m.kind, m.market)}
                        onClick={onClose}
                        className="inline-flex items-center gap-1.5 rounded-md border border-line-strong bg-panel py-1 pl-1 pr-2 text-[11px] hover:border-peri/50"
                      >
                        <TokenAvatar src={m.image} name={m.symbol} size={16} />
                        <span className="font-semibold">{m.symbol}</span>
                        <span className="num text-ink-2">{price(priceOf(m.kind, m.market))}</span>
                        <span className="capitalize text-mute">{m.kind === "stocks" ? "xStock" : m.kind === "perps" ? "Perp" : "Meme"}</span>
                      </Link>
                    ))}
                  </div>
                )}
                {t.model && <p className="mt-1 text-[10px] text-faint">{t.model}</p>}
              </div>
            </div>
          ),
        )}
        {busy && (
          <div className="flex items-center gap-2 text-[12px] text-mute">
            <AgentFace agent={agent} size={24} />
            <span className="live-dot">Reading the tape</span>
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
          onChange={(e) => setDraft(e.target.value.slice(0, 600))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          rows={2}
          placeholder={`Ask ${agent?.name ?? "the agent"}…`}
          className="scroll min-h-[44px] flex-1 resize-none rounded-md border border-line-strong bg-bg px-2.5 py-2 text-[13px] outline-none placeholder:text-faint focus:border-peri"
        />
        <button
          type="submit"
          disabled={busy || draft.trim().length < 3}
          aria-label="Send"
          className="flex h-[44px] w-[44px] items-center justify-center rounded-full bg-btn text-btn-ink hover:bg-btn-hover disabled:opacity-40"
        >
          <Icon name="send" size={16} />
        </button>
      </form>
    </aside>
  );
}
