// One Omega workflow per item. Omega checkpoints after every step; we save each checkpoint to
// disk before the next step starts, so a killed run resumes at the step it was on.
import "./env.ts";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  AgentWorkflowRunner,
  OmegaRuntime,
  ProviderRegistry,
  ToolRegistry,
  defineWorkflow,
  inputStep,
  outputStep,
  tool,
  toolStep
} from "@future-agi/omega-core";
import type { CheckName, CheckResult, RunContext } from "../contracts.ts";
import { type BoardStore, type Clock, recordCheck, updateItem, writeFileAtomic } from "./board.ts";
import { CHECK_NAMES, type Crew, STEP_ORDER, type StepId } from "./crew.ts";
import type { Logger } from "./log.ts";

type Runner = InstanceType<typeof AgentWorkflowRunner>;
export type ItemWorkflow = Parameters<Runner["run"]>[0];
export type ItemRunOutput = Awaited<ReturnType<Runner["run"]>>;
export type WorkflowCheckpoint = Parameters<Runner["resume"]>[2]["checkpoint"];

export interface SavedCheckpoint {
  itemId: string;
  workflowRunId: string;
  checkpoint: WorkflowCheckpoint;
}

export const checkpointPath = (stateDir: string): string => join(stateDir, "checkpoint.json");

export function loadCheckpoint(stateDir: string): SavedCheckpoint | undefined {
  const path = checkpointPath(stateDir);
  if (!existsSync(path)) return undefined;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as SavedCheckpoint;
  } catch {
    return undefined;   // unreadable: the item restarts from its first step
  }
}

export const clearCheckpoint = (stateDir: string): void => rmSync(checkpointPath(stateDir), { force: true });

/** Omega tool and node names: letters, digits and underscores only. */
const nodeId = (step: StepId): string => `janitor_${step.replace("-", "_")}`;
export const stepOfNode = (id: string): StepId | undefined => STEP_ORDER.find((step) => nodeId(step) === id);

const isCheck = (step: StepId): step is CheckName => (CHECK_NAMES as readonly string[]).includes(step);
const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export interface ItemRunnerOptions {
  store: BoardStore;
  crew: Crew;
  ctx: RunContext;
  logger: Logger;
  clock?: Clock;
}

export interface ItemRunner {
  run(itemId: string): Promise<ItemRunOutput>;
  resume(saved: SavedCheckpoint): Promise<ItemRunOutput>;
}

/** The same graph for every item: the eight steps in order, then the output. */
export function createItemWorkflow(): ItemWorkflow {
  return defineWorkflow({
    id: "janitor-item",
    name: "Night Janitor: one item",
    steps: [
      inputStep(),
      ...STEP_ORDER.map((step) => toolStep(nodeId(step), nodeId(step), { arguments: { itemId: "{{input.itemId}}" } })),
      outputStep("final", { inputFrom: `nodes.${nodeId("merge")}.content` })
    ]
  }).workflow;
}

export function createItemRunner({ store, crew, ctx, logger, clock = () => new Date() }: ItemRunnerOptions): ItemRunner {
  const runCheck = async (name: CheckName, itemId: string): Promise<CheckResult> => {
    let result: CheckResult;
    try {
      result = await crew.checks[name].run(store.item(itemId), ctx);
    } catch (error) {
      // A check that cannot answer has not passed. This is what makes the Skeptic block-only.
      result = { check: name, pass: false, detail: `check threw: ${message(error)}`, at: clock().toISOString() };
    }
    return { ...result, check: name, pass: result.pass === true };
  };

  const execute = async (step: StepId, itemId: string): Promise<{ step: StepId; itemId: string; commit?: string }> => {
    logger.log({ kind: "step.started", itemId, data: { step } });

    if (isCheck(step)) {
      const result = await runCheck(step, itemId);
      store.update((board) => recordCheck(board, itemId, result, clock));
      logger.log({ kind: "check.finished", itemId, data: { check: step, pass: result.pass, detail: result.detail } });
      if (!result.pass) throw new Error(result.detail);
      return { step, itemId };
    }

    if (step === "remove") {
      await crew.remover.remove(store.item(itemId), ctx);
      logger.log({ kind: "step.finished", itemId, data: { step } });
      return { step, itemId };
    }

    const { commit } = await crew.merger.merge(store.item(itemId), ctx);
    store.update((board) => updateItem(board, itemId, { status: "merged", commit }, clock));
    logger.log({ kind: "step.finished", itemId, data: { step, commit } });
    return { step, itemId, commit };
  };

  const tools = new ToolRegistry();
  for (const step of STEP_ORDER) {
    tools.register(
      tool({
        name: nodeId(step),
        description: `Night Janitor step: ${step}`,
        inputSchema: { itemId: "string" },
        execute: ({ itemId }: { itemId: string }) => execute(step, itemId)
      })
    );
  }

  const workflow = createItemWorkflow();
  const runner = new AgentWorkflowRunner({
    runtime: new OmegaRuntime({ tools, providers: new ProviderRegistry() }),
    agents: [],
    maxSupersteps: 64,
    durability: "sync",
    onCheckpoint: (checkpoint, context) => {
      const itemId = store.board.currentItemId;
      if (itemId === undefined) return;
      const saved: SavedCheckpoint = { itemId, workflowRunId: context.workflowRunId, checkpoint };
      writeFileAtomic(checkpointPath(store.stateDir), JSON.stringify(saved));
    }
  });

  return {
    run: (itemId) => runner.run(workflow, { input: { itemId } }),
    resume: (saved) => runner.resume(workflow, { input: { itemId: saved.itemId } }, { checkpoint: saved.checkpoint })
  };
}
