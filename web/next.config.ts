import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // This app lives inside the Expo repo, which has its own lockfile; root the build here so it never walks the Expo app.
  turbopack: {
    root: path.resolve(__dirname),
  },
  outputFileTracingRoot: path.resolve(__dirname),
  webpack(config) {
    // Optional server-side loggers and storage that Privy's WalletConnect dependencies probe for; the browser build has
    // no use for them, and leaving them unresolved fails the build.
    config.externals = [...(config.externals ?? []), "pino-pretty", "lokijs", "encoding"];
    return config;
  },
};

export default nextConfig;
