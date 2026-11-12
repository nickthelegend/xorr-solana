/**
 * What a typed code or a pasted share message becomes: the 10 letters and numbers, lower case.
 *
 * The owner's share message ends with the code ("…and enter abcd123456"), and a crew's name can itself be ten letters,
 * so the last ten-character word wins rather than the first.
 */
export function codeFrom(input: string): string {
  const words = [...input.matchAll(/\b[a-z0-9]{10}\b/gi)].map((m) => m[0]);
  const last = words.at(-1);
  return (last ?? input.replace(/[^a-z0-9]/gi, '')).toLowerCase().slice(0, 10);
}
