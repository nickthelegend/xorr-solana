"use client";
/**
 * Crews, in the trackers layout: your crews down the left (with + to create one or join by code), the crew room in the
 * middle. The room reads `/crews/:id/messages` and then holds a read open (`?after=<last id>&wait=25`) so new
 * messages arrive as they are posted. Calls render as XORR call cards: entry, the live price now, the move since the
 * call in the caller's favour, and Copy, which opens the market's ticket so the copy trades from your own wallet.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { CallComposer } from "@/components/CallComposer";
import { CrewCrest } from "@/components/CrewCrest";
import { Icon } from "@/components/Icon";
import { Badge, Button, Change, CopyButton, Empty, Failure, Skeleton, Tabs, cx } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { callMove, callTitle, handleFrom, mergeMessages } from "@/lib/crew";
import { describe } from "@/lib/errors";
import { pct, price } from "@/lib/format";
import { marketHref } from "@/lib/markets";
import type { CrewDetail, CrewMessage, CrewSummary } from "@/lib/types";
import { prime, useApi } from "@/lib/useApi";
import { usePriceLookup } from "@/lib/useMarkets";
import { xorr } from "@/lib/xorr";

function NewCrew({ onDone, onClose }: { onDone: (d: CrewDetail) => void; onClose: () => void }) {
  const [mode, setMode] = useState<"join" | "create">("join");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [privacy, setPrivacy] = useState<"public" | "invite">("invite");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function submit() {
    setBusy(true);
    setProblem(null);
    try {
      const d = mode === "join" ? await xorr.redeemCrew(code.trim()) : await xorr.createCrew({ name: name.trim(), handle: handleFrom(name), about: about.trim() || undefined, privacy });
      onDone(d);
    } catch (e) {
      setProblem(describe(e).detail);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="fade-in fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4" onMouseDown={onClose}>
      <form
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="pop-in w-full max-w-[400px] space-y-3 rounded-xl border border-line-strong bg-raise p-5"
      >
        <div className="flex items-center justify-between">
          <Tabs value={mode} onChange={setMode} items={[{ value: "join", label: "Join with a code" }, { value: "create", label: "Create a crew" }]} />
          <button type="button" aria-label="Close" onClick={onClose} className="text-mute hover:text-ink">
            <Icon name="close" size={16} />
          </button>
        </div>
        {mode === "join" ? (
          <input autoFocus value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Invite code" className="num h-10 w-full rounded-md border border-line-strong bg-bg px-3 text-[14px] tracking-wider outline-none focus:border-lavender" />
        ) : (
          <>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} placeholder="Crew name" className="h-10 w-full rounded-md border border-line-strong bg-bg px-3 text-[14px] outline-none focus:border-lavender" />
            {name && <p className="text-[11px] text-faint">Handle @{handleFrom(name) || "…"}</p>}
            <textarea value={about} onChange={(e) => setAbout(e.target.value.slice(0, 200))} placeholder="What the crew trades (optional)" rows={2} className="w-full resize-none rounded-md border border-line-strong bg-bg px-3 py-2 text-[13px] outline-none focus:border-lavender" />
            <Tabs kind="pill" value={privacy} onChange={setPrivacy} items={[{ value: "invite", label: "Invite only" }, { value: "public", label: "Public" }]} />
          </>
        )}
        {problem && <p className="rounded-md border border-down/30 bg-down/5 px-3 py-2 text-[12px] text-down">{problem}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={busy || (mode === "join" ? code.trim().length < 4 : handleFrom(name).length < 3)}>
          {busy ? "Working…" : mode === "join" ? "Join crew" : "Create crew"}
        </Button>
      </form>
    </div>
  );
}

function dayLabel(at: number) {
  const d = new Date(at);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}

function CallCard({ m, now }: { m: CrewMessage; now: number | null }) {
  const c = m.call!;
  const move = callMove(c, now);
  const predictVenue = ["jupiter", "triad", "world", "pmamm"].includes(c.venue) ? c.venue : "pmamm";
  const href = c.kind === "predict" ? `/predict/${predictVenue}/${encodeURIComponent(c.market)}` : marketHref(c.kind, c.market);
  const buy = ["long", "buy", "yes"].includes(c.side);
  return (
    <div className="mt-1 w-full max-w-[420px] overflow-hidden rounded-[10px] border border-line-strong bg-raise">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <span className={cx("rounded px-1.5 py-0.5 text-[11px] font-bold", buy ? "bg-up/15 text-up" : "bg-down/15 text-down")}>{c.side.toUpperCase()}</span>
        <span className="text-[13px] font-semibold">{callTitle(c).replace(/^\S+ /, "")}</span>
        <span className="ml-auto text-[11px] capitalize text-mute">{c.kind === "stocks" ? "xStock" : c.kind}</span>
      </div>
      <div className="grid grid-cols-3 gap-2 px-3 py-2.5 text-[12px]">
        <div>
          <div className="text-[11px] text-mute">Entry</div>
          <div className="num">{price(c.entryPrice)}</div>
        </div>
        <div>
          <div className="text-[11px] text-mute">Now</div>
          <div className="num">{c.kind === "predict" ? "On market" : price(now)}</div>
        </div>
        <div>
          <div className="text-[11px] text-mute">Since call</div>
          <Change value={move} className="font-semibold">
            {move == null ? "—" : pct(move)}
          </Change>
        </div>
      </div>
      {(c.tp || c.sl || c.note) && (
        <div className="space-y-0.5 px-3 pb-2 text-[11px] text-mute">
          {(c.tp || c.sl) && (
            <p className="num">
              {c.tp ? `TP ${price(c.tp)}` : ""} {c.sl ? `SL ${price(c.sl)}` : ""}
            </p>
          )}
          {c.note && <p className="text-ink-2">{c.note}</p>}
        </div>
      )}
      <div className="flex items-center justify-between border-t border-line px-3 py-2">
        <span className="text-[11px] text-faint">
          {m.copyCount} {m.copyCount === 1 ? "copy" : "copies"}
          {m.copiedByMe && " · you copied"}
        </span>
        <Link href={href} className="inline-flex h-7 items-center gap-1 rounded-full bg-btn px-2.5 text-[12px] font-semibold text-btn-ink hover:bg-btn-hover">
          <Icon name="copy" size={12} /> Copy
        </Link>
      </div>
    </div>
  );
}

function Room({ crew }: { crew: string }) {
  const { address } = useAuth();
  const detail = useApi(`crew:${crew}`, () => xorr.crew(crew));
  const [messages, setMessages] = useState<CrewMessage[]>([]);
  const [pinned, setPinned] = useState<CrewMessage | null>(null);
  const [myRole, setMyRole] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loaded, setLoaded] = useState(false);
  // The newest message id at the first read: anything after it arrived live and rises in.
  const [baseline, setBaseline] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<CrewMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [composing, setComposing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const last = useRef(0);
  const end = useRef<HTMLDivElement>(null);
  const priceOf = usePriceLookup();

  const reloadDetail = detail.reload;
  const take = useCallback((incoming: CrewMessage[], pin?: CrewMessage | null) => {
    // A join, a leave or a call changes the counts in the header.
    if (last.current && incoming.some((m) => m.kind !== "text")) reloadDetail();
    if (incoming.length) {
      setMessages((have) => mergeMessages(have, incoming));
      last.current = Math.max(last.current, ...incoming.map((m) => m.id));
    }
    if (pin !== undefined) setPinned(pin);
  }, [reloadDetail]);

  // First read, then a held read that the server answers when something newer is posted (or after 25s).
  useEffect(() => {
    let alive = true;
    void (async () => {
      let failures = 0;
      while (alive) {
        try {
          const r = await xorr.messages(crew, last.current || undefined, last.current ? 25 : undefined);
          if (!alive) return;
          take(r.messages, r.pinned ?? null);
          setBaseline((b) => b ?? last.current);
          setMyRole(r.myRole);
          setLoaded(true);
          setError(null);
          failures = 0;
        } catch (e) {
          if (!alive) return;
          setError(e);
          setLoaded(true);
          failures += 1;
          await new Promise((res) => setTimeout(res, Math.min(30_000, 2_000 * failures)));
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [crew, take]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  async function send() {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setProblem(null);
    try {
      const r = await xorr.crewSay(crew, text, replyTo?.id);
      take([r.message]);
      setDraft("");
      setReplyTo(null);
    } catch (e) {
      setProblem(describe(e).detail);
    } finally {
      setSending(false);
    }
  }

  async function pin(m: CrewMessage | null) {
    setProblem(null);
    try {
      await xorr.pin(crew, m?.id ?? null);
      setPinned(m);
    } catch (e) {
      setProblem(describe(e).detail);
    }
  }

  const d = detail.data;
  const canPin = myRole === "owner" || myRole === "caller";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-[15px] font-semibold">{d?.crew.name ?? <Skeleton className="h-4 w-28" />}</h2>
            {d && <Badge>{d.crew.privacy === "invite" ? "Invite only" : "Public"}</Badge>}
          </div>
          <p className="text-[11px] text-mute">
            {d ? `@${d.crew.handle} · ${d.crew.memberCount} members · ${d.crew.callCount} calls` : " "}
          </p>
        </div>
        {d && (
          <span className="ml-auto flex items-center gap-1.5 rounded-md border border-line-strong px-2 py-1 text-[12px]" title="A link to this room">
            <span className="text-mute">Link</span>
            <CopyButton value={`${typeof window === "undefined" ? "" : window.location.origin}/crews/${crew}`} label="Copy a link to this crew" />
          </span>
        )}
        {d?.inviteCode && (
          <span className="flex items-center gap-1.5 rounded-md border border-line-strong px-2 py-1 text-[12px]">
            <span className="text-mute">Invite</span>
            <span className="num font-semibold">{d.inviteCode}</span>
            <CopyButton value={d.inviteCode} label="Copy invite code" />
          </span>
        )}
      </header>
      {pinned && (
        <div className="flex items-start gap-2 border-b border-line bg-white/[0.03] px-4 py-2 text-[12px]">
          <Icon name="pin" size={13} className="mt-0.5 text-ink" />
          <div className="min-w-0 flex-1">
            <span className="font-semibold">{pinned.author.walletShort}</span>{" "}
            <span className="text-ink-2">{pinned.call ? callTitle(pinned.call) : pinned.text}</span>
          </div>
          {canPin && (
            <button type="button" onClick={() => void pin(null)} className="text-[11px] text-mute hover:text-ink">
              Unpin
            </button>
          )}
        </div>
      )}
      <div className="scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3 sm:px-4" role="log" aria-live="polite" aria-label="Crew messages">
        {error && messages.length === 0 ? (
          <Failure error={error} />
        ) : !loaded ? (
          <div className="space-y-3">
            <Skeleton className="h-10 w-2/3" />
            <Skeleton className="h-24 w-1/2" />
          </div>
        ) : messages.length === 0 ? (
          <Empty icon="chat" art="call-megaphone" title="No messages yet" detail="Say hello, or post a call the crew can copy." />
        ) : (
          messages.map((m, i) => {
            const mine = m.author.wallet === address;
            const prev = messages[i - 1];
            const at = Date.parse(m.createdAt);
            const day = new Date(at).toDateString();
            const newDay = !prev || new Date(Date.parse(prev.createdAt)).toDateString() !== day;
            // Telegram's grouping: one header per run of messages from the same person within five minutes.
            const cont = !newDay && !!prev && prev.kind !== "system" && prev.author.wallet === m.author.wallet && at - Date.parse(prev.createdAt) < 5 * 60_000;
            const sep = newDay ? (
              <div key={`day-${m.id}`} className="sticky top-0 z-10 flex justify-center py-1">
                <span className="rounded-full bg-raise/90 px-2.5 py-0.5 text-[11px] text-mute backdrop-blur">{dayLabel(at)}</span>
              </div>
            ) : null;
            if (m.kind === "system")
              return [
                sep,
                <p key={m.id} className="text-center text-[11px] text-faint">
                  {m.text}
                </p>,
              ];
            const actions = (
              <span className={cx("flex shrink-0 items-center gap-0.5 self-center opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-60", mine && "order-first")}>
                <button type="button" onClick={() => setReplyTo(m)} className="flex h-8 w-8 items-center justify-center rounded-full text-mute hover:bg-white/5 hover:text-ink" aria-label="Reply">
                  <Icon name="reply" size={14} />
                </button>
                {canPin && (
                  <button type="button" onClick={() => void pin(m)} className="flex h-8 w-8 items-center justify-center rounded-full text-mute hover:bg-white/5 hover:text-ink" aria-label="Pin">
                    <Icon name="pin" size={14} />
                  </button>
                )}
              </span>
            );
            return [
              sep,
              <div key={m.id} className={cx("group flex gap-2", mine ? "justify-end" : "justify-start", cont ? "-mt-2" : "", baseline != null && m.id > baseline && "rise-in")}>
                {!mine &&
                  (cont ? (
                    <span className="w-8 shrink-0" />
                  ) : (
                    <Link href={`/u/${m.author.wallet}`} aria-label={`${m.author.walletShort}'s profile`} className="mt-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-semibold text-ink-2 hover:ring-2 hover:ring-white/30">
                      {m.author.walletShort.slice(0, 2)}
                    </Link>
                  ))}
                {mine && actions}
                <div className={cx("flex min-w-0 max-w-[min(560px,85%)] flex-col", mine ? "items-end" : "items-start")}>
                  <div className={cx("min-w-0 rounded-2xl px-3 py-2", m.call ? "bg-transparent p-0" : mine ? "rounded-br-md bg-select" : "rounded-bl-md bg-raise")}>
                    {!cont && !mine && !m.call && (
                      <div className="mb-0.5 flex items-center gap-2 text-[12px]">
                        <Link href={`/u/${m.author.wallet}`} className="num font-semibold text-ink hover:underline">
                          {m.author.walletShort}
                        </Link>
                        {m.author.role && m.author.role !== "member" && <span className="text-[11px] capitalize text-mute">{m.author.role}</span>}
                      </div>
                    )}
                    {m.replyTo && (
                      <div className="mb-1 max-w-[420px] truncate rounded-md border-l-2 border-white/30 bg-black/20 px-2 py-1 text-[11px] text-mute">
                        <span className="num text-ink-2">{m.replyTo.walletShort}</span>: {m.replyTo.call ? callTitle(m.replyTo.call) : m.replyTo.text}
                      </div>
                    )}
                    {m.call && !cont && !mine && (
                      <div className="mb-1 flex items-center gap-2 text-[12px]">
                        <Link href={`/u/${m.author.wallet}`} className="num font-semibold text-ink hover:underline">
                          {m.author.walletShort}
                        </Link>
                        {m.author.role && m.author.role !== "member" && <span className="text-[11px] capitalize text-mute">{m.author.role}</span>}
                      </div>
                    )}
                    {m.text && (
                      <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed">
                        {m.text}
                        <span className="num float-right ml-3 mt-1.5 text-[10px] leading-none text-faint" title={new Date(at).toLocaleString()}>
                          {new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </p>
                    )}
                    {m.call && <CallCard m={m} now={m.call.kind === "predict" ? null : priceOf(m.call.kind, m.call.market)} />}
                  </div>
                </div>
                {!mine && actions}
              </div>,
            ];
          })
        )}
        <div ref={end} />
      </div>
      <form
        className="border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {replyTo && (
          <div className="mb-2 flex items-center gap-2 rounded-md bg-white/[0.04] px-2 py-1 text-[11px] text-mute">
            <Icon name="reply" size={12} /> Replying to <span className="num text-ink-2">{replyTo.author.walletShort}</span>
            <button type="button" onClick={() => setReplyTo(null)} className="ml-auto hover:text-ink" aria-label="Cancel reply">
              <Icon name="close" size={12} />
            </button>
          </div>
        )}
        {problem && <p className="mb-2 text-[12px] text-down">{problem}</p>}
        {composing && <CallComposer crew={crew} onPosted={(m) => take([m])} onClose={() => setComposing(false)} />}
        <div className="flex gap-2">
          {canPin && !composing && (
            <Button type="button" kind="outline" className="h-10" icon="target" onClick={() => setComposing(true)}>
              Call
            </Button>
          )}
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value.slice(0, 1000))}
            placeholder={myRole ? "Message the crew" : "Join this crew to post"}
            disabled={!myRole}
            className="h-10 min-w-0 flex-1 rounded-md border border-line-strong bg-bg px-3 text-[13px] outline-none placeholder:text-faint focus:border-lavender disabled:opacity-50"
          />
          <Button type="submit" className="h-10" disabled={!draft.trim() || sending || !myRole} icon="send">
            Send
          </Button>
        </div>
      </form>
    </div>
  );
}

function CrewList({ crews, active, onPick }: { crews: CrewSummary[]; active: string | null; onPick: (id: string) => void }) {
  return (
    <ul className="space-y-0.5 p-1.5">
      {crews.map((c) => (
        <li key={c.id}>
          <button
            type="button"
            onClick={() => onPick(c.id)}
            className={cx("relative flex w-full items-center gap-2 rounded-md px-2 py-2 text-left", active === c.id ? "bg-white/[0.07]" : "hover:bg-white/[0.04]")}
          >
            {active === c.id && <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded bg-lavender" />}
            <CrewCrest name={c.name} size={28} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12px] font-medium">{c.name}</span>
              <span className="block truncate text-[11px] text-faint">{c.lastMessage ? (c.lastMessage.kind === "call" ? "Call" : c.lastMessage.text) : `@${c.handle}`}</span>
            </span>
            <span className="num text-[11px] text-mute">{c.memberCount}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function CrewsPage() {
  return (
    <Suspense>
      <Crews />
    </Suspense>
  );
}

/** The crews screen. The open room is in the address (`/crews?c=<id>`, and `/crews/<id>` lands here), so it can be shared. */
function Crews() {
  const search = useSearchParams();
  const router = useRouter();
  const mine = useApi("crews:mine", () => xorr.crews("mine"), { refreshMs: 60_000 });
  const discover = useApi("crews:discover", () => xorr.crews("discover"));
  const [active, setActiveState] = useState<string | null>(() => search.get("c"));
  const setActive = (id: string) => {
    setActiveState(id);
    router.replace(`/crews?c=${encodeURIComponent(id)}`, { scroll: false });
  };
  const [tab, setTab] = useState<"room" | "discover">("room");
  const [dialog, setDialog] = useState(false);
  const [joinProblem, setJoinProblem] = useState<string | null>(null);
  const current = active ?? mine.data?.crews[0]?.id ?? null;

  async function joinPublic(id: string) {
    setJoinProblem(null);
    try {
      const d = await xorr.joinCrew(id);
      prime("crews:mine", { crews: [d.crew, ...(mine.data?.crews ?? []).filter((c) => c.id !== d.crew.id)] });
      setActive(d.crew.id);
      setTab("room");
    } catch (e) {
      setJoinProblem(describe(e).detail);
    }
  }

  return (
    <div className="flex flex-col lg:h-[calc(100dvh-52px-34px)]">
      <div className="flex h-11 items-center gap-1 border-b border-line px-3">
        <Tabs value={tab} onChange={setTab} items={[{ value: "room", label: "Crew room" }, { value: "discover", label: "Discover crews" }]} />
        <Button size="sm" icon="plus" className="ml-auto" onClick={() => setDialog(true)}>
          New or join
        </Button>
      </div>
      <div className="grid grid-cols-1 min-h-0 flex-1 gap-2 p-2 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="min-h-0 overflow-hidden rounded-panel bg-panel">
          <div className="flex h-9 items-center justify-between border-b border-line px-3 text-[12px] text-mute">
            <span>My crews</span>
            <button type="button" aria-label="Create or join a crew" onClick={() => setDialog(true)} className="text-mute hover:text-ink">
              <Icon name="plus" size={14} />
            </button>
          </div>
          <div className="scroll max-h-[220px] overflow-y-auto lg:max-h-none">
            {mine.error && !mine.data ? (
              <Failure error={mine.error} compact className="m-2" onRetry={mine.reload} />
            ) : !mine.data ? (
              <div className="space-y-2 p-2">
                <Skeleton className="h-9" />
                <Skeleton className="h-9" />
              </div>
            ) : mine.data.crews.length === 0 ? (
              <p className="p-3 text-[12px] text-faint">You are in no crew yet.</p>
            ) : (
              <CrewList crews={mine.data.crews} active={tab === "room" ? current : null} onPick={(id) => { setActive(id); setTab("room"); }} />
            )}
          </div>
        </aside>
        <section className="min-h-[520px] overflow-hidden rounded-panel bg-panel lg:min-h-0">
          {tab === "discover" ? (
            <div className="scroll h-full overflow-y-auto p-3">
              {joinProblem && <p className="mb-2 text-[12px] text-down">{joinProblem}</p>}
              {discover.error ? (
                <Failure error={discover.error} onRetry={discover.reload} />
              ) : !discover.data ? (
                <Skeleton className="h-16" />
              ) : discover.data.crews.length === 0 ? (
                <Empty icon="users" art="crew" title="No public crews yet" action={{ label: "Start one", onClick: () => setDialog(true) }} />
              ) : (
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {discover.data.crews.map((c) => (
                    <div key={c.id} className="lift flex items-start gap-3 rounded-[14px] border border-line bg-panel p-3">
                      <CrewCrest name={c.name} size={36} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-semibold">{c.name}</p>
                        <p className="text-[11px] text-mute">
                          @{c.handle} · {c.memberCount} members · {c.callCount} calls
                        </p>
                        {c.about && <p className="mt-1 line-clamp-2 text-[12px] text-ink-2">{c.about}</p>}
                      </div>
                      {c.myRole ? (
                        <Button size="sm" kind="outline" onClick={() => { setActive(c.id); setTab("room"); }}>
                          Open
                        </Button>
                      ) : (
                        <Button size="sm" onClick={() => void joinPublic(c.id)}>
                          Join
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : current ? (
            <Room key={current} crew={current} />
          ) : mine.data ? (
            <div className="flex h-full flex-col items-center justify-center">
              <Empty
                icon="users"
                art="crew"
                title="No crew room yet"
                detail="Crews share trade calls you can copy. Join one or start your own."
                action={{ label: "Create or join a crew", onClick: () => setDialog(true) }}
              />
              {(discover.data?.crews.length ?? 0) > 0 && (
                <button type="button" onClick={() => setTab("discover")} className="-mt-6 text-[12px] text-ink hover:underline">
                  Or browse {discover.data!.crews.length} public crew{discover.data!.crews.length === 1 ? "" : "s"}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2 p-4">
              <Skeleton className="h-10" />
              <Skeleton className="h-10 w-2/3" />
            </div>
          )}
        </section>
      </div>
      {dialog && (
        <NewCrew
          onClose={() => setDialog(false)}
          onDone={(d) => {
            setDialog(false);
            prime("crews:mine", { crews: [d.crew, ...(mine.data?.crews ?? []).filter((c) => c.id !== d.crew.id)] });
            setActive(d.crew.id);
            setTab("room");
          }}
        />
      )}
    </div>
  );
}
