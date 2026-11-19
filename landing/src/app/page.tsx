import { SmoothScroll } from "@/components/SmoothScroll";
import { AgentSection } from "@/components/home/AgentSection";
import { CrewsSection } from "@/components/home/CrewsSection";
import { Faq, FAQ } from "@/components/home/Faq";
import { FeesBand } from "@/components/home/FeesBand";
import { Hero } from "@/components/home/Hero";
import { IosBeta } from "@/components/home/IosBeta";
import { LimitsSection } from "@/components/home/LimitsSection";
import { MarketsSection } from "@/components/home/MarketsSection";
import { ScreensReel } from "@/components/home/ScreensReel";
import { SecurityBand } from "@/components/home/SecurityBand";
import { StrategiesSection } from "@/components/home/StrategiesSection";
import { VenueWall } from "@/components/home/VenueWall";
import { LiveStrip } from "@/components/live/LiveStrip";
import { SITE_URL } from "@/lib/links";

/** Structured data for search: the product, and the FAQ in the same words the page shows. */
const JSON_LD = [
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "XORR",
    applicationCategory: "FinanceApplication",
    operatingSystem: "Web, iOS",
    url: SITE_URL,
    description:
      "An AI agent that trades tokenized stocks, perps, prediction markets and memecoins on Solana inside limits you sign, with a one-tap kill switch.",
  },
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.text } })),
  },
];

export default function Home() {
  return (
    <main>
      <SmoothScroll />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, "\\u003c") }} />
      <Hero />
      <LiveStrip />
      <AgentSection />
      <LimitsSection />
      <StrategiesSection />
      <CrewsSection />
      <MarketsSection />
      <ScreensReel />
      <VenueWall />
      <SecurityBand />
      <FeesBand />
      <IosBeta />
      <Faq />
    </main>
  );
}
