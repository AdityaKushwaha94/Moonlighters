import type { Item, Scout } from "../contracts.ts";
import { commentedCodeScout } from "./commented-code.ts";
import { lintScout } from "./lint.ts";
import { skippedTestsScout } from "./skipped-tests.ts";
import { sonarScout } from "./sonar.ts";
import { todoNotesScout } from "./todo-notes.ts";
import { unusedCodeScout } from "./unused-code.ts";

export const scouts: Scout[] = [commentedCodeScout, unusedCodeScout, lintScout, sonarScout(), skippedTestsScout, todoNotesScout];
export { importMap } from "./import-map.ts";

/** Commented-code and lint items of one file plus all unused-code items: a fix can orphan code anywhere.
 *  SonarQube is left out: it has not analysed the merge yet, and its outage must not lose these.
 *  Skipped tests and TODO notes are report only, so a fix reveals no work there. */
export async function rescan(file: string, targetRoot: string): Promise<Item[]> {
  const found: Item[] = [];
  for (const scout of scouts) {
    if (scout.chore === "sonar-finding" || scout.chore === "skipped-test" || scout.chore === "todo-note") continue;
    const items = await scout.find(targetRoot);
    found.push(...(scout.chore === "commented-code" || scout.chore === "lint" ? items.filter((item) => item.file === file) : items));
  }
  return found;
}
