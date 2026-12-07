import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Docker builds (Dockerfile sets XORR_NEXT_STANDALONE=1) emit a self-contained server; Vercel and `next dev` do not.
  ...(process.env.XORR_NEXT_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  // This app lives inside the Expo repo, which has its own lockfile; root the build here so it never walks the Expo app.
  turbopack: {
    root: path.resolve(__dirname),
  },
  outputFileTracingRoot: path.resolve(__dirname),
  webpack(config) {
    // Optional server-side loggers and storage that Privy's WalletConnect dependencies probe for; the browser build has
    // no use for them, and leaving them unresolved fails the build.
    config.externals = [...(config.externals ?? []), "pino-pretty", "lokijs", "encoding"];
    // Privy's optional Farcaster mini-app connector, and Stripe's card SDK that only Privy's fiat on-ramp screen loads (an
    // optional peer a clean install leaves out); this app offers neither Farcaster sign-in nor card on-ramps.
    config.resolve.alias = { ...config.resolve.alias, "@farcaster/mini-app-solana": false, "@stripe/stripe-js": false };
    return config;
  },
};

export default nextConfig;
