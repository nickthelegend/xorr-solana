import { BlurWords } from "@/components/motion/BlurWords";
import { Reveal } from "@/components/motion/Reveal";
import { Badge } from "@/components/ui/Badge";
import { Icon, type IconName } from "@/components/ui/Icon";

/*
 * The path a new account takes in the web app: Privy sign-in (src/auth/PrivyProvider.web.tsx), the embedded Solana
 * wallet made at sign-in, the beta gate when it is on (src/beta/BetaGuard.tsx), Deposit (app/deposit.tsx) and the
 * getting-started checklist on Home (src/home/checklist.ts).
 */
const STEPS: { icon: IconName; title: string; body: string }[] = [
  {
    icon: "login",
    title: "Sign in",
    body: "With email, Google, X, GitHub, or a Solana wallet such as Phantom, Solflare, Backpack or Jupiter.",
  },
  {
    icon: "wallet",
    title: "Get your wallet",
    body: "Sign in with email or a social account and Privy makes a Solana wallet that is yours alone. While the beta is closed, the app asks for your invite code here.",
  },
  {
    icon: "deposit",
    title: "Deposit",
    body: "Send USDC, and a little SOL for network fees, to your address or scan its Solana Pay code. The balance updates as it lands.",
  },
  {
    icon: "bolt",
    title: "Trade, crew up, ask",
    body: "Buy a stock, open a perp, take a side or try a meme. Join a crew, or ask the agent what it sees.",
  },
];

export function HowItWorks() {
  return (
    <section id="how" className="relative scroll-mt-6 px-4 pt-20 sm:px-8 md:pt-28">
      <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
        <Reveal>
          <Badge>How it works</Badge>
        </Reveal>
        <h2 className="mt-6 text-balance font-display text-[clamp(2.1rem,4.4vw,3.6rem)] font-medium leading-[1.05] tracking-[-0.04em]">
          <BlurWords text="From sign-in to first trade" />
        </h2>
        <Reveal delay={0.35}>
          <p className="mt-4 max-w-md text-pretty text-[15px] leading-relaxed text-ink/60">
            No seed phrase to write down first, and nothing to install. It all runs in the web app.
          </p>
        </Reveal>
      </div>

      <ol className="mx-auto mt-12 grid max-w-6xl gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <li key={s.title} className="h-full">
            <Reveal
              delay={i * 0.08}
              className="relative flex h-full flex-col rounded-[24px] border border-white/[0.08] bg-[linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.015))] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
            >
              <div className="flex items-center justify-between">
                <span className="grid size-10 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-ink">
                  <Icon name={s.icon} className="size-[18px]" />
                </span>
                <span className="font-display text-[13px] tabular-nums text-ink/35">0{i + 1}</span>
              </div>
              <h3 className="mt-6 font-display text-[19px] font-medium tracking-[-0.02em]">{s.title}</h3>
              <p className="mt-2 text-pretty text-[14.5px] leading-relaxed text-ink/60">{s.body}</p>
            </Reveal>
          </li>
        ))}
      </ol>

      <Reveal delay={0.2} className="mx-auto mt-4 max-w-6xl">
        <p className="rounded-[20px] border border-white/[0.06] bg-black/20 px-5 py-4 text-center text-[13.5px] leading-relaxed text-ink/55">
          Home keeps a getting-started checklist, each step ticked from the chain or the server: fund your wallet, make a
          first trade, join a crew, set the agent&apos;s limits, turn on notifications.
        </p>
      </Reveal>
    </section>
  );
}
