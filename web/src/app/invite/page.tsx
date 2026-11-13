"use client";
/** The closed-beta gate: the server refused with `beta_required`, so the person enters an invite code (`POST /beta/redeem`). */
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AuthArt } from "@/components/AuthArt";
import { Button, Mark } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { describe } from "@/lib/errors";
import { clearApiCache } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";

function Invite() {
  const auth = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const from = params.get("from");
  const [code, setCode] = useState(() => (params.get("code") ?? "").toUpperCase().slice(0, 40));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (auth.ready && !auth.authenticated) router.replace("/login");
  }, [auth.ready, auth.authenticated, router]);

  async function redeem() {
    setBusy(true);
    setProblem(null);
    try {
      await xorr.redeem(code.trim());
      clearApiCache();
      router.replace(from && from.startsWith("/") && !from.startsWith("//") ? from : "/");
    } catch (e) {
      setProblem(describe(e).detail);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
      <AuthArt />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void redeem();
        }}
        className="relative w-full max-w-[400px] rounded-2xl border border-white/10 bg-[#0e0e10]/85 p-6 backdrop-blur-xl"
      >
        <span className="mb-4 flex h-9 w-9 items-center justify-center rounded-[9px] border border-line-strong bg-black">
          <Mark size={26} />
        </span>
        <h1 className="text-[17px] font-semibold">XORR is invite-only right now</h1>
        <p className="mt-1 text-[12px] leading-relaxed text-mute">
          Enter the invite code a member shared with you. Each member has a few to give.
        </p>
        <input
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 40))}
          placeholder="Invite code"
          className="num mt-4 h-11 w-full rounded-md border border-line-strong bg-black/40 px-3 text-[15px] tracking-wider outline-none placeholder:tracking-normal placeholder:text-faint focus:border-peri"
        />
        <Button type="submit" size="lg" className="mt-2 w-full" disabled={busy || code.trim().length < 4}>
          {busy ? "Checking…" : "Join XORR"}
        </Button>
        {problem && <p className="mt-2 rounded-md border border-down/30 bg-down/5 px-3 py-2 text-[12px] text-down">{problem}</p>}
        <button
          type="button"
          onClick={() => void auth.logout().then(() => router.replace("/login"))}
          className="mt-4 text-[12px] text-mute hover:text-ink"
        >
          Sign out
        </button>
      </form>
    </main>
  );
}

export default function InvitePage() {
  return (
    <Suspense>
      <Invite />
    </Suspense>
  );
}
