import Image from "next/image";
import { Art } from "@/components/ui/Art";
import { Phone } from "@/components/ui/Phone";
import { SectionHead } from "@/components/ui/SectionHead";

/** 01: the agent. Facts from README.md "What it does", server/src/bot and docs/v2/STRATEGY-MARKET.md. */
const POINTS = [
  { icon: "/art/icons/pulse.png", title: "Watches 24/7", body: "Markets never close. Neither does it." },
  { icon: "/art/icons/chat.png", title: "Says why", body: "Every trade, and every skip, comes with a reason." },
  { icon: "/art/icons/clock.png", title: "Sells for you", body: "Stop-loss and take-profit fire while you sleep." },
  { icon: "/art/icons/key.png", title: "Asks first on perps", body: "Leveraged trades wait for your OK." },
];

export function AgentSection() {
  return (
    <section id="agent" aria-labelledby="agent-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-24 sm:px-6 lg:px-8 lg:pt-32">
      <div className="grid items-center gap-14 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
        <div>
          <SectionHead index="01" label="The agent" id="agent-title" title={<>It trades while you sleep.</>}>
            It watches the markets, takes the trade, and tells you why.
          </SectionHead>
          <ul data-reveal data-reveal-delay="120" className="mt-10 grid gap-3 sm:grid-cols-2">
            {POINTS.map((p) => (
              <li key={p.title} className="lift flex items-center gap-4 rounded-[24px] bg-panel p-5">
                <Image src={p.icon} alt="" width={120} height={120} className="size-12 shrink-0" />
                <span className="min-w-0">
                  <span className="block text-[17px] font-semibold tracking-[-0.02em] text-ink">{p.title}</span>
                  <span className="mt-0.5 block text-[14.5px] leading-[1.5] text-ink/60">{p.body}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative mx-auto w-full max-w-[560px]" data-reveal>
          <div className="relative overflow-hidden rounded-[40px] bg-accent px-6 pt-8 sm:px-10 sm:pt-10">
            <div aria-hidden className="absolute -right-24 -top-24 size-72 rounded-full bg-white/25 blur-3xl" />
            <p className="relative text-[13px] font-semibold uppercase tracking-[0.14em] text-accent-ink/60">XORR Agent</p>
            <p className="relative mt-2 max-w-[15ch] text-[clamp(1.6rem,3vw,2.2rem)] font-semibold leading-[1.05] tracking-[-0.04em] text-accent-ink">
              Chat with it. Pick a strategy. Set its limits.
            </p>
            <div className="relative mt-6 h-[380px] sm:h-[440px]">
              <Phone
                src="/screens/07-agent-home.webp"
                alt="The agent's own screen in the XORR app: its status, daily limit, strategy and safety controls."
                sizes="(min-width: 640px) 260px, 56vw"
                className="absolute right-0 top-0 w-[58%] max-w-[260px] sm:right-[4%]"
              />
              <Art
                src="/art/scenes/agent-thinking.webp"
                size={560}
                sizes="(min-width: 640px) 280px, 52vw"
                className="absolute bottom-[-4%] left-[-6%] z-20 w-[58%] max-w-[290px] drop-shadow-[0_30px_40px_rgba(22,15,51,0.35)]"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
