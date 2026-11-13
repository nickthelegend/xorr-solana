import type { ReactNode } from "react";
import { appUrl } from "@/lib/links";

type AppLinkProps = {
  /** A path inside the web app, such as `/beta`. Empty for the app's front door. */
  path?: string;
  children: ReactNode;
  className?: string;
  /** Shown in place of the children when the app's address is not configured. */
  missingLabel?: ReactNode;
};

/**
 * A link into the hosted web app. Without `NEXT_PUBLIC_APP_URL` there is nowhere true to send anyone, so it renders a
 * visibly disabled control that says setup is required, never a guessed address.
 */
export function AppLink({ path = "", children, className = "", missingLabel = "Web app: setup required" }: AppLinkProps) {
  const href = appUrl(path);
  if (href) {
    return (
      <a href={href} className={className}>
        {children}
      </a>
    );
  }
  return (
    <span
      role="link"
      aria-disabled="true"
      title="Set NEXT_PUBLIC_APP_URL to link the web app"
      className={`${className} pointer-events-none cursor-not-allowed opacity-50 saturate-0`}
    >
      {missingLabel}
    </span>
  );
}
