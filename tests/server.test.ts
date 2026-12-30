import {
  createFakePluginHost,
  makeThreadResponse,
} from "@get-bb/plugin-sdk/testing";
import { afterEach, describe, expect, it } from "vitest";
import type { Plan } from "../plan.js";
import plugin from "../server.js";

const threadId = "thr_1";
const thread = makeThreadResponse({ id: threadId });
let dispose = async (): Promise<void> => {};
afterEach(() => dispose());

type LastEvent = { type: string; data: object };
const COMPLETED: LastEvent = {
  type: "turn/completed",
  data: { status: "completed" },
};

function setup({
  lastEvent = COMPLETED,
  tasks = [] as { taskType: string; taskStatus: string }[],
} = {}) {
  let metadata: Record<string, unknown> = {};
  const { bb, harness } = createFakePluginHost({
    pluginId: "ideal-plan-progress",
    sdk: {
      threads: {
        getPluginMetadata: async () => metadata,
        updatePluginMetadata: async ({ set }: { set?: object }) =>
          (metadata = { ...metadata, ...set }),
        events: { list: async () => [lastEvent] },
        experimental_backgroundTasks: {
          list: async () => ({ backgroundTasks: tasks }),
        },
      },
    },
  });
  plugin(bb);
  dispose = () => harness.lifecycle.dispose();
  const { behavior } = harness;
  return {
    harness,
    call: (input: object) =>
      behavior.callAgentTool("progress_bar", input, { threadId }),
    startTurn: () => behavior.emitThreadEvent("thread.active", { thread }),
    endTurn: () =>
      behavior.emitThreadEvent("thread.idle", {
        thread,
        lastAssistantText: "",
      }),
    hide: () => behavior.callRpc("hide", { threadId }),
    shown: () => behavior.callRpc("plan", { threadId }) as Promise<Plan | null>,
  };
}

const steps = ["Разведка", "Код", "Проверка"];

describe("progress_bar", () => {
  it("answers with the step it moved to, in a few characters", async () => {
    const { call } = setup();
    expect(await call({ steps })).toBe("1/3 Разведка");
    expect(await call({ step: 2 })).toBe("2/3 Код");
    expect(await call({ steps: ["Разведка", "Дизайн", "Код"], step: 3 })).toBe(
      "3/3 Код",
    );
  });

  it("asks for steps when there is no plan to move", async () => {
    const { call, shown } = setup();
    expect(await call({ step: 2 })).toMatchObject({ isError: true });
    expect(await shown()).toBeNull();
  });

  it("refreshes the bar on screen", async () => {
    const { call, harness } = setup();
    await call({ steps });
    expect(harness.inspection.experimental_rpcInvalidations).toEqual([
      [`plan:${threadId}`],
    ]);
  });

  it("costs an idle thread less than 100 tokens", () => {
    const { harness } = setup();
    const [tool] = harness.registrations.agentTools;
    // English runs at more than four characters a token.
    expect(tool?.instructions?.length).toBeLessThan(400);
  });
});

describe("the end of a turn", () => {
  it("completes the bar on the last step without another call", async () => {
    const { call, endTurn, shown } = setup();
    await call({ steps, step: 3 });
    await endTurn();
    expect((await shown())?.endedAt).toBeTypeOf("number");
  });

  it("does not call a stopped turn done", async () => {
    for (const lastEvent of [
      { type: "system/thread/interrupted", data: { reason: "manual-stop" } },
      { type: "turn/completed", data: { status: "interrupted" } },
    ]) {
      const { call, endTurn, shown } = setup({ lastEvent });
      await call({ steps, step: 3 });
      await endTurn();
      expect(await shown()).toMatchObject({ endedAt: null, tickingSince: null });
    }
  });

  it("waits for background agents, but not for a dev server", async () => {
    const task = (taskType: string) => [{ taskType, taskStatus: "running" }];
    for (const [taskType, ended] of [
      ["local_agent", false],
      ["local_workflow", false],
      ["local_bash", true],
    ] as const) {
      const { call, endTurn, shown } = setup({ tasks: task(taskType) });
      await call({ steps, step: 3 });
      await endTurn();
      expect((await shown())?.endedAt !== null).toBe(ended);
    }
  });

  it("puts a paused plan away after a turn about something else", async () => {
    const { call, startTurn, endTurn, shown } = setup();
    await call({ steps, step: 2 });
    await endTurn();
    expect(await shown()).not.toBeNull();
    await startTurn();
    await endTurn();
    expect(await shown()).toBeNull();
  });
});

describe("hide", () => {
  it("lasts until the agent moves the bar", async () => {
    const { call, hide, shown } = setup();
    await call({ steps });
    await hide();
    expect(await shown()).toBeNull();
    await call({ step: 2 });
    expect((await shown())?.current).toBe(1);
  });
});

it("keeps every change when several arrive at once", async () => {
  const { call, startTurn, endTurn, shown } = setup();
  await call({ steps, step: 2 });
  await Promise.all([call({ step: 3 }), endTurn(), startTurn()]);
  expect((await shown())?.endedAt).toBeTypeOf("number");
});
