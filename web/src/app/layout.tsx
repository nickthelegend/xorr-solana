import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { AuthProvider } from "@/lib/auth";
import { MobileGate } from "@/components/GetTheApp";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "XORR",
  description: "Trade memes, tokenized stocks, perps and predictions from one Solana wallet.",
};

export const viewport: Viewport = { themeColor: "#000000", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        <AuthProvider>
          {/* A phone-width browser gets "Get the app" instead of the web terminal (components/GetTheApp.tsx). */}
          <MobileGate>{children}</MobileGate>
        </AuthProvider>
      </body>
    </html>
  );
}
