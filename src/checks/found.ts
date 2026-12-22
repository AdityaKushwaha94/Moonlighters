import type { Check, Scout } from "../contracts.ts";
import { scouts as allScouts } from "../scouts/index.ts";

/** Check 1: the item's scout, run again, still reports it at the same lines. */
export function foundCheck(scouts: Scout[] = allScouts): Check {
  return {
    name: "found",
    async run(item, ctx) {
      const result = (pass: boolean, detail: string) =>
        ({ check: "found" as const, pass, detail, at: new Date().toISOString() });

      const scout = scouts.find((candidate) => candidate.chore === item.chore);
      if (!scout) return result(false, `no scout for chore ${item.chore}`);
      try {
        const still = (await scout.find(ctx.targetRoot)).some(
          (now) =>
            now.id === item.id &&
            now.file === item.file &&
            now.startLine === item.startLine &&
            now.endLine === item.endLine
        );
        const where = `${item.file}:${item.startLine}-${item.endLine}`;
        return still
          ? result(true, `${item.source.tool} still reports ${where}`)
          : result(false, `${item.source.tool} no longer reports ${where}`);
      } catch (error) {
        return result(false, `scout failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  };
}
