import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Luck check · XORR",
  description: "Is your backtest skill or luck? The Deflated Sharpe Ratio for any strategy, from any platform. Free.",
  openGraph: {
    title: "Skill or luck? · XORR luck check",
    description: "Discount any backtest's Sharpe by how many variants were tried. Free, no sign-in.",
  },
};

export default function LuckLayout({ children }: { children: React.ReactNode }) {
  return children;
}
