// MIT · Copyright (c) 2026 Nivesh Gajengi
/** A shared Radar card (2026-12-07): the card image (its og:image too), a link into Radar on that token, a download. */
import type { Metadata } from "next";
import Link from "next/link";
import { cardData } from "./card-data";

type Props = { params: Promise<{ mint: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { mint } = await params;
  const got = await cardData(mint);
  const title = "error" in got ? "XORR Radar" : `${got.d.row.symbol} on XORR Radar: ${got.d.row.score}/100, ${got.d.row.verdict}`;
  const description = "error" in got ? got.error : `${got.d.row.pitch.line} Data provided by CoinGecko.`;
  const image = { url: `/radar/card/${mint}/image`, width: 1200, height: 630, alt: title };
  return {
    title,
    description,
    openGraph: { title, description, images: [image], type: "website" },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

export default async function RadarCardPage({ params }: Props) {
  const { mint } = await params;
  const got = await cardData(mint);
  const symbol = "error" in got ? "Token" : got.d.row.symbol;
  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-4 px-4 pb-24 pt-6 sm:px-5">
      <img src={`/radar/card/${mint}/image`} alt={`${symbol} on XORR Radar`} width={1200} height={630} className="h-auto w-full rounded-panel border border-line" />
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/radar?t=${mint}`} className="press inline-flex h-10 items-center rounded-full bg-btn px-4 text-[13px] font-semibold text-btn-ink hover:brightness-110">
          Open {symbol} in Radar
        </Link>
        <a href={`/radar/card/${mint}/image`} download={`xorr-radar-${symbol.toLowerCase()}.png`} className="press inline-flex h-10 items-center rounded-full bg-raise px-4 text-[13px] font-semibold text-ink-2 hover:text-ink">
          Download
        </a>
      </div>
      {"error" in got && <p className="text-[12px] text-warn">{got.error}</p>}
    </div>
  );
}
