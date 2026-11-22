"use client";
/**
 * The luck check (2026-11-22): a free, public page that tells anyone whether a backtest is skill or luck.
 *
 * Every chat-to-backtest service now produces strategies by the million, and the best of a million tries always looks
 * brilliant. The Deflated Sharpe Ratio (Bailey and López de Prado, 2014) discounts a Sharpe by how many variants were
 * tried; the server computes it (`GET /market/luck-check`, the same code as the MCP tool). The inputs live in the URL,
 * so a result is a link someone can share. Phones see this page too: it is the one page outside the "Get the app" gate.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Button, CopyButton, Wordmark, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { describe } from "@/lib/errors";
import { useApi } from "@/lib/useApi";

type Result = {
  deflatedSharpe: number;
  luckBenchmarkSharpeAnnualised: number;
  sharpeAnnualised: number;
  trials: number;
  observations: number;
  survivesTrials: number;
  varianceSource: string;
  reading: string;
  caveat: string;
};

/** Bar sizes people backtest on, with how many returns each gives a year. */
const BARS = [
  { key: "15m", label: "15 min", perYear: 35_040 },
  { key: "1h", label: "1 hour", perYear: 8_760 },
  { key: "2h", label: "2 hours", perYear: 4_380 },
  { key: "4h", label: "4 hours", perYear: 2_190 },
  { key: "1d", label: "1 day · crypto", perYear: 365 },
  { key: "1ds", label: "1 day · stocks", perYear: 252 },
  { key: "1w", label: "1 week", perYear: 52 },
] as const;
type BarKey = (typeof BARS)[number]["key"];

const int = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const two = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 });

function bigCount(n: number) {
  if (n >= 1e12) return "over a trillion";
  return int.format(n);
}

/** The server's query for a page query (`s`, `n`, `t`, `sd`) at a bar size. */
function apiQuery(q: URLSearchParams, perYear: number): string {
  const out = new URLSearchParams({ sharpe: q.get("s") ?? "", observations: q.get("n") ?? "", periodsPerYear: String(perYear), trials: q.get("t") || "1" });
  const sd = q.get("sd");
  if (sd) out.set("trialSharpeStdev", sd);
  return out.toString();
}

type Verdict = "skill" | "unclear" | "luck";
const verdictOf = (p: number): Verdict => (p >= 0.95 ? "skill" : p >= 0.5 ? "unclear" : "luck");
const VERDICT: Record<Verdict, { label: string; tone: string; dot: string }> = {
  skill: { label: "Likely skill", tone: "text-up", dot: "bg-up" },
  unclear: { label: "Can't tell yet", tone: "text-warn", dot: "bg-warn" },
  luck: { label: "Likely luck", tone: "text-down", dot: "bg-down" },
};

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="flex items-baseline justify-between gap-2 text-[12px] font-medium text-mute">
        {label}
        {hint && <span className="truncate text-[11px] font-normal text-faint">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

const inputCls =
  "h-11 w-full min-w-0 rounded-[12px] bg-raise px-3.5 text-[15px] text-ink tabular-nums outline-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-lavender/60";

function LuckCheck() {
  const params = useSearchParams();
  const router = useRouter();
  const [sharpe, setSharpe] = useState(params.get("s") ?? "");
  const [bars, setBars] = useState<BarKey>((BARS.find((b) => b.key === params.get("bar"))?.key ?? "1d") as BarKey);
  const [observations, setObservations] = useState(params.get("n") ?? "");
  const [trials, setTrials] = useState(params.get("t") ?? "");
  const [spread, setSpread] = useState(params.get("sd") ?? "");
  const perYear = BARS.find((b) => b.key === bars)!.perYear;
  const ready = sharpe.trim() !== "" && observations.trim() !== "";

  const query = useMemo(() => {
    const q = new URLSearchParams({ s: sharpe.trim(), bar: bars, n: observations.trim() });
    if (trials.trim()) q.set("t", trials.trim());
    if (spread.trim()) q.set("sd", spread.trim());
    return q;
  }, [sharpe, bars, observations, trials, spread]);

  // The check that was asked for: from a shared link on arrival, then from the button. A shared link opens with its answer.
  const [asked, setAsked] = useState<string | null>(() =>
    params.get("s") && params.get("n") ? apiQuery(params, BARS.find((b) => b.key === params.get("bar"))?.perYear ?? 365) : null,
  );
  const { data, error, loading } = useApi<Result>(asked ? `luck:${asked}` : null, () => api.get<Result>(`/market/luck-check?${asked}`), {
    staleMs: 10 * 60_000,
  });
  const result = asked ? (data ?? null) : null;
  const problem = asked && error ? describe(error).detail : null;
  const busy = Boolean(asked) && loading;

  const check = () => {
    router.replace(`/luck?${query}`, { scroll: false });
    setAsked(apiQuery(query, perYear));
  };

  const share = typeof window === "undefined" ? "" : `${window.location.origin}/luck?${query}`;
  const v = result ? verdictOf(result.deflatedSharpe) : null;
  const tweet = result
    ? `My backtest: Sharpe ${two.format(result.sharpeAnnualised)}, best of ${bigCount(result.trials)} tries. XORR's luck check says ${VERDICT[v!].label.toLowerCase()} (${Math.round(result.deflatedSharpe * 100)}% chance it's skill).`
    : "";

  return (
    <main
      className="min-h-dvh bg-bg px-4 sm:px-6"
      style={{ paddingTop: "max(env(safe-area-inset-top), 12px)", paddingBottom: "max(env(safe-area-inset-bottom), 32px)" }}
    >
      <header className="mx-auto flex h-14 max-w-[1040px] items-center justify-between">
        <Link href="/" aria-label="XORR" className="press -ml-1 rounded-md p-1">
          <Wordmark height={18} />
        </Link>
        <Link href="/strategies" className="press rounded-full bg-chip px-3.5 py-2 text-[13px] font-semibold text-ink">
          Strategy market
        </Link>
      </header>

      <section className="mx-auto mt-8 max-w-[1040px] sm:mt-14">
        <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-lavender">Luck check</p>
        <h1 className="mt-3 max-w-[720px] text-balance text-[36px] font-semibold leading-[1.05] tracking-[-0.035em] text-ink sm:text-[56px]">
          Skill or luck?
        </h1>
        <p className="mt-4 max-w-[560px] text-[16px] leading-[1.5] text-ink-2">
          The best of a thousand random strategies always looks brilliant. Put in a backtest from anywhere and see what is left
          once the tries are counted.
        </p>
      </section>

      <section className="mx-auto mt-10 grid max-w-[1040px] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <form
          className="rounded-[22px] bg-panel p-5 sm:p-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) check();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Sharpe ratio" hint="annualised">
              <input
                inputMode="decimal"
                className={inputCls}
                placeholder="2.1"
                value={sharpe}
                onChange={(e) => setSharpe(e.target.value.replace(/[^0-9.\-]/g, ""))}
                aria-label="Annualised Sharpe ratio"
              />
            </Field>
            <Field label="Bar size">
              <select className={cx(inputCls, "appearance-none")} value={bars} onChange={(e) => setBars(e.target.value as BarKey)} aria-label="Bar size">
                {BARS.map((b) => (
                  <option key={b.key} value={b.key}>
                    {b.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Bars tested" hint="number of returns">
              <input
                inputMode="numeric"
                className={inputCls}
                placeholder="1500"
                value={observations}
                onChange={(e) => setObservations(e.target.value.replace(/[^0-9]/g, ""))}
                aria-label="Bars tested"
              />
            </Field>
            <Field label="Variants tried" hint="before you picked it">
              <input
                inputMode="numeric"
                className={inputCls}
                placeholder="1"
                value={trials}
                onChange={(e) => setTrials(e.target.value.replace(/[^0-9]/g, ""))}
                aria-label="Variants tried"
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Spread of their Sharpes" hint="optional, annualised standard deviation">
                <input
                  inputMode="decimal"
                  className={inputCls}
                  placeholder="Unknown"
                  value={spread}
                  onChange={(e) => setSpread(e.target.value.replace(/[^0-9.]/g, ""))}
                  aria-label="Standard deviation of the tried variants' Sharpe ratios"
                />
              </Field>
            </div>
          </div>
          <Button type="submit" kind="primary" size="lg" className="mt-6 w-full" disabled={!ready || busy}>
            {busy ? "Checking" : "Check it"}
          </Button>
          {problem && (
            <p role="alert" className="mt-3 text-[13px] text-down">
              {problem}
            </p>
          )}
        </form>

        <div className="flex min-h-[320px] flex-col rounded-[22px] bg-panel p-5 sm:p-6" aria-live="polite">
          {!result ? (
            <div className="m-auto max-w-[300px] text-center">
              <div className="mx-auto grid size-12 place-items-center rounded-full bg-raise text-[20px] text-lavender" aria-hidden>
                ?
              </div>
              <p className="mt-4 text-[15px] font-semibold text-ink">Your answer shows here</p>
              <p className="mt-1.5 text-[13px] leading-[1.5] text-mute">A Sharpe and the bars it was measured on are enough to start.</p>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <span className={cx("size-2 rounded-full", VERDICT[v!].dot)} aria-hidden />
                <span className={cx("text-[15px] font-semibold", VERDICT[v!].tone)}>{VERDICT[v!].label}</span>
              </div>
              <p className="mt-4 text-[56px] font-semibold leading-none tracking-[-0.04em] text-ink tabular-nums sm:text-[72px]">
                {Math.round(result.deflatedSharpe * 100)}%
              </p>
              <p className="mt-2 text-[14px] text-mute">chance the true Sharpe beats luck</p>

              <dl className="mt-6 divide-y divide-line border-y border-line text-[14px]">
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-mute">Your Sharpe</dt>
                  <dd className="font-semibold text-ink tabular-nums">{two.format(result.sharpeAnnualised)}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-mute">Luck alone, best of {bigCount(result.trials)}</dt>
                  <dd className="font-semibold text-ink tabular-nums">{two.format(result.luckBenchmarkSharpeAnnualised)}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-mute">Still skill up to</dt>
                  <dd className="font-semibold text-ink tabular-nums">
                    {result.survivesTrials === 0 ? "not even 1 try" : `${bigCount(result.survivesTrials)} ${result.survivesTrials === 1 ? "try" : "tries"}`}
                  </dd>
                </div>
              </dl>

              <p className="mt-4 text-[12px] leading-[1.5] text-faint">{result.caveat}</p>

              <div className="mt-auto flex flex-wrap gap-2 pt-5">
                <CopyButton value={share} label="Copy link" />
                <a
                  className="press inline-flex h-8 items-center rounded-full bg-chip px-3 text-[13px] font-semibold text-ink max-sm:min-h-11"
                  href={`https://x.com/intent/post?text=${encodeURIComponent(tweet)}&url=${encodeURIComponent(share)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Post on X
                </a>
              </div>
            </>
          )}
        </div>
      </section>

      <section className="mx-auto mt-4 grid max-w-[1040px] gap-4 sm:grid-cols-3">
        {[
          ["Counted tries", "Every strategy on XORR's market carries how many versions its author tried, and its Sharpe is deflated by them."],
          ["A sealed live record", "From the minute it lists, every signal is hash-chained and anchored on Solana. Nothing can be edited later."],
          ["Your own wallet", "Copy a strategy inside a budget the chain enforces. Your money never leaves your wallet."],
        ].map(([title, body]) => (
          <div key={title} className="rounded-[22px] bg-panel p-5">
            <p className="text-[15px] font-semibold text-ink">{title}</p>
            <p className="mt-1.5 text-[13px] leading-[1.5] text-mute">{body}</p>
          </div>
        ))}
      </section>

      <section className="mx-auto mt-4 flex max-w-[1040px] flex-col items-start justify-between gap-4 rounded-[22px] bg-panel p-5 sm:flex-row sm:items-center sm:p-6">
        <div>
          <p className="text-[15px] font-semibold text-ink">Ask it from Claude or any agent</p>
          <p className="mt-1 text-[13px] text-mute">XORR&apos;s MCP server has this check and the whole strategy market as tools.</p>
        </div>
        <code className="max-w-full overflow-x-auto whitespace-nowrap rounded-[10px] bg-raise px-3 py-2 text-[12px] text-ink-2">
          claude mcp add --transport http xorr {process.env.NEXT_PUBLIC_API_URL ?? ""}/mcp
        </code>
      </section>

      <footer className="mx-auto mt-10 max-w-[1040px] text-[12px] leading-[1.5] text-faint">
        Bailey, D. H. and López de Prado, M. (2014), &ldquo;The Deflated Sharpe Ratio&rdquo;, Journal of Portfolio Management 40(5).
        Not investment advice.
      </footer>
    </main>
  );
}

export default function LuckPage() {
  return (
    <Suspense fallback={<main className="min-h-dvh bg-bg" />}>
      <LuckCheck />
    </Suspense>
  );
}
