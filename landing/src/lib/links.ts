/**
 * Where the site points. Hosts come from the environment, never from this file: a preview deployment must not send
 * people to production, and a deployment that forgot the variable must not send them anywhere.
 *
 * `NEXT_PUBLIC_*` values are inlined at build time, so each is read by its literal name.
 */

/** An absolute http(s) URL without its trailing slash, or null when the value is missing or is not one. */
function cleanUrl(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/** Where the web app runs on this machine (`web/`, `npm run dev -- -p 8736`), used only outside production builds. */
const LOCAL_APP_URL = "http://localhost:8736";

/**
 * The hosted XORR web app (`NEXT_PUBLIC_APP_URL`). In development it falls back to the local web app on port 8736. A
 * production build without the variable gets null, and every "Open XORR" control then renders a disabled "Setup
 * required" state instead of a guessed link (see `components/AppLink.tsx`).
 */
export const APP_URL: string | null =
  cleanUrl(process.env.NEXT_PUBLIC_APP_URL) ?? (process.env.NODE_ENV === "production" ? null : LOCAL_APP_URL);

/** A path inside the web app (`/beta`, `/legal/terms`), or null when the app's address is not configured. */
export function appUrl(path = ""): string | null {
  if (!APP_URL) return null;
  return path ? `${APP_URL}${path.startsWith("/") ? path : `/${path}`}` : APP_URL;
}

/**
 * This site's own canonical address, for metadata and waitlist share links (`NEXT_PUBLIC_SITE_URL`). Falls back to
 * xorr.finance, the domain this site is served from.
 */
export const SITE_URL: string = cleanUrl(process.env.NEXT_PUBLIC_SITE_URL) ?? "https://xorr.finance";

export const GITHUB_URL = "https://github.com/nickthelegend/xorr-solana";

/**
 * Applications go to Telegram (2026-10-24): t.me/<username>?text= opens a chat with the message started, and no phone
 * number appears anywhere on the site.
 */
export const HIRING_TELEGRAM = "nickthelegend88";
