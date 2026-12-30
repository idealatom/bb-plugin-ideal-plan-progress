// @vitest-environment jsdom
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { goToStep, setSteps, stopClock, type Plan } from "../plan.js";

// jsdom has no AnimationEvent, and React chooses its event names by it.
vi.hoisted(() => {
  class AnimationEvent extends Event {
    animationName: string;
    constructor(type: string, init: AnimationEventInit = {}) {
      super(type, init);
      this.animationName = init.animationName ?? "";
    }
  }
  Object.assign(window, { AnimationEvent });
});

const threadId = "thr_1";
const app = await loadPluginApp(() => import("../app.js"));
const banner = app.composerCustomizations[0]!.banners![0]!;

afterEach(cleanup);

const MINUTE = 60_000;
/** Four minutes on the first step, one and a half on the second so far. */
function planAt(now = Date.now()): Plan {
  const start = now - 5.5 * MINUTE;
  const plan = setSteps(null, ["Research", "Build", "Check"], 1, start);
  return goToStep(plan, 2, start + 4 * MINUTE);
}

function render(plan: Plan | null, thread: Partial<PluginSidebarThread> = {}) {
  return renderSlot(
    banner,
    {},
    {
      context: { threadId },
      rpc: { plan: () => plan, hide: () => null },
      sidebarThreads: {
        threads: [
          {
            id: threadId,
            status: "active",
            hasPendingInteraction: false,
            activity: {
              workflows: 0,
              backgroundAgents: 0,
              backgroundCommands: 0,
              planMode: 0,
            },
            ...thread,
          } as PluginSidebarThread,
        ],
      },
    },
  );
}

it("shows done steps with their time and a clock on the one in work", async () => {
  const slot = render(planAt());
  const current = await waitFor(() => {
    const step = slot.container.querySelector('[aria-current="step"]');
    expect(step).not.toBeNull();
    return step!;
  });
  expect(current.textContent).toMatch(/^Build1:3\d$/);
  expect(
    [...slot.container.querySelectorAll("li")].map((li) => li.textContent),
  ).toEqual(["Research4m", current.textContent, "Check"]);
});

it("says why the bar stands still", async () => {
  const paused = stopClock(planAt(), Date.now());
  const agents = { backgroundAgents: 1, workflows: 0 };
  for (const [plan, thread, phase, text] of [
    [planAt(), { hasPendingInteraction: true }, "waiting", "waiting for you"],
    [paused, { status: "idle" }, "paused", "paused"],
    [paused, { status: "error" }, "failed", "failed"],
    [planAt(), { status: "idle", activity: agents }, "running", "1:3"],
  ] as [Plan, Partial<PluginSidebarThread>, string, string][]) {
    const slot = render(plan, thread);
    const step = await slot.findByText("Build");
    expect(step.closest("section")!.dataset.phase).toBe(phase);
    expect(step.parentElement!.textContent).toContain(text);
    slot.unmount();
  }
});

const hideCall = { method: "hide", input: { threadId } };

function finishedPlan(now = Date.now()): Plan {
  return { ...stopClock(planAt(now), now), endedAt: now - 60 * MINUTE };
}

it("shows the total when done, and puts itself away once seen", async () => {
  const slot = render(finishedPlan(), { status: "idle" });
  const total = await slot.findByText("Done in 5m");
  expect(slot.container.querySelector("[aria-current]")).toBeNull();

  fireEvent.animationEnd(total, { animationName: "ipp-appear" });
  expect(slot.inspection.rpcCalls).not.toContainEqual(hideCall);
  fireEvent.animationEnd(total.closest("section")!, {
    animationName: "ipp-leave",
  });
  await waitFor(() =>
    expect(slot.inspection.rpcCalls).toContainEqual(hideCall),
  );
});

it("stays while bb is off screen", async () => {
  const visibility = vi.spyOn(document, "visibilityState", "get");
  visibility.mockReturnValue("hidden");
  const slot = render(finishedPlan(), { status: "idle" });
  const { style } = (await slot.findByText("Done in 5m")).closest("section")!;
  expect(style.animationPlayState).toBe("paused");

  visibility.mockReturnValue("visible");
  fireEvent(document, new Event("visibilitychange"));
  expect(style.animationPlayState).toBe("running");
});

it("can be hidden", async () => {
  const slot = render(planAt());
  fireEvent.click(await slot.findByRole("button", { name: "Hide progress" }));
  await waitFor(() =>
    expect(slot.inspection.rpcCalls).toContainEqual(hideCall),
  );
});
