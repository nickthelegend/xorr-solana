import Image from "next/image";
import { Art } from "@/components/ui/Art";
import { Phone } from "@/components/ui/Phone";
import { SectionHead } from "@/components/ui/SectionHead";

const AVATARS = ["beanie", "cap", "crown", "headphones", "scarf", "shades", "visor", "classic"];
const CRESTS = ["bolt", "crown", "diamond", "flame", "moon", "star", "wave", "leaf"];

/** 04: crews. Facts from server/src/routes/crews.ts (the route's own description of what a crew is and is not). */
export function CrewsSection() {
  return (
    <section id="crews" aria-labelledby="crews-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-24 sm:px-6 lg:px-8 lg:pt-32">
      <div className="overflow-hidden rounded-[40px] bg-panel">
        <div className="grid items-center gap-10 p-6 sm:p-10 lg:grid-cols-[1fr_0.9fr] lg:gap-6 lg:p-14">
          <div>
            <SectionHead index="04" label="Crews" id="crews-title" title={<>Trade with your crew. Copy the calls.</>}>
              A crew is a group chat with roles. The owner and its callers post trade calls, everyone talks, and copying a call
              is one tap, sent from your own wallet.
            </SectionHead>
            <ul className="mt-8 grid gap-3 text-[15px] leading-[1.6] text-ink/65">
              <li className="flex gap-3">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                Crews are public or invite-only; an invite code brings a friend straight in.
              </li>
              <li className="flex gap-3">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                A copy records the signature of the trade you sent. Nothing in a crew holds or moves anyone&apos;s money.
              </li>
              <li className="flex gap-3">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                The leaderboard counts calls and copies, never a profit the server can&apos;t check.
              </li>
            </ul>
            <div className="mt-8 flex items-center">
              <ul className="flex -space-x-3" aria-label="Crew avatars from the app">
                {AVATARS.map((a) => (
                  <li key={a}>
                    <Image src={`/art/avatars/${a}.webp`} alt="" width={160} height={160} className="size-12 rounded-full ring-4 ring-panel" />
                  </li>
                ))}
              </ul>
            </div>
            <ul className="mt-6 flex flex-wrap gap-2" aria-label="Crew crests from the app">
              {CRESTS.map((c, i) => (
                <li key={c}>
                  <Art src={`/art/crests/${c}.webp`} size={192} sizes="44px" className="w-11" delay={i * 0.35} />
                </li>
              ))}
            </ul>
          </div>

          <div className="relative flex min-h-[460px] items-end justify-start lg:pl-[4%]">
            <div aria-hidden className="absolute left-1/2 top-1/2 size-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/20 blur-[90px]" />
            <Art src="/art/scenes/crew.webp" size={720} sizes="(min-width: 1024px) 280px, 46vw" className="absolute bottom-[8%] right-[-4%] z-20 w-[46%] max-w-[270px]" drift="slow" />
            <Phone
              src="/screens/11-crew.webp"
              alt="A crew in the XORR app: a pinned long SOL call, members chatting, and a caller's call card with entry, now and size, and a Copy button."
              sizes="(min-width: 1024px) 280px, 60vw"
              className="relative z-10 w-[62%] max-w-[290px]"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
