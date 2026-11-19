import Image from "next/image";
import Link from "next/link";
import { Art } from "@/components/ui/Art";
import { Phone } from "@/components/ui/Phone";
import { SectionHead } from "@/components/ui/SectionHead";
import { KillSwitchDemo } from "@/components/home/KillSwitchDemo";

/** The four limits, in the app's words. Facts from README.md "What it does" and server/src/solana/grant.ts. */
const LIMITS = [
  {
    icon: "/art/icons/gauge.png",
    title: "A daily cap",
    body: "The most it may spend in a UTC day. XORR's executor checks what is left before every trade.",
  },
  {
    icon: "/art/icons/clock.png",
    title: "How long it runs",
    body: "An end date you pick. After it, nothing trades until you sign again.",
  },
  {
    icon: "/art/icons/wallet.png",
    title: "Which USDC it may use",
    body: "One SPL approval on your USDC for the cap times the days, or an agent wallet you own and fund. The token program stops it at that amount.",
  },
  {
    icon: "/art/icons/shield.png",
    title: "A one-tap kill switch",
    body: "Stop signs an SPL Revoke on every account that names the bot. No XORR server is needed for it to work.",
  },
];

/** 02: limits you sign, and the stop. */
export function LimitsSection() {
  return (
    <section id="limits" aria-labelledby="limits-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-28 sm:px-6 lg:px-8 lg:pt-40">
      <SectionHead index="02" label="Limits you sign" id="limits-title" title={<>You set the limits. Solana holds the line.</>}>
        Before the agent can trade, you sign one permission from your own wallet. It can&apos;t spend past it, outlive it or
        survive your revoke.
      </SectionHead>

      <div className="mt-12 grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="relative flex min-h-[520px] items-end justify-center overflow-hidden rounded-[32px] bg-panel px-6 pt-10">
          <div aria-hidden className="absolute left-1/2 top-1/3 size-80 -translate-x-1/2 rounded-full bg-accent/20 blur-[90px]" />
          <Art src="/art/scenes/onb-keys.webp" size={720} sizes="220px" className="absolute left-[-6%] top-[8%] w-[46%] max-w-[230px]" drift="slow" />
          <Phone
            src="/screens/30-delegate.webp"
            alt="The XORR app's Let the agent trade screen, listing what the agent can and can't do before you sign the permission."
            sizes="(min-width: 1024px) 280px, 62vw"
            className="relative z-10 -mb-28 w-[64%] max-w-[290px]"
          />
        </div>

        <div className="grid gap-4">
          <ul className="grid gap-3 sm:grid-cols-2">
            {LIMITS.map((l) => (
              <li key={l.title} className="rounded-[24px] bg-panel p-5 sm:p-6">
                <Image src={l.icon} alt="" width={120} height={120} className="size-12" />
                <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.02em] text-ink">{l.title}</h3>
                <p className="mt-2 text-[14.5px] leading-[1.6] text-ink/60">{l.body}</p>
              </li>
            ))}
          </ul>
          <KillSwitchDemo />
        </div>
      </div>
      <p className="mt-6 text-[14px] text-ink/50">
        Which of these the chain enforces and which XORR&apos;s executor enforces is spelled out on the{" "}
        <Link href="/security" className="font-semibold text-accent underline-offset-4 hover:underline">
          security page
        </Link>
        .
      </p>
    </section>
  );
}
