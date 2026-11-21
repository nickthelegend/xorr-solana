/**
 * The chat routes the web's `xorr` client does not carry yet (2026-11-21), each an existing server route in
 * `server/src/routes/crews.ts` and `social.ts`: a room's read with its reactions cursor, posting words or a sticker,
 * reacting, leaving a club, joining with a link's code, searching public clubs, recording a copy after its fill, a
 * direct conversation with its stickers, replies and reactions, and reading a club's whole history for its record.
 */
import { api } from "@/lib/api";
import type { CrewDetail, CrewSummary } from "@/lib/types";
import type { ClubMessage, ClubRead, Dm, DmThread, Reaction } from "./types";

const enc = encodeURIComponent;

export const chat = {
  /** The latest messages, or (with `after`) the ones after it, held up to `wait` seconds; `rx` asks for reactions that moved. */
  read: (id: string, after?: number, wait?: number, rx?: number) => {
    const q = new URLSearchParams({ limit: "50" });
    if (after) q.set("after", String(after));
    if (after && wait) q.set("wait", String(wait));
    if (rx != null) q.set("rx", String(rx));
    return api.get<ClubRead>(`/crews/${enc(id)}/messages?${q}`);
  },
  say: (id: string, body: { text: string } | { sticker: string }, replyTo?: number) =>
    api.post<{ message: ClubMessage }>(`/crews/${enc(id)}/messages`, replyTo ? { ...body, replyTo } : body),
  react: (id: string, mid: number, emoji: string, on: boolean) =>
    on
      ? api.post<{ messageId: number; reactions: Reaction[] }>(`/crews/${enc(id)}/messages/${mid}/reactions`, { emoji })
      : api.del<{ messageId: number; reactions: Reaction[] }>(`/crews/${enc(id)}/messages/${mid}/reactions?emoji=${enc(emoji)}`),
  leave: (id: string) => api.post<{ left: boolean; crewDeleted: boolean }>(`/crews/${enc(id)}/leave`, {}),
  /** Join from a link: an invite-only club asks for its code. */
  join: (id: string, code?: string) => api.post<CrewDetail>(`/crews/${enc(id)}/join`, code ? { code } : {}),
  rotateInvite: (id: string) => api.post<{ inviteCode: string }>(`/crews/${enc(id)}/invite/rotate`, {}),
  discover: (q: string) => api.get<{ crews: CrewSummary[] }>(`/crews?scope=discover${q.trim() ? `&q=${enc(q.trim().replace(/^@/, "").slice(0, 40))}` : ""}`),
  /** A copy is your own record of a trade you already sent: its signature, and its size when it was counted in dollars. */
  recordCopy: (id: string, mid: number, signature: string, sizeUsd: number | null) =>
    api.post<{ copy: { messageId: number; signature: string; createdAt: string }; copyCount: number }>(`/crews/${enc(id)}/messages/${mid}/copies`, {
      signature,
      sizeUsd,
    }),
};

export const dm = {
  thread: async (wallet: string) => {
    try {
      return await api.get<DmThread>(`/social/dm/${enc(wallet)}`);
    } catch (e) {
      // No XORR account uses that wallet: an answer, not a failure.
      if ((e as { status?: number }).status === 404) return null;
      throw e;
    }
  },
  send: (wallet: string, body: { body: string } | { sticker: string }, replyTo?: number) =>
    api.post<{ message: Dm }>(`/social/dm/${enc(wallet)}`, replyTo ? { ...body, replyTo } : body),
  react: (wallet: string, mid: string, emoji: string, on: boolean) =>
    on
      ? api.post<{ messageId: string; reactions: Reaction[] }>(`/social/dm/${enc(wallet)}/messages/${enc(mid)}/reactions`, { emoji })
      : api.del<{ messageId: string; reactions: Reaction[] }>(`/social/dm/${enc(wallet)}/messages/${enc(mid)}/reactions?emoji=${enc(emoji)}`),
};

/**
 * Every call a club has posted, read forward from its first message a hundred at a time (at most twenty pages), so a
 * club's record counts all of its calls and not just the ones on screen.
 */
export async function clubCalls(id: string): Promise<{ calls: ClubMessage[]; complete: boolean }> {
  const calls: ClubMessage[] = [];
  let after = 0;
  for (let page = 0; page < 20; page++) {
    const r = await api.get<ClubRead>(`/crews/${enc(id)}/messages?limit=100&after=${after}`);
    for (const m of r.messages) if (m.kind === "call" && m.call) calls.push(m);
    if (r.messages.length < 100) return { calls, complete: true };
    after = r.messages[r.messages.length - 1]!.id;
  }
  return { calls, complete: false };
}
