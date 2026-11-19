import type { ReactNode } from "react";

/** Re-mounted on every navigation, so each page fades in (globals.css `.page-in`). */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="page-in">{children}</div>;
}
