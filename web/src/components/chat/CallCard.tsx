"use client";
/**
 * A trade call in a club (2026-11-21): the side as a green or red pill, the market, the entry, the live price now and
 * the move since the call in the caller's favour, who copied it, and one big Copy button in the side's colour. Copy
 * opens the web's own order ticket prefilled with the call (`CopyTicket`); the copy is recorded only after your fill
 * lands. A prediction's ticket is its own page, so Copy goes there with the side chosen.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { OrderTicket } from "@/components/OrderTicket";
import { PerpTicket } from "@/components/PerpTicket";
import { Icon } from "@/components/Icon";
import { PersonAvatar } from "@/components/social/parts";
import { Change, TokenAvatar, cx } from "@/components/ui";
import { callMove, callTitle, copyLine, isBuySide, sideWord } from "@/lib/crew";
import { pct, price, shortAddress } from "@/lib/format";
import type { MarketRow } from "@/lib/markets";
import type { CrewCall } from "@/lib/types";
import type { CopyState } from "./copy";
import type { ClubMessage } from "./types";

const PREDICT_VENUES = ["jupiter", "triad", "world", "pmamm"];
export const predictHref = (c: CrewCall) =>
  `/predict/${PREDICT_VENUES.includes(c.venue) ? c.venue : "pmamm"}/${encodeURIComponent(c.market)}?side=${c.side === "no" ? "no" : "yes"}`;

const KIND: Record<CrewCall["kind"], string> = { perps: "Perp", stocks: "xStock", memes: "Meme", predict: "Prediction" };

export function SidePill({ call, size = "md" }: { call: CrewCall; size?: "sm" | "md" }) {
  const buy = isBuySide(call.side);
  return (
    <span className={cx("inline-flex shrink-0 items-center rounded-full font-bold tracking-[0.02em]", size === "sm" ? "h-5 px-2 text-[10.5px]" : "h-6 px-2.5 text-[11.5px]", buy ? "bg-up text-black" : "bg-down text-white")}>
      {sideWord(call.side)}
      {call.leverage ? ` ${call.leverage}×` : ""}
    </span>
  );
}

export function CallCard({
  m,
  meta,
  now,
  me,
  copy,
  onCopy,
}: {
  m: ClubMessage;
  meta: MarketRow | null;
  now: number | null;
  me: string | null;
  copy: CopyState | null;
  onCopy: (() => void) | null;
}) {
  const router = useRouter();
  const c = m.call!;
  const move = c.kind === "predict" ? null : callMove(c, now);
  const buy = isBuySide(c.side);
  const symbol = meta?.symbol || (c.kind === "memes" ? shortAddress(c.market) : c.market);
  const href = c.kind === "predict" ? predictHref(c).split("?")[0]! : `/m/${c.kind}/${encodeURIComponent(c.market)}`;
  const own = !!me && m.author.wallet === me;
  const watching = copy?.state === "watching";
  const copied = m.copiedByMe || copy?.state === "recorded";

  return (
    <div className="rounded-[14px] bg-black/35 p-3" aria-label={callTitle(c)}>
      <div className="flex items-center gap-2.5">
        <Link href={href} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[10px] hover:opacity-90">
          <TokenAvatar src={meta?.image} name={symbol} size={34} />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5">
              <span className="truncate text-[15px] font-semibold text-ink">{symbol}</span>
              <SidePill call={c} size="sm" />
            </span>
            <span className="block truncate text-[12px] capitalize text-mute">
              {KIND[c.kind]} · {c.venue}
            </span>
          </span>
        </Link>
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-2">
        <div>
          <dt className="text-[11.5px] text-mute">Entry</dt>
          <dd className="num text-[14px] font-medium text-ink">{price(c.entryPrice)}</dd>
        </div>
        <div>
          <dt className="text-[11.5px] text-mute">Now</dt>
          <dd className="num text-[14px] font-medium text-ink">{c.kind === "predict" ? "On market" : price(now)}</dd>
        </div>
        <div className="text-right">
          <dt className="flex items-center justify-end gap-1 text-[11.5px] text-mute">
            {move != null && <span className="live-dot h-1.5 w-1.5 rounded-full bg-mute" aria-hidden />}
            Since call
          </dt>
          <dd className="text-[14px] font-semibold">
            <Change value={move}>{move == null ? "—" : pct(move)}</Change>
          </dd>
        </div>
      </dl>
      {(c.tp != null || c.sl != null) && (
        <p className="num mt-2 flex gap-3 text-[12px] text-mute">
          {c.tp != null && (
            <span>
              TP <span className="text-ink-2">{price(c.tp)}</span>
            </span>
          )}
          {c.sl != null && (
            <span>
              SL <span className="text-ink-2">{price(c.sl)}</span>
            </span>
          )}
        </p>
      )}
      {c.note && <p className="mt-2 text-[13px] leading-snug text-ink-2">{c.note}</p>}

      <div className="mt-3 flex items-center gap-2 text-[12px] text-mute">
        {copied && me ? <PersonAvatar wallet={me} size={20} /> : <Icon name="users" size={14} />}
        <span>{copyLine(m.copyCount, copied)}</span>
      </div>

      {own ? (
        <p className="mt-2.5 flex h-10 items-center justify-center rounded-full bg-white/[0.06] text-[13px] font-semibold text-mute">Your call</p>
      ) : copied ? (
        <p className="mt-2.5 flex h-10 items-center justify-center gap-1.5 rounded-full bg-white/[0.06] text-[13px] font-semibold text-ink-2">
          <Icon name="check" size={15} /> Copied
        </p>
      ) : (
        <button
          type="button"
          disabled={!onCopy}
          onClick={() => {
            if (!onCopy) return;
            onCopy();
            if (c.kind === "predict") router.push(predictHref(c));
          }}
          className={cx(
            "press mt-2.5 flex h-11 w-full items-center justify-center gap-2 rounded-full text-[15px] font-bold transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45",
            buy ? "bg-up text-black" : "bg-down text-white",
          )}
        >
          {watching ? (
            <>
              <span className="live-dot h-2 w-2 rounded-full bg-current" aria-hidden /> Waiting for your fill
            </>
          ) : (
            <>
              <Icon name="copy" size={16} strokeWidth={2} /> Copy
            </>
          )}
        </button>
      )}
      {copy?.state === "failed" && <p className="mt-1.5 text-center text-[12px] text-down">{copy.detail}</p>}
    </div>
  );
}

/** The web's own ticket for the call's market, prefilled with its side, in a dialog over the room. */
export function CopyTicket({
  m,
  meta,
  maxLeverage,
  now,
  copy,
  onClose,
}: {
  m: ClubMessage;
  meta: MarketRow | null;
  maxLeverage?: number;
  now: number | null;
  copy: CopyState | null;
  onClose: () => void;
}) {
  const c = m.call!;
  const move = callMove(c, now);
  const side = isBuySide(c.side) ? "buy" : "sell";
  const symbol = (meta?.symbol || (c.kind === "memes" ? shortAddress(c.market) : c.market)).replace(/-PERP$/, "");
  return (
    <div className="fade-in fixed inset-0 z-[65] flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label={`Copy ${callTitle(c)}`}
        onMouseDown={(e) => e.stopPropagation()}
        className="pop-in flex max-h-[calc(100dvh-32px)] w-full max-w-[400px] flex-col overflow-hidden rounded-[20px] bg-panel shadow-[0_24px_60px_rgba(0,0,0,0.6)]"
      >
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <TokenAvatar src={meta?.image} name={symbol} size={36} />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[15px] font-semibold">
              Copy {symbol} <SidePill call={c} size="sm" />
            </p>
            <p className="num truncate text-[12px] text-mute">
              Entry {price(c.entryPrice)} · Now {price(now)} ·{" "}
              <Change value={move}>{move == null ? "—" : pct(move)}</Change>
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full text-mute hover:bg-white/5 hover:text-ink">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="scroll min-h-0 flex-1 overflow-y-auto">
          {c.kind === "perps" ? (
            <PerpTicket market={c.market} maxLeverage={maxLeverage} initialSide={side} />
          ) : c.kind === "stocks" || c.kind === "memes" ? (
            <OrderTicket kind={c.kind} market={c.market} symbol={symbol} venues={meta?.venues} initialSide={side} />
          ) : null}
        </div>
        <div className="flex min-h-11 items-center justify-center gap-2 border-t border-line px-4 py-2 text-[12px]">
          {copy?.state === "recorded" ? (
            <span className="flex items-center gap-1.5 text-up">
              <Icon name="check" size={14} /> Copy recorded ·{" "}
              <a href={`https://solscan.io/tx/${copy.signature}`} target="_blank" rel="noreferrer" className="num text-ink-2 hover:underline">
                {shortAddress(copy.signature, 6)}
              </a>
            </span>
          ) : copy?.state === "failed" ? (
            <span className="text-down">{copy.detail}</span>
          ) : (
            <span className="flex items-center gap-1.5 text-mute">
              <span className="live-dot h-1.5 w-1.5 rounded-full bg-mute" aria-hidden /> Recorded as your copy once it fills
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
