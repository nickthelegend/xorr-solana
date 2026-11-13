import Image from "next/image";
import { AppLink } from "@/components/AppLink";
import { BlurWords } from "@/components/motion/BlurWords";
import { LoopVideo } from "@/components/motion/LoopVideo";
import { Reveal } from "@/components/motion/Reveal";
import { Badge } from "@/components/ui/Badge";
import { Icon, type IconName } from "@/components/ui/Icon";

/*
 * Each guard, and where it lives: the embedded wallet and key export (src/auth, src/wallet/useKeyExport.web.ts), the
 * user-signed, simulated order (server/src/trade, docs/v2/FEES.md), the withdrawal allowlist and its 24-hour wait
 * (server/src/withdrawals/allowlist.ts), the agent's capped approval and the on-chain revoke (app/safety.tsx,
 * app/agent-home.tsx), and the fee line on every sheet and receipt (docs/v2/FEES.md).
 */
const GUARDS: { icon: IconName; title: string; body: string }[] = [
  {
    icon: "send",
    title: "You sign every trade",
    body: "XORR prepares each order and your wallet signs it, with Solana transactions simulated first. Confirmed trades get a receipt with a Solscan link.",
  },
  {
    icon: "lock",
    title: "Withdrawals go only to your allowlist",
    body: "Money leaves only for addresses you have added, and a new address unlocks 24 hours after you add it.",
  },
  {
    icon: "shieldCheck",
    title: "Agent limits the chain enforces",
    body: "The agent spends only through an SPL approval you sign. The token program caps the total; XORR holds it to your daily cap and end date.",
  },
  {
    icon: "power",
    title: "A stop that doesn't wait on us",
    body: "The kill switch signs a revoke on Solana from your wallet. Open positions stay as they are; the agent cannot trade again until you resume.",
  },
  {
    icon: "receipt",
    title: "Fees before you confirm",
    body: "Every order sheet and receipt shows the fee line. When XORR charges nothing, it says 0%.",
  },
];

/** Self-custody and the guards around it: who holds the money, who signs, and how everything stops. */
export function Safety() {
  return (
    <section id="safety" className="relative scroll-mt-6 px-4 pt-20 sm:px-8 md:pt-28">
      <div className="mx-auto flex max-w-4xl flex-col items-center text-center">
        <Reveal className="relative aspect-video w-[min(520px,88vw)] mix-blend-lighten [mask-image:radial-gradient(closest-side,#000_55%,transparent)]">
          <LoopVideo
            className="absolute inset-0 h-full w-full object-cover"
            poster="/media/rings.jpg"
            sources={[
              { src: "/media/rings.webm", type: "video/webm" },
              { src: "/media/rings.mp4", type: "video/mp4" },
            ]}
          />
        </Reveal>
        <Reveal delay={0.1} className="-mt-6">
          <Badge icon="shield">Safety</Badge>
        </Reveal>
        <h2 className="mt-6 text-balance font-display text-[clamp(2.1rem,4.4vw,3.6rem)] font-medium leading-[1.05] tracking-[-0.04em]">
          <BlurWords text={"Your wallet. Your signature.\nYour stop."} />
        </h2>
        <Reveal delay={0.35}>
          <p className="mt-4 max-w-lg text-pretty text-[15px] leading-relaxed text-ink/60">
            Your money stays in your wallet. XORR prepares trades; your wallet signs them.
          </p>
        </Reveal>
      </div>

      <div className="mx-auto mt-12 grid max-w-6xl gap-3 md:grid-cols-2 lg:grid-cols-3">
        <Reveal className="relative flex flex-col overflow-hidden rounded-[28px] border border-white/[0.09] bg-[linear-gradient(180deg,#0d0f1a_0%,#07080d_100%)] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] md:col-span-2 md:p-8 lg:col-span-1 lg:row-span-3 lg:justify-center">
          <div aria-hidden className="relative mx-auto aspect-[4/3] w-full max-w-[340px] mix-blend-lighten">
            <div className="absolute inset-0 animate-float-slow [mask-image:radial-gradient(50%_50%_at_50%_50%,#000_55%,transparent)] motion-reduce:animate-none">
              <Image src="/media/vault.webp" alt="" fill sizes="340px" className="object-cover" />
            </div>
          </div>
          <span className="mt-2 grid size-10 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-ink">
            <Icon name="key" className="size-[18px]" />
          </span>
          <h3 className="mt-5 font-display text-[clamp(1.35rem,2.2vw,1.7rem)] font-medium leading-[1.15] tracking-[-0.025em]">
            A wallet only you control
          </h3>
          <p className="mt-2.5 text-pretty text-[15px] leading-relaxed text-ink/60">
            Signing in makes a Solana wallet through Privy that belongs to you. XORR never sees its key, and you can export
            the key whenever you like.
          </p>
        </Reveal>

        {GUARDS.map((g, i) => (
          <Reveal
            key={g.title}
            delay={(i % 2) * 0.08}
            className="flex flex-col rounded-[24px] border border-white/[0.08] bg-white/[0.035] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
          >
            <span className="grid size-10 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-ink">
              <Icon name={g.icon} className="size-[18px]" />
            </span>
            <h3 className="mt-5 font-display text-[18px] font-medium leading-snug tracking-[-0.02em]">{g.title}</h3>
            <p className="mt-2 text-pretty text-[14.5px] leading-relaxed text-ink/60">{g.body}</p>
          </Reveal>
        ))}

        <Reveal className="flex flex-col justify-center rounded-[24px] border border-[#ff8a8a]/20 bg-[linear-gradient(150deg,rgba(255,138,138,0.07),rgba(255,138,138,0.01))] p-6">
          <h3 className="font-display text-[18px] font-medium leading-snug tracking-[-0.02em]">Trading can lose money</h3>
          <p className="mt-2 text-pretty text-[14.5px] leading-relaxed text-ink/60">
            Limits cap what can be spent, not what can be lost. XORR has not had a third-party security audit yet.
          </p>
          <AppLink
            path="/legal/risk"
            missingLabel="Risk disclosure: in the web app"
            className="mt-3 inline-flex min-h-11 items-center gap-1.5 self-start text-[14px] font-medium text-ink/85 underline-offset-4 transition-colors duration-200 hover:text-ink hover:underline"
          >
            Read the risk disclosure
            <Icon name="arrowUpRight" className="size-3.5" />
          </AppLink>
        </Reveal>
      </div>
    </section>
  );
}
