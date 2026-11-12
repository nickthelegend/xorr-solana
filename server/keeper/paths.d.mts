export const STATE_DIR: URL;
export const RESOLUTIONS_DIR: URL;
export function publicCreator(): Promise<string>;
export function readJson(file: URL, fallback: unknown): Promise<unknown>;
