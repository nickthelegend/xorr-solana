"use client";
/** Start a club, or join one with the code its owner shared (2026-11-21): `POST /crews` and `POST /crews/redeem`. */
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Button, cx } from "@/components/ui";
import { handleFrom } from "@/lib/crew";
import { describe } from "@/lib/errors";
import type { CrewDetail } from "@/lib/types";
import { xorr } from "@/lib/xorr";

export function NewClub({ start = "create", onDone, onClose }: { start?: "join" | "create"; onDone: (d: CrewDetail) => void; onClose: () => void }) {
  const [mode, setMode] = useState<"join" | "create">(start);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [privacy, setPrivacy] = useState<"public" | "invite">("public");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setProblem(null);
    try {
      const d =
        mode === "join"
          ? await xorr.redeemCrew(code.trim().toLowerCase())
          : await xorr.createCrew({ name: name.trim(), handle: handleFrom(name), about: about.trim() || undefined, privacy });
      onDone(d);
    } catch (e) {
      setProblem(describe(e).detail);
    } finally {
      setBusy(false);
    }
  }

  const field = "h-11 w-full rounded-[12px] bg-white/[0.06] px-3.5 text-[14px] outline-none placeholder:text-faint focus:bg-white/[0.09]";
  return (
    <div className="fade-in fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4" onMouseDown={onClose}>
      <form
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="pop-in w-full max-w-[400px] space-y-3 rounded-[20px] bg-panel p-5 shadow-[0_24px_60px_rgba(0,0,0,0.6)]"
      >
        <div className="flex items-center justify-between">
          <span className="grid grid-cols-2 gap-1 rounded-full bg-white/[0.05] p-1">
            {(["create", "join"] as const).map((m) => (
              <button key={m} type="button" onClick={() => setMode(m)} className={cx("h-8 rounded-full px-3.5 text-[13px] font-semibold transition-colors", mode === m ? "bg-white/[0.12] text-ink" : "text-mute hover:text-ink")}>
                {m === "create" ? "New club" : "Join with a code"}
              </button>
            ))}
          </span>
          <button type="button" aria-label="Close" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-full text-mute hover:bg-white/5 hover:text-ink">
            <Icon name="close" size={16} />
          </button>
        </div>
        {mode === "join" ? (
          <input autoFocus value={code} onChange={(e) => setCode(e.target.value.trim().slice(0, 10))} placeholder="Invite code" className={cx(field, "num tracking-wider")} />
        ) : (
          <>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value.slice(0, 32))} placeholder="Club name" className={field} />
            {name && <p className="text-[12px] text-faint">@{handleFrom(name) || "…"}</p>}
            <textarea value={about} onChange={(e) => setAbout(e.target.value.slice(0, 140))} placeholder="What the club trades (optional)" rows={2} className={cx(field, "h-auto resize-none py-2.5")} />
            <span className="grid grid-cols-2 gap-1 rounded-full bg-white/[0.05] p-1">
              {(["public", "invite"] as const).map((p) => (
                <button key={p} type="button" onClick={() => setPrivacy(p)} className={cx("h-8 rounded-full text-[13px] font-medium transition-colors", privacy === p ? "bg-white/[0.12] text-ink" : "text-mute hover:text-ink")}>
                  {p === "public" ? "Public" : "Invite only"}
                </button>
              ))}
            </span>
          </>
        )}
        {problem && <p className="text-[12.5px] text-down">{problem}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={busy || (mode === "join" ? code.trim().length !== 10 : handleFrom(name).length < 3)}>
          {busy ? "Working…" : mode === "join" ? "Join club" : "Create club"}
        </Button>
      </form>
    </div>
  );
}
