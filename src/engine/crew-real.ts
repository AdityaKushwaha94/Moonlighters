// The real crew: joins the scouts, the checks, the Skeptic and the fix parts. No behaviour of its own.
import { allowedCheck } from "../checks/allowed.ts";
import { foundCheck } from "../checks/found.ts";
import { type FixOverrides, createFixParts } from "../fix/index.ts";
import { importMap, rescan, scouts as allScouts } from "../scouts/index.ts";
import { nameSearch } from "../scouts/name-search.ts";
import { type SkepticCheckOptions, createSkepticCheck } from "../skeptic/check.ts";
import type { Crew } from "./crew.ts";

export interface RealCrewOverrides {
  fix?: FixOverrides;
  providers?: SkepticCheckOptions["providers"];
}

export function createRealCrew(
  env: Record<string, string | undefined>,
  targetRoot: string,
  overrides?: RealCrewOverrides
): Crew {
  const model = env["OMEGA_MODEL"]?.trim();
  if (!model) throw new Error("--crew real needs the OMEGA_MODEL environment variable, as <provider>:<model>: it never runs without its Skeptic");

  const fix = createFixParts(env, targetRoot, overrides?.fix);
  const scouts = overrides?.fix?.scouts ?? allScouts;
  const providers = overrides?.providers;

  return {
    name: "real",
    scouts,
    checks: {
      found: foundCheck(scouts),
      allowed: allowedCheck,
      doubted: createSkepticCheck({ model, searchName: nameSearch, ...(providers === undefined ? {} : { providers }) }),
      "in-bounds": fix.checks["in-bounds"],
      proven: fix.checks.proven,
      judged: fix.checks.judged
    },
    remover: fix.remover,
    merger: fix.merger,
    baseCommit: fix.baseCommit,
    baseline: fix.baseline,
    importMap,
    rescan
  };
}
