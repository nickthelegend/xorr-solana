/** Build-time configuration, read by name. Each is inlined by Next at build time. */
import { devAuthAllowed } from "./token";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");
export const PRIVY_APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? "";
export const PRIVY_CLIENT_ID = process.env.NEXT_PUBLIC_PRIVY_CLIENT_ID ?? "";
export const SOLANA_RPC = process.env.NEXT_PUBLIC_SOLANA_RPC ?? "";
export const DEV_AUTH = devAuthAllowed({
  flag: process.env.NEXT_PUBLIC_XORR_DEV_AUTH,
  nodeEnv: process.env.NODE_ENV,
  localBuild: process.env.NEXT_PUBLIC_XORR_DEV_AUTH_LOCAL_BUILD,
  apiUrl: process.env.NEXT_PUBLIC_API_URL,
});
