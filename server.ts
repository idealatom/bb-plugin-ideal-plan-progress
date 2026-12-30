import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { contract, planTag } from "./contract.js";
import {
  endTurn,
  goToStep,
  planSchema,
  setSteps,
  startTurn,
  stopClock,
  type Plan,
} from "./plan.js";

// Every thread pays for this text, bar or no bar, so it stays short.
// What only a thread with a bar needs is in DESCRIPTION.
const INSTRUCTIONS =
  "Starting work with several distinct phases (roughly 10+ minutes)? Show the user a bar: call `progress_bar` with the steps, then again as each next step begins. Send it only in parallel with work calls (same for loading the tool; in Codex, inside the same exec script): on its own it costs an extra request that re-reads the whole context. Skip it for questions, lookups and small changes.";

const DESCRIPTION =
  "Progress bar above the message box. Start: {steps: [...]}, 3-8 phases of 1-3 words each, in the user's language, that run strictly one after another. The last one is work with tool calls, never your final answer or summary. When phase N begins: {step: N}, counting from 1, for every phase, even a short one; the ones before it become done. Plan changed: steps again, plus step. Never call it to finish: when your turn ends on the last step, the bar completes itself.";

const AGENT_TASKS = new Set(["local_agent", "local_subagent", "local_workflow"]);

export default function plugin(bb: BbPluginApi): void {
  const { threads } = bb.sdk;
  const queues = new Map<string, Promise<Plan | null>>();

  async function read(threadId: string): Promise<Plan | null> {
    const { plan } = await threads.getPluginMetadata({ threadId });
    return planSchema.safeParse(plan).data ?? null;
  }

  /** Changes to one thread's plan run one at a time, so none is lost. */
  function change(
    threadId: string,
    next: (plan: Plan | null) => Plan | null | Promise<Plan | null>,
  ): Promise<Plan | null> {
    const run = async (): Promise<Plan | null> => {
      const before = await read(threadId);
      const after = await next(before);
      if (after === null || after === before) return before;
      await threads.updatePluginMetadata({ threadId, set: { plan: after } });
      bb.rpc.experimental_invalidate([planTag(threadId)]);
      return after;
    };
    const result = (queues.get(threadId) ?? Promise.resolve()).then(run, run);
    queues.set(threadId, result);
    const forget = (): void => {
      if (queues.get(threadId) === result) queues.delete(threadId);
    };
    result.then(forget, forget);
    return result;
  }

  /** Background agents wake the thread up again, so the work goes on. */
  async function agentsAtWork(threadId: string): Promise<boolean> {
    const { backgroundTasks } =
      await threads.experimental_backgroundTasks.list({ threadId });
    return backgroundTasks.some(
      ({ taskType, taskStatus }) =>
        AGENT_TASKS.has(taskType) &&
        (taskStatus === "running" || taskStatus === "pending"),
    );
  }

  /** Whether the latest turn was stopped rather than finished. */
  async function wasStopped(threadId: string): Promise<boolean> {
    const [last] = await threads.events.list({
      threadId,
      types: ["turn/completed", "system/thread/interrupted"],
      order: "desc",
      limit: 1,
    });
    return (
      last?.type === "system/thread/interrupted" ||
      (last?.type === "turn/completed" && last.data.status === "interrupted")
    );
  }

  bb.agents.registerTool({
    name: "progress_bar",
    description: DESCRIPTION,
    instructions: INSTRUCTIONS,
    experimental_alwaysListed: true,
    presentation: {
      label: { pending: "Updating progress", completed: "Updated progress" },
      icon: { glyph: "ListTodo" },
      suppress: true,
    },
    parameters: z.object({
      steps: z.array(z.string().min(1)).min(1).optional(),
      step: z.number().int().optional(),
    }),
    async execute({ steps, step }, { threadId }) {
      const now = Date.now();
      const plan = await change(threadId, (plan) => {
        if (steps !== undefined) return setSteps(plan, steps, step ?? 1, now);
        return plan && step !== undefined ? goToStep(plan, step, now) : plan;
      });
      if (plan === null) {
        return {
          isError: true,
          content: [{ type: "text", text: "There is no plan yet: send steps." }],
        };
      }
      return `${plan.current + 1}/${plan.steps.length} ${plan.steps[plan.current]?.title}`;
    },
  });

  bb.events.on("thread.active", async ({ thread }) => {
    await change(thread.id, (plan) => plan && startTurn(plan, Date.now()));
  });

  bb.events.on("thread.failed", async ({ thread }) => {
    await change(thread.id, (plan) => plan && stopClock(plan, Date.now()));
  });

  bb.events.on("thread.idle", async ({ thread }) => {
    const now = Date.now();
    await change(thread.id, async (plan) => {
      if (plan === null || plan.endedAt !== null) return plan;
      if (await agentsAtWork(thread.id)) return plan;
      return (await wasStopped(thread.id))
        ? stopClock(plan, now)
        : endTurn(plan, now);
    });
  });

  bb.rpc.register(contract, {
    plan: async ({ threadId }) => {
      const plan = await read(threadId);
      return plan?.hidden ? null : plan;
    },
    hide: async ({ threadId }) => {
      await change(threadId, (plan) => plan && { ...plan, hidden: true });
      return null;
    },
  });
}
