"use client";
/**
 * Edit profile, `/profile/edit` (2026-11-19): the phone's `app/edit-profile.tsx` as a wide form with a live preview.
 * The name, @handle and bio a person publishes and one of the eight mascots, saved through `PUT /profile`; only what
 * changed is sent, the server's own rules are checked as you type, and a refusal (a taken handle, 409) is shown under the
 * field it is about, in the server's words.
 */
import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { Failure, Skeleton, cx } from "@/components/ui";
import { BackButton, Page, PersonAvatar, Pill, PillLink, WalletMark, rise } from "@/components/social/parts";
import { social } from "@/components/social/api";
import { useAuth } from "@/lib/auth";
import { ApiError, describe } from "@/lib/errors";
import { AVATAR_KEYS, AVATAR_LABELS, LIMITS, cleanHandle, draftFrom, handleProblem, draftProblems, personName, personSub, profileEdit, type Profile, type ProfileDraft } from "@/lib/social";
import { prime, useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";

export default function EditProfilePage() {
  const { address } = useAuth();
  const me = useApi<Profile>("profile:me", () => xorr.profile(), { staleMs: 0 });
  return (
    <Page width={1040}>
      <div className="flex min-h-[52px] items-center gap-2">
        <BackButton fallback="/u/me" />
        <h1 className="text-[20px] font-semibold tracking-[-0.015em]">Edit profile</h1>
      </div>
      {me.error && !me.data ? (
        <Failure error={me.error} onRetry={me.reload} />
      ) : !me.data ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-3 rounded-panel bg-panel p-5">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
          <Skeleton className="h-[300px] rounded-panel" />
        </div>
      ) : (
        <Editor key={me.data.wallet ?? "me"} current={me.data} wallet={me.data.wallet ?? address ?? ""} />
      )}
    </Page>
  );
}

function Editor({ current, wallet }: { current: Profile; wallet: string }) {
  const [draft, setDraft] = useState<ProfileDraft>(() => draftFrom(current));
  const [saving, setSaving] = useState(false);
  const [refusal, setRefusal] = useState<{ field: keyof ProfileDraft | null; text: string } | null>(null);
  const [saved, setSaved] = useState<Profile | null>(null);
  const base = saved ?? current;
  const problems = draftProblems(draft);
  const edit = profileEdit(base, draft);
  const preview = useMemo(() => ({ wallet, displayName: draft.displayName.trim() || null, handle: cleanHandle(draft.handle) || null }), [draft, wallet]);

  // Whether someone else already uses the handle, asked of GET /people as you type (it lists an exact match first).
  const handle = cleanHandle(draft.handle);
  const [asked, setAsked] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setAsked(handle), 350);
    return () => clearTimeout(t);
  }, [handle]);
  const checkable = !!asked && asked === handle && !handleProblem(asked) && asked !== cleanHandle(base.handle ?? "");
  const taken = useApi(checkable ? `social:handle:${asked}` : null, () => social.search(asked), { staleMs: 15_000 });
  const takenBy = checkable ? taken.data?.people.find((p) => p.handle === asked && p.wallet !== wallet) : undefined;
  const handleNote = !checkable ? undefined : taken.loading && !taken.data ? "Checking…" : takenBy ? null : taken.data ? `@${asked} is free` : undefined;
  const canSave = !!edit && Object.keys(problems).length === 0 && !saving && !takenBy;

  // Leaving with unsaved words asks first, as any form that loses typing should.
  useEffect(() => {
    if (!edit) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [edit]);

  const set = <K extends keyof ProfileDraft>(k: K, v: ProfileDraft[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
    if (refusal?.field === k || refusal?.field === null) setRefusal(null);
    setSaved(null);
  };

  async function save() {
    if (!canSave || !edit) return;
    setSaving(true);
    setRefusal(null);
    try {
      const next = await social.save(edit);
      prime("profile:me", next);
      prime(`social:person:${wallet}`, next);
      setSaved(next);
      setDraft(draftFrom(next));
    } catch (e) {
      const body = e instanceof ApiError ? (e.body as { error?: string; issues?: { path?: (string | number)[] }[] } | undefined) : undefined;
      const field: keyof ProfileDraft | null =
        body?.error === "handle_taken" ? "handle" : (body?.issues?.[0]?.path?.[0] as keyof ProfileDraft | undefined) ?? null;
      setRefusal({ field, text: describe(e).detail });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="min-w-0 space-y-4">
        <section {...rise(0, "rounded-panel bg-panel p-4 sm:p-5")}>
          <h2 className="text-[14px] font-semibold">Avatar</h2>
          <p className="mt-0.5 text-[12px] text-mute">Pick a mascot, or keep your wallet’s pattern.</p>
          <div role="radiogroup" aria-label="Avatar" className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5 xl:grid-cols-9">
            <AvatarChoice on={draft.avatar === null} onPick={() => set("avatar", null)} label="Wallet">
              <WalletMark address={wallet || "wallet"} size={64} />
            </AvatarChoice>
            {AVATAR_KEYS.map((k) => (
              <AvatarChoice key={k} on={draft.avatar === k} onPick={() => set("avatar", k)} label={AVATAR_LABELS[k]}>
                <img src={`/art/avatars/${k}.png`} alt="" width={64} height={64} className="h-16 w-16 rounded-full bg-raise object-cover" draggable={false} />
              </AvatarChoice>
            ))}
          </div>
        </section>

        <section {...rise(1, "space-y-4 rounded-panel bg-panel p-4 sm:p-5")}>
          <h2 className="text-[14px] font-semibold">About you</h2>
          <Field label="Name" hint="What people see first." count={[draft.displayName.trim().length, LIMITS.name]} problem={problems.displayName ?? (refusal?.field === "displayName" ? refusal.text : undefined)}>
            {(id, describedBy) => (
              <input
                id={id}
                aria-describedby={describedBy}
                value={draft.displayName}
                maxLength={LIMITS.name + 10}
                autoComplete="nickname"
                placeholder="Your name"
                onChange={(e) => set("displayName", e.target.value)}
                className="h-11 w-full rounded-[12px] border border-line-strong bg-bg px-3 text-[14px] outline-none transition-colors placeholder:text-faint focus:border-lavender"
              />
            )}
          </Field>
          <Field label="Handle" hint="3 to 20 letters, numbers or _. People find you by it." count={[cleanHandle(draft.handle).length, LIMITS.handleMax]} problem={problems.handle ?? (takenBy ? `@${asked} is already taken.` : undefined) ?? (refusal?.field === "handle" ? refusal.text : undefined)} note={handleNote ?? undefined}>
            {(id, describedBy) => (
              <div className="flex h-11 items-center rounded-[12px] border border-line-strong bg-bg focus-within:border-lavender">
                <span className="pl-3 text-[14px] text-mute">@</span>
                <input
                  id={id}
                  aria-describedby={describedBy}
                  value={draft.handle.replace(/^@/, "")}
                  maxLength={30}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="handle"
                  onChange={(e) => set("handle", e.target.value.toLowerCase())}
                  className="h-full min-w-0 flex-1 bg-transparent pl-0.5 pr-3 text-[14px] outline-none placeholder:text-faint"
                />
              </div>
            )}
          </Field>
          <Field label="Bio" hint="One line about how you trade." count={[draft.bio.trim().length, LIMITS.bio]} problem={problems.bio ?? (refusal?.field === "bio" ? refusal.text : undefined)}>
            {(id, describedBy) => (
              <textarea
                id={id}
                aria-describedby={describedBy}
                value={draft.bio}
                rows={4}
                placeholder="Momentum on majors, small size, always with a stop."
                onChange={(e) => set("bio", e.target.value)}
                className="w-full resize-none rounded-[12px] border border-line-strong bg-bg px-3 py-2.5 text-[14px] leading-relaxed outline-none transition-colors placeholder:text-faint focus:border-lavender"
              />
            )}
          </Field>
        </section>

        {refusal && refusal.field === null ? (
          <p role="alert" className="rounded-[12px] bg-down/10 px-3 py-2.5 text-[12px] text-down">
            {refusal.text}
          </p>
        ) : null}

        <div className="sticky bottom-[34px] z-20 -mx-1 flex flex-wrap items-center gap-3 bg-bg/95 px-1 py-3 backdrop-blur">
          <Pill type="submit" disabled={!canSave} className="min-w-[132px]">
            {saving ? "Saving…" : "Save changes"}
          </Pill>
          <Pill kind="ghost" disabled={!edit || saving} onClick={() => setDraft(draftFrom(base))}>
            Discard
          </Pill>
          <span aria-live="polite" className="text-[12px]">
            {saved && !edit ? (
              <span className="inline-flex items-center gap-1.5 text-ink-2">
                <Icon name="check" size={14} className="text-ink" /> Saved.{" "}
                <Link href={`/u/${wallet}`} className="text-ink hover:underline">
                  View your profile
                </Link>
              </span>
            ) : edit ? (
              <span className="text-mute">Unsaved changes</span>
            ) : (
              <span className="text-faint">Nothing to save</span>
            )}
          </span>
        </div>
      </div>

      {/* The preview: the profile header as people will see it. */}
      <aside {...rise(2, "min-w-0 lg:sticky lg:top-[68px] lg:self-start")}>
        <div className="overflow-hidden rounded-panel bg-panel">
          <div className="relative h-[104px] bg-raise">
            <img src="/art/scenes/profile-banner.png" alt="" className="absolute inset-0 m-auto h-[90%] w-[90%] object-contain" draggable={false} />
          </div>
          <div className="px-4 pb-4">
            <div className="relative z-10 -mt-9 flex items-end justify-between">
              <span key={draft.avatar ?? "wallet"} className="sx-pop inline-flex rounded-full">
                <PersonAvatar wallet={wallet || "wallet"} avatar={draft.avatar} size={76} ring={4} />
              </span>
              <span className="text-[11px] text-faint">Preview</span>
            </div>
            <div className="mt-2 truncate text-[17px] font-semibold">{personName(preview, wallet)}</div>
            <div className="num truncate text-[12px] text-mute">{personSub(preview, wallet)}</div>
            <p className={cx("mt-2 whitespace-pre-line break-words text-[13px] leading-relaxed", draft.bio.trim() ? "text-ink-2" : "text-faint")}>{draft.bio.trim() || "Your bio shows here."}</p>
          </div>
        </div>
        <PillLink href={`/u/${wallet}`} kind="grey" className="mt-3 w-full">
          Open your profile
        </PillLink>
        <p className="mt-3 px-1 text-[11px] leading-relaxed text-faint">Anyone on XORR can see these. Nothing else about you is shown.</p>
      </aside>
    </form>
  );
}

function AvatarChoice({ on, onPick, label, children }: { on: boolean; onPick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={label}
      onClick={onPick}
      className={cx(
        "sx-press group flex flex-col items-center gap-1.5 rounded-[14px] px-1 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender/60",
        on ? "bg-select" : "hover:bg-white/[0.04]",
      )}
    >
      <span className={cx("relative inline-flex rounded-full transition-shadow", on ? "shadow-[0_0_0_2px_var(--color-ink)]" : "shadow-[0_0_0_1px_var(--color-line-strong)]")}>
        {children}
        {on && (
          <span className="sx-pop absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-btn text-btn-ink shadow-[0_0_0_2px_var(--color-panel)]">
            <Icon name="check" size={12} strokeWidth={2.4} />
          </span>
        )}
      </span>
      <span className={cx("text-[11px]", on ? "font-medium text-ink" : "text-mute group-hover:text-ink-2")}>{label}</span>
    </button>
  );
}

function Field({ label, hint, count, problem, note, children }: { label: string; hint: string; count: [number, number]; problem?: string; note?: string; children: (id: string, describedBy: string) => React.ReactNode }) {
  const id = useId();
  const over = count[0] > count[1];
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-[13px] font-medium">
          {label}
        </label>
        <span className={cx("num text-[11px]", over ? "text-down" : "text-faint")}>
          {count[0]}/{count[1]}
        </span>
      </div>
      {children(id, `${id}-note`)}
      <p id={`${id}-note`} className={cx("mt-1.5 text-[12px]", problem ? "text-down" : "text-faint")} role={problem ? "alert" : undefined}>
        {problem ?? (note ? (
          <span className="inline-flex items-center gap-1 text-ink-2">
            {note.endsWith("free") && <Icon name="check" size={12} className="text-ink" />}
            {note}
          </span>
        ) : hint)}
      </p>
    </div>
  );
}
