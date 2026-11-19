import { Art } from "@/components/ui/Art";
import { OpenXorr } from "@/components/ui/Button";
import { Phone } from "@/components/ui/Phone";
import { Waitlist } from "@/components/waitlist/Waitlist";

/**
 * "Get the iOS beta", answered honestly: the iPhone app is in a private TestFlight beta with no public link, so the way
 * in is the waitlist (src/app/api/waitlist), and the web app works today.
 */
export function IosBeta() {
  return (
    <section id="ios-beta" aria-labelledby="ios-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-28 sm:px-6 lg:px-8 lg:pt-40">
      <div className="relative overflow-hidden rounded-[40px] bg-accent">
        <div aria-hidden className="absolute -left-20 -top-32 size-[420px] rounded-full bg-white/30 blur-[100px]" />
        <div className="relative grid items-center gap-6 p-6 sm:p-10 lg:grid-cols-[1.1fr_0.9fr] lg:p-14">
          <div>
            <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-accent-ink/60">iPhone beta</p>
            <h2 id="ios-title" className="mt-3 max-w-[16ch] text-balance text-[clamp(2.2rem,5vw,4rem)] font-semibold leading-[0.98] tracking-[-0.05em] text-accent-ink">
              XORR for iPhone is in private beta.
            </h2>
            <p className="mt-5 max-w-xl text-pretty text-[16.5px] leading-[1.6] text-accent-ink/75">
              The TestFlight beta is invite-only, so there is no public link to share. Leave your email to hold a place in
              line, and every friend who joins with your link moves you up. The web app is open today.
            </p>
            <div className="mt-8 rounded-[28px] bg-black p-4 sm:p-6">
              <Waitlist />
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <OpenXorr label="Use XORR on the web now" className="!bg-accent-ink !text-ink hover:!bg-black" />
            </div>
          </div>
          <div className="relative flex min-h-[420px] items-end justify-center lg:min-h-[560px]">
            <Art src="/art/scenes/onb-copy.webp" size={720} sizes="240px" className="absolute left-0 top-[4%] z-20 w-[42%] max-w-[240px]" drift="slow" />
            <Phone
              src="/screens/01-home.webp"
              alt="The XORR iPhone app's Home tab: the balance card with Add money and Trade, and popular stocks to start with."
              sizes="(min-width: 1024px) 280px, 60vw"
              className="relative z-10 -mb-32 w-[60%] max-w-[280px] lg:-mb-40"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
