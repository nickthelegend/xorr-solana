/**
 * A system line about the person reading it, said as "You": "5qqn…opwe joined" is "You joined" to 5qqn…opwe. The server
 * writes these lines with the wallet's short form (first four, an ellipsis, last four).
 */
export function youIn(text: string, me: string | null | undefined): string {
  if (!me) return text;
  const short = me.length <= 10 ? me : `${me.slice(0, 4)}…${me.slice(-4)}`;
  return text.startsWith(short) ? `You${text.slice(short.length)}` : text;
}
