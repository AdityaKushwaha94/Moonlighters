import type { Item, Scout } from "../contracts.ts";
import { commentedCodeScout } from "./commented-code.ts";
import { unusedCodeScout } from "./unused-code.ts";

export const scouts: Scout[] = [commentedCodeScout, unusedCodeScout];
export { importMap } from "./import-map.ts";

/** Commented-code items of one file plus all unused-code items: a fix can orphan code anywhere. */
export async function rescan(file: string, targetRoot: string): Promise<Item[]> {
  const found: Item[] = [];
  for (const scout of scouts) {
    const items = await scout.find(targetRoot);
    found.push(...(scout.chore === "commented-code" ? items.filter((item) => item.file === file) : items));
  }
  return found;
}
