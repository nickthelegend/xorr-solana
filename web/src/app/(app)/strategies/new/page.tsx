"use client";
/**
 * List a strategy on the web (2026-11-19), as the phone's `app/market/new.tsx` does it, laid out as Composer's "create with
 * AI": the description on the left, what the executor made of it on the right. Describe it in a sentence, read back the
 * rules it composed (`POST /strategies/compose`), backtest them on real candles (`POST /strategies/backtest`), then choose
 * sealed or open, set a price and list it (`POST /strategies/:id/list`). Each step says where it is, and nothing is claimed
 * that did not happen. `?draft=<id>` picks a draft of yours back up where it stopped.
 *
 * A "likely luck" verdict is said plainly before listing, and listing is still allowed: the score travels with the
 * listing, so a buyer reads it too.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { Button, Failure, Skeleton, cx } from "@/components/ui";
import { describe } from "@/lib/errors";
import { load } from "@/lib/useApi";
import {
  VERDICT_LABEL,
  VERDICT_MEANING,
  asReturnSeries,
  composeCheck,
  day,
  listPrice,
  plainPct,
  priceLabel,
  ratio,
  returnPct,
  type BacktestResult,
  type ComposeResult,
  type StrategyPrice,
  type StrategyView,
} from "@/lib/strategies";
import { KEYS, market } from "@/components/strategy/api";
import { EquityChart } from "@/components/strategy/EquityChart";
import { AmountField, Chips, Crumbs, Fact, Page, RuleChips, VerdictMedal } from "@/components/strategy/parts";

type StepState = "waiting" | "working" | "done" | "failed";

/** Ways to start, put in the box rather than sent: the person still reads and sends them (the phone's three). */
const STARTERS = [
  "Buy NVDAx on the daily chart when the close breaks its 20-day high, with 25% of the budget; stop at 6%, take profit at 15%.",
  "Short SOL perps at 2x when the 10-day EMA crosses below the 30-day EMA, with 30% of the budget; stop at 8%.",
  "Buy SOL when the daily RSI(14) drops below 30, with 20% of the budget; take profit at 8% or exit after 10 bars.",
] as const;

const STATE_WORD: Record<StepState, string> = { waiting: "Waiting", working: "Working", done: "Done", failed: "Failed" };

function NewStrategy() {
  const router = useRouter();
  const params = useSearchParams();
  const draftId = params.get("draft");
  const [draft, setDraft] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  const [composeState, setComposeState] = useState<StepState>("waiting");
  const [composed, setComposed] = useState<ComposeResult | null>(null);
  const [composeError, setComposeError] = useState<unknown>(null);
  const [testState, setTestState] = useState<StepState>("waiting");
  const [tested, setTested] = useState<BacktestResult | null>(null);
  const [testError, setTestError] = useState<unknown>(null);
  const [listState, setListState] = useState<StepState>("waiting");
  const [listed, setListed] = useState<StrategyView | null>(null);
  const [listError, setListError] = useState<unknown>(null);
  const [sealed, setSealed] = useState<"sealed" | "open">("sealed");
  const [priceKind, setPriceKind] = useState<StrategyPrice["kind"]>("monthly");
  const [priceText, setPriceText] = useState("");
  const [about, setAbout] = useState("");
  const [resume, setResume] = useState<{ state: "loading" | "failed"; error?: unknown } | null>(draftId ? { state: "loading" } : null);
  const box = useRef<HTMLTextAreaElement>(null);
  /** The draft this page composed itself, which it already holds and need not fetch back. */
  const ownDraft = useRef<string | null>(null);
  const results = useRef<HTMLDivElement>(null);

  // Pick a draft back up: its rules (an author always sees their own), and its backtest when it is of these exact rules.
  useEffect(() => {
    if (!draftId || draftId === ownDraft.current) return;
    let alive = true;
    market
      .get(draftId)
      .then((d) => {
        if (!alive) return;
        if (!d.author.isYou || !d.rules) throw new Error("Only its author can pick up a draft, and this one is not yours.");
        if (d.status === "listed") {
          router.replace(`/strategies/${encodeURIComponent(d.id)}`);
          return;
        }
        setAsked(d.prompt ?? null);
        setComposed({ strategy: d, rules: d.rules, title: d.title, summary: d.summary ?? "", model: "", executed: false });
        setComposeState("done");
        if (d.backtest && d.luck && d.backtestCurrent) {
          setTested({ strategy: d, backtest: { ...d.backtest, luck: d.luck }, luck: d.luck, executed: false });
          setTestState("done");
        }
        setResume(null);
      })
      .catch((e) => alive && setResume({ state: "failed", error: e }));
    return () => {
      alive = false;
    };
  }, [draftId, router]);

  const check = composeCheck(draft);
  const working = composeState === "working" || testState === "working" || listState === "working";

  function bringIntoView() {
    requestAnimationFrame(() => {
      if (window.matchMedia("(min-width: 1024px)").matches) return;
      results.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    });
  }

  async function compose() {
    if (!check.ok || working) return;
    setAsked(check.prompt);
    setDraft("");
    setComposeState("working");
    setComposeError(null);
    setComposed(null);
    setTested(null);
    setTestState("waiting");
    setTestError(null);
    setListState("waiting");
    setListError(null);
    setListed(null);
    bringIntoView();
    try {
      const res = await market.compose(check.prompt);
      setComposed(res);
      setComposeState("done");
      void load(KEYS.mine, market.mine);
      // The address now names the draft, so a reload or a later visit picks it up here.
      ownDraft.current = res.strategy.id;
      router.replace(`/strategies/new?draft=${encodeURIComponent(res.strategy.id)}`, { scroll: false });
    } catch (e) {
      setComposeError(e);
      setComposeState("failed");
    }
  }

  async function backtest() {
    if (!composed || testState === "working") return;
    setTestState("working");
    setTestError(null);
    try {
      setTested(await market.backtest(composed.strategy.id));
      setTestState("done");
      void load(KEYS.mine, market.mine);
    } catch (e) {
      setTestError(e);
      setTestState("failed");
    }
  }

  const price = listPrice(priceKind, priceText);

  async function list() {
    if (!composed || !price.ok || listState === "working") return;
    setListState("working");
    setListError(null);
    try {
      const res = await market.publish(composed.strategy.id, { price: price.price, sealed: sealed === "sealed", ...(about.trim() ? { about: about.trim() } : {}) });
      setListed(res.strategy);
      setListState("done");
      void load(KEYS.mine, market.mine);
    } catch (e) {
      setListError(e);
      setListState("failed");
    }
  }

  const steps: { label: string; state: StepState }[] = [
    { label: "Describe", state: composeState },
    { label: "Backtest", state: testState },
    { label: "List", state: listState },
  ];
  const luck = tested?.luck;
  const composeFailure = composeError ? describe(composeError) : null;

  return (
    <Page>
      <Crumbs items={[{ label: "Strategy market", href: "/strategies" }, { label: "List a strategy" }]} />
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,460px)_minmax(0,1fr)]">
        {/* Left: describe it. */}
        <section aria-labelledby="new-title" className="rounded-panel bg-panel p-5 sm:p-6 lg:sticky lg:top-[64px] lg:self-start">
          <h1 id="new-title" className="text-[22px] font-semibold leading-tight tracking-tight">
            List a strategy
          </h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-mute">
            Describe it in a sentence or two: what it trades, when it gets in, how big, and how it gets out. It becomes rules you can read, backtested on
            real candles. Nothing is traded.
          </p>

          <ol className="mt-5 grid grid-cols-3 gap-2" aria-label="Steps">
            {steps.map((s, i) => (
              <li key={s.label} className="min-w-0">
                <span
                  className={cx(
                    "block h-1 rounded-full transition-colors",
                    s.state === "done" ? "bg-peri" : s.state === "working" ? "bg-peri/50 live-dot" : s.state === "failed" ? "bg-warn" : "bg-raise",
                  )}
                />
                <span className={cx("mt-1.5 block truncate text-[12px]", s.state === "waiting" ? "text-faint" : "text-ink")}>
                  {i + 1}. {s.label} <span className="text-mute">· {STATE_WORD[s.state]}</span>
                </span>
              </li>
            ))}
          </ol>

          <form
            className="mt-5"
            onSubmit={(e) => {
              e.preventDefault();
              void compose();
            }}
          >
            <label htmlFor="describe" className="text-[13px] text-ink-2">
              {composed ? "Describe it again" : "Your strategy"}
            </label>
            <div className="mt-1.5 rounded-xl bg-raise focus-within:ring-2 focus-within:ring-peri/50">
              <textarea
                id="describe"
                ref={box}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    void compose();
                  }
                }}
                rows={5}
                maxLength={2000}
                placeholder="Buy SOL when the daily RSI(14) drops below 30…"
                className="block w-full resize-none bg-transparent px-3.5 pt-3 text-[14px] leading-relaxed text-ink outline-none placeholder:text-faint"
              />
              <div className="flex items-center justify-between gap-2 px-3.5 pb-3 pt-1">
                <span className="num text-[11px] text-faint">{draft.length}/2000 · ⌘↵ to send</span>
                <Button type="submit" size="lg" icon="send" disabled={!check.ok || working} className="h-10 px-4">
                  {composeState === "working" ? "Composing…" : "Compose rules"}
                </Button>
              </div>
            </div>
            {draft.trim() && !check.ok && <p className="mt-1.5 text-[12px] text-mute">{check.reason}.</p>}
          </form>

          {!composed && composeState !== "working" && (
            <div className="mt-5">
              <p className="text-[12px] font-medium text-mute">Try one</p>
              <ul className="mt-1.5 divide-y divide-line">
                {STARTERS.map((t) => (
                  <li key={t}>
                    <button
                      type="button"
                      onClick={() => {
                        setDraft(t);
                        box.current?.focus();
                      }}
                      className="group flex min-h-[44px] w-full items-center gap-3 py-2.5 text-left text-[13px] leading-snug text-ink-2 transition-colors hover:text-ink"
                    >
                      <span className="flex-1">{t}</span>
                      <Icon name="plus" size={14} className="shrink-0 text-peri opacity-70 group-hover:opacity-100" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Right: what the executor made of it. */}
        <div ref={results} className="min-w-0 scroll-mt-20 space-y-2">
          {resume?.state === "loading" ? (
            <Panel>
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="mt-4 h-24" />
            </Panel>
          ) : resume?.state === "failed" ? (
            <Panel>
              <Failure error={resume.error} />
              <div className="flex justify-center">
                <Link href="/strategies/new" className="text-[13px] font-medium text-peri hover:underline">
                  Start a new one
                </Link>
              </div>
            </Panel>
          ) : !asked && !composed ? (
            <Intro />
          ) : null}

          {asked && (
            <div className="flex justify-end">
              <p className="max-w-[86%] rounded-2xl rounded-br-md bg-chip px-4 py-2.5 text-[14px] leading-relaxed text-ink">{asked}</p>
            </div>
          )}

          {composeState === "working" && (
            <Panel aria-busy>
              <p className="flex items-center gap-2 text-[13px] text-ink-2">
                <Icon name="sparkle" size={14} className="live-dot text-peri" /> Turning that into rules…
              </p>
              <div className="mt-4 space-y-2">
                <Skeleton className="h-5 w-2/3" />
                <div className="flex flex-wrap gap-1.5">
                  {["w-[140px]", "w-[200px]", "w-[160px]", "w-[120px]"].map((w) => (
                    <Skeleton key={w} className={cx("h-7 rounded-full", w)} />
                  ))}
                </div>
              </div>
            </Panel>
          )}

          {composeFailure && (
            <Panel>
              {composeFailure.kind === "setup" ? (
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-warn/10 text-warn">
                    <Icon name="lock" size={18} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-warn">Composing is not set up on this server</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-ink-2">Turning a sentence into rules needs the executor&apos;s language model, and it has no key.</p>
                    <p className="num mt-1.5 text-[12px] text-mute">{composeFailure.detail}</p>
                  </div>
                </div>
              ) : (
                <Failure error={composeError} compact />
              )}
            </Panel>
          )}

          {composed && (
            <Panel>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12px] font-medium text-peri">Rules</p>
                  <h2 className="mt-0.5 text-[18px] font-semibold leading-snug">{composed.title}</h2>
                </div>
                <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[11px] text-mute">Draft · only you see it</span>
              </div>
              <div className="mt-4">
                <RuleChips rules={composed.rules} />
              </div>
              {composed.summary && <p className="mt-4 text-[13px] leading-relaxed text-ink-2">{composed.summary}</p>}
              <p className="mt-2 text-[11px] leading-relaxed text-faint">
                {composed.model ? `Composed by ${composed.model}. ` : ""}Not happy with it? Describe it again on the left.
              </p>
              {testState !== "done" && (
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <Button size="lg" icon="candles" onClick={() => void backtest()} disabled={testState === "working"}>
                    {testState === "working" ? "Backtesting…" : testState === "failed" ? "Try the backtest again" : "Backtest on real candles"}
                  </Button>
                  {testState === "working" && <span className="text-[12px] text-mute">Replaying real closed bars with fees, slippage and funding, then the 70/30 walk-forward.</span>}
                </div>
              )}
              {testError ? <Failure error={testError} compact className="mt-3" /> : null}
            </Panel>
          )}

          {testState === "working" && (
            <Panel aria-busy>
              <Skeleton className="h-4 w-32" />
              <Skeleton className="mt-3 h-[220px]" />
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-12" />
                ))}
              </div>
            </Panel>
          )}

          {tested && luck && (
            <Panel>
              <p className="text-[12px] font-medium text-peri">Backtest</p>
              <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
                <p className={cx("num text-[30px] font-semibold leading-none tracking-tight", tested.backtest.metrics.totalReturnPct > 0 ? "text-up" : tested.backtest.metrics.totalReturnPct < 0 ? "text-down" : "text-ink")}>
                  {returnPct(tested.backtest.metrics.totalReturnPct)}
                </p>
                <p className="text-[12px] text-mute">
                  {tested.backtest.range.bars} real {tested.backtest.timeframe} bars · {day(tested.backtest.range.from)} to {day(tested.backtest.range.to)}
                </p>
              </div>
              {tested.backtest.equity.length > 1 && (
                <div className="mt-4 h-[220px] overflow-hidden rounded-xl">
                  <EquityChart points={asReturnSeries(tested.backtest.equity)} intraday={tested.backtest.timeframe !== "1d"} label="Backtest equity" className="h-full w-full" />
                </div>
              )}
              <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
                {(
                  [
                    ["Sharpe", ratio(tested.backtest.metrics.sharpe)],
                    ["Max drawdown", plainPct(tested.backtest.metrics.maxDrawdownPct)],
                    ["Win rate", `${plainPct(tested.backtest.metrics.winRatePct, 0)} of ${tested.backtest.metrics.trades}`],
                    ["Time in market", plainPct(tested.backtest.metrics.exposurePct, 0)],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-[12px] text-mute">{k}</dt>
                    <dd className="num mt-0.5 text-[15px] font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-[11px] leading-relaxed text-faint">Source: {tested.backtest.source}. Past performance says nothing about tomorrow.</p>

              <div className="mt-5 flex items-start gap-4 border-t border-line pt-5">
                <VerdictMedal verdict={luck.verdict} size={64} />
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] text-mute">Is it luck?</p>
                  <p className="text-[18px] font-semibold leading-tight">{VERDICT_LABEL[luck.verdict]}</p>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-ink">{VERDICT_MEANING[luck.verdict]}</p>
                  <p className="mt-1 text-[12px] leading-relaxed text-mute">{luck.why.replace("{n}", String(luck.variantsTried))}</p>
                </div>
              </div>
              <div className="mt-3 grid gap-x-8 sm:grid-cols-2">
                <div>
                  <Fact label="Deflated Sharpe" value={ratio(luck.deflatedSharpe, 3)} />
                  <Fact label="Versions you tried" value={luck.variantsTried} last />
                </div>
                <div>
                  <Fact label="Tuned on the first 70%" value={returnPct(tested.backtest.walkForward.inSample.totalReturnPct)} tone={tone(tested.backtest.walkForward.inSample.totalReturnPct)} />
                  <Fact label="Run on the last 30% (unseen)" value={returnPct(tested.backtest.walkForward.outOfSample.totalReturnPct)} tone={tone(tested.backtest.walkForward.outOfSample.totalReturnPct)} last />
                </div>
              </div>
            </Panel>
          )}

          {tested && luck && !listed && (
            <Panel>
              <p className="text-[12px] font-medium text-peri">List it</p>
              <h2 className="mt-0.5 text-[18px] font-semibold">Sealed or open, and a price</h2>
              {luck.verdict === "likely luck" && (
                <div className="mt-4 flex items-start gap-3 rounded-xl bg-warn/[0.08] p-3.5">
                  <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-warn" />
                  <p className="text-[12px] leading-relaxed text-ink-2">
                    <b className="font-semibold text-warn">This looks like luck.</b> The backtest is what trying this many versions produces by chance. You can still
                    list it, and buyers will see this same verdict beside it.
                  </p>
                </div>
              )}
              <div className="mt-5 grid gap-5 md:grid-cols-2">
                <div className="space-y-2">
                  <p className="text-[13px] text-ink-2">Rules</p>
                  <Chips
                    label="Rules"
                    value={sealed}
                    onChange={setSealed}
                    items={[
                      { value: "sealed", label: "Sealed rules" },
                      { value: "open", label: "Open rules" },
                    ]}
                  />
                  <p className="text-[12px] leading-snug text-mute">
                    {sealed === "sealed"
                      ? "Buyers see every trade it signals, never the rules. A salted hash of them goes on the record, so you can prove later they never changed."
                      : "Anyone can read the rules and fork them."}
                  </p>
                </div>
                <div className="space-y-2">
                  <p className="text-[13px] text-ink-2">Price</p>
                  <Chips
                    label="Price"
                    value={priceKind}
                    onChange={(k) => {
                      setPriceKind(k);
                      setPriceText("");
                    }}
                    items={[
                      { value: "monthly", label: "Monthly" },
                      { value: "performance", label: "Share of profit" },
                    ]}
                  />
                  <AmountField
                    label={priceKind === "monthly" ? "Price a month" : "Share of profit"}
                    unit={priceKind === "monthly" ? "USDC" : "% (up to 50)"}
                    value={priceText}
                    onChange={setPriceText}
                    placeholder={priceKind === "monthly" ? "10" : "20"}
                    error={priceText.trim() && !price.ok ? price.reason : null}
                    caption={priceKind === "monthly" ? "Type 0 to list it free." : "Charged on a subscriber’s profit above their high-water mark."}
                  />
                </div>
              </div>
              <div className="mt-5 space-y-1.5">
                <label htmlFor="about" className="text-[13px] text-ink-2">
                  About it <span className="text-faint">(optional, shown on the listing)</span>
                </label>
                <textarea
                  id="about"
                  value={about}
                  onChange={(e) => setAbout(e.target.value.slice(0, 280))}
                  rows={2}
                  placeholder="What it is for, in a line"
                  className="block w-full resize-none rounded-xl bg-raise px-3.5 py-3 text-[14px] leading-relaxed text-ink outline-none placeholder:text-faint focus:ring-2 focus:ring-peri/50"
                />
                <p className="num text-right text-[11px] text-faint">{about.length}/280</p>
              </div>
              {listError ? <Failure error={listError} compact className="mt-3" /> : null}
              <Button size="lg" className="mt-4 w-full sm:w-auto sm:px-6" disabled={!price.ok || listState === "working"} onClick={() => void list()}>
                {listState === "working" ? "Listing…" : price.ok ? `List it · ${priceLabel(price.price)}` : price.reason}
              </Button>
            </Panel>
          )}

          {listed && (
            <Panel>
              <div className="flex items-start gap-4">
                <img src="/art/icons/shield.png" alt="" width={56} height={56} className="h-14 w-14 shrink-0 object-contain" />
                <div className="min-w-0">
                  <p className="text-[18px] font-semibold">Listed</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
                    Its live record starts with the first bar that closes from now, hash-chained and anchored on Solana.
                    {listed.sealed ? " Its rules are sealed." : " Its rules are open."}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link href={`/strategies/${encodeURIComponent(listed.id)}`} className="inline-flex h-11 items-center rounded-full bg-btn px-5 text-[14px] font-semibold text-btn-ink hover:bg-btn-hover">
                      Open the listing
                    </Link>
                    <Link href="/strategies/me" className="inline-flex h-11 items-center rounded-full bg-chip px-5 text-[14px] font-semibold text-ink hover:bg-[#26232f]">
                      My strategies and earnings
                    </Link>
                  </div>
                </div>
              </div>
            </Panel>
          )}
        </div>
      </div>
    </Page>
  );
}

function tone(n: number): "up" | "down" | "flat" {
  return n > 0 ? "up" : n < 0 ? "down" : "flat";
}

function Panel({ children, ...rest }: { children: ReactNode } & React.HTMLAttributes<HTMLElement>) {
  return (
    <section className="rounded-panel bg-panel p-5 sm:p-6" {...rest}>
      {children}
    </section>
  );
}

/** Before anything is described: the three steps, and what each one costs (nothing). */
function Intro() {
  const steps = [
    { icon: "sparkle" as const, title: "Describe", text: "A sentence becomes rules you can read: what it trades, when it enters, how big, how it exits." },
    { icon: "candles" as const, title: "Backtest", text: "Replayed on real closed bars with the venue's fees, slippage and funding, then a 70/30 walk-forward and a luck score." },
    { icon: "lock" as const, title: "List", text: "Sealed or open rules, a monthly price or a share of profit. The live record starts with the next bar." },
  ];
  return (
    <section className="relative isolate overflow-hidden rounded-panel bg-panel p-6 sm:p-8">
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-24 -z-10 h-72 w-[420px] rounded-full bg-peri/[0.12] blur-3xl" />
      <div className="grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_200px]">
        <div>
          <h2 className="text-[20px] font-semibold leading-tight">From a sentence to a listing with receipts</h2>
          <ol className="mt-5 space-y-4">
            {steps.map((s, i) => (
              <li key={s.title} className="flex gap-3.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-peri-tint text-peri">
                  <Icon name={s.icon} size={16} />
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold">
                    {i + 1}. {s.title}
                  </p>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-mute">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-5 text-[12px] leading-relaxed text-faint">Nothing is traded and nothing is listed until you press List. A draft is yours alone.</p>
        </div>
        <img src="/art/scenes/strategy-market.png" alt="" width={200} height={200} className="mx-auto hidden h-[200px] w-[200px] object-contain md:block" />
      </div>
    </section>
  );
}

export default function NewStrategyPage() {
  return (
    <Suspense>
      <NewStrategy />
    </Suspense>
  );
}
