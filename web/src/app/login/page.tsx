"use client";
/**
 * Sign in. Privy's email code, Google or a Solana wallet; Privy makes an embedded Solana wallet for anyone without one.
 * In a development build with NEXT_PUBLIC_XORR_DEV_AUTH=1, a "Developer sign-in" stands in for an account.
 */
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useLogin, useLoginWithEmail, useLoginWithOAuth } from "@privy-io/react-auth";
import { AuthArt } from "@/components/AuthArt";
import { Icon } from "@/components/Icon";
import { Button, Wordmark } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { DEV_AUTH } from "@/lib/env";
import { signInMessage } from "@/lib/signin";

function messageOf(e: unknown) {
  return signInMessage(e, typeof window === "undefined" ? "this origin" : window.location.origin);
}

function PrivyOptions() {
  const { sendCode, loginWithCode, state } = useLoginWithEmail();
  const { initOAuth } = useLoginWithOAuth();
  const { login } = useLogin();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setProblem(null);
    try {
      await fn();
    } catch (e) {
      setProblem(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {!sent ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await sendCode({ email: email.trim() });
              setSent(true);
            });
          }}
        >
          <label className="block text-[12px] text-mute" htmlFor="email">
            Email
          </label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@domain.com"
            className="h-11 w-full rounded-md border border-line-strong bg-black/40 px-3 text-[14px] outline-none placeholder:text-faint focus:border-peri"
          />
          <Button type="submit" size="lg" className="w-full" disabled={busy || !email.includes("@")}>
            {busy ? "Sending code…" : "Continue with email"}
          </Button>
        </form>
      ) : (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => loginWithCode({ code: code.trim() }));
          }}
        >
          <label className="block text-[12px] text-mute" htmlFor="code">
            Code sent to <span className="text-ink">{email}</span>
          </label>
          <input
            id="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="6-digit code"
            className="num h-11 w-full rounded-md border border-line-strong bg-black/40 px-3 text-[16px] tracking-[0.3em] outline-none placeholder:tracking-normal placeholder:text-faint focus:border-peri"
          />
          <Button type="submit" size="lg" className="w-full" disabled={busy || code.length < 6}>
            {busy || state.status === "submitting-code" ? "Checking…" : "Sign in"}
          </Button>
          <button type="button" className="text-[12px] text-mute hover:text-ink" onClick={() => setSent(false)}>
            Use a different email
          </button>
        </form>
      )}
      <div className="flex items-center gap-3 text-[11px] text-faint">
        <span className="h-px flex-1 bg-line-strong" /> or <span className="h-px flex-1 bg-line-strong" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button kind="outline" size="lg" disabled={busy} onClick={() => void run(() => initOAuth({ provider: "google" }))}>
          <span className="text-[13px] font-semibold text-ink">G</span> Google
        </Button>
        <Button kind="outline" size="lg" icon="wallet" disabled={busy} onClick={() => login({ loginMethods: ["wallet"] })}>
          Wallet
        </Button>
      </div>
      {problem && (
        <p role="alert" className="rounded-md border border-down/30 bg-down/5 px-3 py-2 text-[12px] leading-relaxed text-down">
          {problem}
        </p>
      )}
    </div>
  );
}

export default function LoginPage() {
  const auth = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (auth.ready && auth.authenticated) router.replace("/");
  }, [auth.ready, auth.authenticated, router]);

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
      <AuthArt />
      <div className="relative grid w-full max-w-[1040px] items-center gap-10 lg:grid-cols-[minmax(0,1fr)_400px]">
      {/* What XORR is, beside the card on a wide screen: the four things it does, each with its own glass scene. */}
      <section className="hidden lg:block" aria-label="What XORR does">
        <Wordmark height={22} />
        <h2 className="mt-6 max-w-[520px] text-[40px] font-semibold leading-[1.05] tracking-[-0.03em]">
          Every Solana market. <span className="text-peri">One wallet you own.</span>
        </h2>
        <ul className="mt-8 grid max-w-[560px] grid-cols-2 gap-3">
          {[
            { art: "onb-markets", title: "Every market", detail: "Memes, xStocks, perps on five venues and predictions, in one terminal." },
            { art: "onb-agent", title: "Agents inside your limits", detail: "An agent trades for you only within the limits you sign." },
            { art: "onb-copy", title: "Copy with receipts", detail: "Follow strategies and crew calls; every fill links to Solscan." },
            { art: "onb-keys", title: "Your keys", detail: "Your embedded wallet signs every trade. XORR never holds the key." },
          ].map((f) => (
            <li key={f.title} className="flex items-start gap-3 rounded-2xl border border-white/[0.06] bg-black/40 p-3 backdrop-blur">
              <img src={`/art/scenes/${f.art}.png`} alt="" width={56} height={56} className="h-14 w-14 shrink-0 object-contain" />
              <div>
                <p className="text-[13px] font-semibold">{f.title}</p>
                <p className="mt-0.5 text-[12px] leading-snug text-mute">{f.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <div className="relative mx-auto w-full max-w-[400px] rounded-2xl border border-white/10 bg-[#0e0e10]/85 p-6 shadow-2xl shadow-black/60 backdrop-blur-xl sm:p-7">
        <div className="mb-6 flex items-center gap-2.5">
          {/* The app icon: the X made of a lavender and a white candlestick (2026-11-19). */}
          <img src="/art/app-icon.png" alt="XORR" width={40} height={40} className="h-10 w-10 rounded-[11px]" />
          <div>
            <h1 className="text-[17px] font-semibold tracking-[-0.02em]">Sign in to XORR</h1>
            <p className="text-[12px] text-mute">Memes, xStocks, perps and predictions. One Solana wallet you own.</p>
          </div>
        </div>
        {!auth.ready ? (
          <div className="space-y-2">
            <span className="skeleton block h-11" />
            <span className="skeleton block h-11" />
          </div>
        ) : auth.privyConfigured ? (
          <PrivyOptions />
        ) : (
          <div className="rounded-lg border border-warn/30 bg-warn/5 p-3 text-[12px] text-ink-2">
            <p className="font-semibold text-warn">Setup required</p>
            <p className="mt-1">NEXT_PUBLIC_PRIVY_APP_ID is not set, so email, Google and wallet sign-in are unavailable.</p>
          </div>
        )}
        {DEV_AUTH && (
          <div className="mt-5 border-t border-line pt-4">
            <Button kind="grey" className="w-full" icon="lock" onClick={() => auth.startDev()}>
              Developer sign-in
            </Button>
            <p className="mt-2 text-[11px] leading-snug text-faint">
              Development builds only. A fresh local address stands in for an account on a local chain; it cannot sign
              trades.
            </p>
          </div>
        )}
        <p className="mt-5 flex items-center gap-1.5 text-[11px] text-faint">
          <Icon name="lock" size={11} /> Keys stay in your Privy wallet. XORR never holds them.
        </p>
      </div>
      </div>
    </main>
  );
}
