import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "lenis/dist/lenis.css";
import "./globals.css";
import { Footer } from "@/components/site/Footer";
import { Nav } from "@/components/site/Nav";
import { ScrollFX } from "@/components/motion/ScrollFX";
import { SITE_URL } from "@/lib/links";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const title = "XORR: an AI agent that trades inside your limits";
const description =
  "XORR's AI agent trades tokenized stocks, perps, prediction markets and memecoins on Solana for you, inside limits you sign: a daily cap, a run time and the USDC it may use, with a one-tap kill switch. Copy strategies with honest luck scores and proofs on Solana.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: title, template: "%s · XORR" },
  description,
  applicationName: "XORR",
  alternates: { canonical: "/" },
  keywords: ["Solana", "AI trading agent", "copy trading", "tokenized stocks", "xStocks", "perps", "prediction markets", "memecoins"],
  openGraph: {
    title,
    description,
    url: SITE_URL,
    siteName: "XORR",
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
  },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} antialiased`} suppressHydrationWarning>
      <head>
        {/* Marks that script runs, before first paint, so scroll reveals may start hidden (globals.css "Motion"). */}
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
      </head>
      <body>
        <ScrollFX />
        <a
          href="#main"
          className="sr-only z-[100] rounded-full bg-accent px-4 py-2 font-semibold text-accent-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          Skip to content
        </a>
        <Nav />
        <div id="main">{children}</div>
        <Footer />
      </body>
    </html>
  );
}
