/**
 * Sign a prepared order the way its venue takes it, then hand it back to the executor:
 * `external` the wallet signs and `/trade/send` broadcasts; `cosigned` the wallet signs the bytes unchanged and the
 * venue adds its signature (`/trade/cosigned/send`); `message` the wallet signs the venue's order message
 * (`/trade/message/send`). See `server/src/venues/perps/README.md`.
 */
import type { Auth } from "./auth";
import type { Prepared } from "./types";
import { xorr } from "./xorr";

export type Outcome =
  | { kind: "landed"; signature: string; ms: number | null }
  | { kind: "message"; status: string; message: string; orderId: string | null };

export async function execute(p: Prepared, auth: Pick<Auth, "signPrepared" | "signCosigned" | "signMessage">, accepted = false): Promise<Outcome> {
  if (p.expiresAt && Date.now() > p.expiresAt) throw new Error("That quote expired. Review again.");
  if (p.signing === "message") {
    if (!p.messageToSign) throw new Error("The venue sent no message to sign. Review again.");
    const signature = await auth.signMessage(p.messageToSign);
    const r = await xorr.sendMessage(p.tradeId, signature);
    return { kind: "message", status: r.status, message: r.message, orderId: r.orderId ?? null };
  }
  if (p.signing === "cosigned") {
    const signed = await auth.signCosigned(p.transaction);
    const r = await xorr.sendCosigned(p.tradeId, signed);
    return { kind: "message", status: r.status ?? "unknown", orderId: r.signature ?? null,
      message: r.message ?? "Check the venue for confirmation." };
  }
  const signed = await auth.signPrepared(p.transaction);
  const r = await xorr.send(p.tradeId, signed, accepted);
  return { kind: "landed", signature: r.signature, ms: r.timeToLandedMs };
}
