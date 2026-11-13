import type { Metadata, Viewport } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import "lenis/dist/lenis.css";
import "./globals.css";
import { SITE_URL } from "@/lib/links";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const description =
  "AI agents that trade tokenized US stocks and perps on Solana for you — each from its own wallet, inside rules you set and an on-chain permission you revoke in one tap. Non-custodial.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "xorr — A bot that trades while you get on with your life",
  description,
  openGraph: {
    title: "xorr",
    description,
    url: SITE_URL,
    siteName: "xorr",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "xorr",
    description,
  },
};

export const viewport: Viewport = {
  themeColor: "#030304",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${jakarta.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
