"use client";
/**
 * Phone-width browsers first see the app download page.
 *
 * Nick: on a phone the web page should say "install it", the way fomo.family does: its phone view swaps the web app for
 * "Get the app" and sends people to the stores. XORR's phone app is going to Google Play and the Solana dApp Store
 * (Seeker). Until a listing is live its badge says "Coming soon" and links nowhere; set NEXT_PUBLIC_PLAY_STORE_URL or
 * NEXT_PUBLIC_DAPP_STORE_URL and that badge becomes a real "Get it on" link.
 *
 * People can also continue to the web terminal for this browser session.
 */
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Wordmark, cx } from "./ui";

/** Under this width the browser is a phone: the web terminal's layouts start at a tablet. */
const PHONE = "(max-width: 767px)";

/** Routes that stay themselves on a phone: standalone public pages, not the terminal. */
const OPEN_ON_PHONES = ["/luck"];

const PLAY_URL = process.env.NEXT_PUBLIC_PLAY_STORE_URL || "";
const DAPP_URL = process.env.NEXT_PUBLIC_DAPP_STORE_URL || "";

const BROWSER_SESSION = "xorr.mobile.terminal";
let continuedInTab = false;

function continueInBrowser() {
  continuedInTab = true;
  try { sessionStorage.setItem(BROWSER_SESSION, "1"); } catch { /* Tab state still works. */ }
  window.dispatchEvent(new Event(BROWSER_SESSION));
}

function showDownloadPage() {
  if (!window.matchMedia(PHONE).matches || continuedInTab) return false;
  try { return sessionStorage.getItem(BROWSER_SESSION) !== "1"; } catch { return true; }
}

function subscribe(onChange: () => void) {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", onChange);
  window.addEventListener(BROWSER_SESSION, onChange);
  return () => {
    query.removeEventListener("change", onChange);
    window.removeEventListener(BROWSER_SESSION, onChange);
  };
}

/**
 * The server cannot know the width, so its render carries both and CSS shows the right one (no flash); once the
 * browser has answered, only that one stays mounted.
 */
export function MobileGate({ children }: { children: ReactNode }) {
  const path = usePathname();
  const phone = useSyncExternalStore<boolean | null>(
    subscribe,
    showDownloadPage,
    () => null,
  );
  // Public pages people open from a shared link on their phone (the luck check) are pages, not the terminal.
  if (OPEN_ON_PHONES.some((p) => path === p || path?.startsWith(`${p}/`))) return <>{children}</>;
  if (phone === true) return <GetTheApp />;
  if (phone === false) return <>{children}</>;
  return (
    <>
      <div className="max-md:hidden">{children}</div>
      <div className="md:hidden">
        <GetTheApp />
      </div>
    </>
  );
}

/** The Google Play mark (Simple Icons, CC0), drawn in the badge's ink. */
function PlayMark() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden fill="currentColor">
      <path d="M22.018 13.298l-3.919 2.218-3.515-3.493 3.543-3.521 3.891 2.202a1.49 1.49 0 0 1 0 2.594zM1.337.924a1.486 1.486 0 0 0-.112.568v21.017c0 .217.045.419.124.6l11.155-11.087L1.337.924zm12.207 10.065l3.258-3.238L3.45.195a1.466 1.466 0 0 0-.946-.179l11.04 10.973zm0 2.067l-11 10.933c.298.036.612-.016.906-.183l13.324-7.54-3.23-3.21z" />
    </svg>
  );
}

/** The Solana mark (Simple Icons, CC0), for Solana Mobile's dApp Store. */
function SolanaMark() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden fill="currentColor">
      <path d="m23.8764 18.0313-3.962 4.1393a.9201.9201 0 0 1-.306.2106.9407.9407 0 0 1-.367.0742H.4599a.4689.4689 0 0 1-.2522-.0733.4513.4513 0 0 1-.1696-.1962.4375.4375 0 0 1-.0314-.2545.4438.4438 0 0 1 .117-.2298l3.9649-4.1393a.92.92 0 0 1 .3052-.2102.9407.9407 0 0 1 .3658-.0746H23.54a.4692.4692 0 0 1 .2523.0734.4531.4531 0 0 1 .1697.196.438.438 0 0 1 .0313.2547.4442.4442 0 0 1-.1169.2297zm-3.962-8.3355a.9202.9202 0 0 0-.306-.2106.941.941 0 0 0-.367-.0742H.4599a.4687.4687 0 0 0-.2522.0734.4513.4513 0 0 0-.1696.1961.4376.4376 0 0 0-.0314.2546.444.444 0 0 0 .117.2297l3.9649 4.1394a.9204.9204 0 0 0 .3052.2102c.1154.049.24.0744.3658.0746H23.54a.469.469 0 0 0 .2523-.0734.453.453 0 0 0 .1697-.1961.4382.4382 0 0 0 .0313-.2546.4444.4444 0 0 0-.1169-.2297zM.46 6.7225h18.7815a.9411.9411 0 0 0 .367-.0742.9202.9202 0 0 0 .306-.2106l3.962-4.1394a.4442.4442 0 0 0 .117-.2297.4378.4378 0 0 0-.0314-.2546.453.453 0 0 0-.1697-.196.469.469 0 0 0-.2523-.0734H4.7596a.941.941 0 0 0-.3658.0745.9203.9203 0 0 0-.3052.2102L.1246 5.9687a.4438.4438 0 0 0-.1169.2295.4375.4375 0 0 0 .0312.2544.4512.4512 0 0 0 .1692.196.4689.4689 0 0 0 .2518.0739z" />
    </svg>
  );
}

/** One store: a live listing is a white "Get it on" pill; a listing still on its way is a quiet "Coming soon" one. */
function StoreBadge({ store, href, mark }: { store: string; href: string; mark: ReactNode }) {
  const live = Boolean(href);
  const body = (
    <>
      <span className="grid size-6 place-items-center">{mark}</span>
      <span className="flex min-w-0 flex-col items-start text-left leading-none">
        <span className={cx("text-[11px] font-medium", live ? "text-black/60" : "text-mute")}>
          {live ? "Get it on" : "Coming soon to"}
        </span>
        <span className="mt-1 truncate text-[17px] font-semibold tracking-[-0.01em]">{store}</span>
      </span>
    </>
  );
  const shape = "flex h-16 w-full items-center gap-3.5 rounded-[20px] px-5";
  return live ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cx(shape, "press bg-btn text-btn-ink")}>
      {body}
    </a>
  ) : (
    <div role="group" aria-label={`${store}: coming soon`} className={cx(shape, "bg-[#131316] text-ink")}>
      {body}
    </div>
  );
}

export function GetTheApp() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };
  return (
    <main
      className="relative flex min-h-[100dvh] flex-col overflow-hidden bg-bg px-5"
      style={{ paddingTop: "max(env(safe-area-inset-top), 16px)", paddingBottom: "max(env(safe-area-inset-bottom), 20px)" }}
    >
      {/* A soft lavender light behind the phone, the page's one wash of colour. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[70dvh]"
        style={{ background: "radial-gradient(55% 45% at 50% 42%, rgb(171 159 242 / 0.16), transparent 70%)" }}
      />
      <header className="relative flex h-12 items-center">
        <Wordmark height={18} />
      </header>

      <div className="relative flex flex-1 flex-col items-center justify-center pt-2">
        <img
          src="/art/scenes/l-phone.png"
          alt="The XORR app on a phone"
          width={853}
          height={1280}
          className="float pop-in h-auto w-[min(52vw,220px,30dvh)] select-none"
          draggable={false}
        />
        <h1 className="rise-in mt-6 text-center text-[32px] font-semibold leading-[1.1] tracking-[-0.03em] text-ink">
          Get the XORR app
        </h1>
        <p className="rise-in mt-3 max-w-[300px] text-balance text-center text-[15px] leading-[1.45] text-mute" style={{ ["--i" as string]: 1 }}>
          A bot that trades while you get on with your life.
        </p>
      </div>

      <div className="relative mx-auto mt-8 flex w-full max-w-[420px] flex-col gap-3">
        <StoreBadge store="Google Play" href={PLAY_URL} mark={<PlayMark />} />
        <StoreBadge store="Solana dApp Store" href={DAPP_URL} mark={<SolanaMark />} />
        <button type="button" onClick={continueInBrowser}
          className="press min-h-11 rounded-full bg-panel px-4 text-sm font-semibold text-ink">Continue in browser</button>
        <div className="mt-3 flex items-center justify-center gap-2 text-[13px] text-mute">
          <span>On a computer? Trade on the web.</span>
          <button
            type="button"
            onClick={copy}
            className="press -my-2 min-h-11 rounded-full px-2 font-semibold text-ink"
            aria-live="polite"
          >
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      </div>
    </main>
  );
}
