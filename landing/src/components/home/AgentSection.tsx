import { Art } from "@/components/ui/Art";
import { Phone } from "@/components/ui/Phone";
import { SectionHead } from "@/components/ui/SectionHead";
import { Feature } from "@/components/home/Feature";

/** 01: the agent, the product's first promise. Facts from README.md "What it does" and docs/v2/STRATEGY-MARKET.md. */
export function AgentSection() {
  return (
    <section id="agent" aria-labelledby="agent-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-28 sm:px-6 lg:px-8 lg:pt-40">
      <div className="grid items-center gap-14 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
        <div>
          <SectionHead index="01" label="The agent" id="agent-title" title={<>Hire an agent. Get your nights back.</>}>
            Tokenized stocks, perps and memes trade around the clock on Solana; you can&apos;t watch them all night. XORR&apos;s
            agent can. It takes a trade when its setup appears and tells you why in plain words.
          </SectionHead>
          <ul className="mt-10 grid gap-3 sm:grid-cols-2">
            <Feature icon="/art/icons/pulse.png" title="It watches, then acts">
              When a setup appears it buys through Jupiter and arms a stop-loss and a take-profit that sell while you sleep.
            </Feature>
            <Feature icon="/art/icons/chat.png" title="It explains itself">
              Every trade and every refusal lands in Activity with its reason. Ask it to look now: it trades and shows the
              receipt, or says why it took nothing.
            </Feature>
            <Feature icon="/art/icons/clock.png" title="It keeps a pace">
              One entry per stock per day, a quarter of the grant per stock, and a wait between entries (90 minutes on
              Balanced).
            </Feature>
            <Feature icon="/art/icons/key.png" title="Leverage waits for you">
              Perps orders are signed by your wallet on every venue, so on perps the agent proposes the trade and you
              approve it.
            </Feature>
          </ul>
        </div>

        <div className="relative mx-auto w-full max-w-[560px]">
          <div className="relative overflow-hidden rounded-[40px] bg-accent px-6 pt-8 sm:px-10 sm:pt-10">
            <div aria-hidden className="absolute -right-24 -top-24 size-72 rounded-full bg-white/25 blur-3xl" />
            <p className="relative text-[13px] font-semibold uppercase tracking-[0.14em] text-accent-ink/60">XORR Agent</p>
            <p className="relative mt-2 max-w-[15ch] text-[clamp(1.6rem,3vw,2.2rem)] font-semibold leading-[1.05] tracking-[-0.04em] text-accent-ink">
              Chat with it. Give it a strategy. Set its limits.
            </p>
            <div className="relative mt-6 h-[380px] sm:h-[440px]">
              <Phone
                src="/screens/07-agent-home.webp"
                alt="The agent's own screen in the XORR app: paused status, daily limit and spent today, its strategy, and the Safety panel with the trading permission."
                sizes="(min-width: 640px) 260px, 56vw"
                className="absolute right-0 top-0 w-[58%] max-w-[260px] sm:right-[4%]"
              />
              <Art
                src="/art/scenes/new-agent.webp"
                size={720}
                sizes="(min-width: 640px) 280px, 52vw"
                className="absolute bottom-[-4%] left-[-6%] z-20 w-[58%] max-w-[290px] drop-shadow-[0_30px_40px_rgba(22,15,51,0.35)]"
              />
            </div>
          </div>
          <p className="mt-4 text-center text-[13px] text-ink/45">The agent&apos;s screen in the iOS app: status, daily limit, strategy and safety.</p>
        </div>
      </div>
    </section>
  );
}
