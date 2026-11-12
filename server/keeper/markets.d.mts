export type Template = {
  symbol: string;
  periodSeconds: number;
  tickUsd: number;
  reference?: string;
};
export const TEMPLATES: readonly Template[];
export function marketIdFor(creator: string, template: Template, endTs: number): number;
export function questionFor(symbol: string, strike: string, endTs: number): string;
export function nextEnd(template: Template, now?: number): number;
export function stockEnd(
  template: Template,
  hours: { is_open: boolean; next_close: number },
  now?: number,
): number | null;
export function strikeFor(price: { rawPrice: string; exponent: number }, tickUsd: number): string;
export function depositAmount(value?: string): { human: number; raw: bigint };
