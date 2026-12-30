import { describe, expect, it } from "vitest";
import { formatClock, formatDuration } from "../format.js";
import { endTurn, goToStep, setSteps, startTurn, type Plan } from "../plan.js";

const MINUTE = 60_000;
const start = (step = 1): Plan => setSteps(null, ["A", "B", "C"], step, 0);
const worked = (plan: Plan): number[] => plan.steps.map(({ ms }) => ms / MINUTE);

describe("plan", () => {
  it("credits time to the step in work, and none to the steps it skips", () => {
    let plan = goToStep(start(), 3, 4 * MINUTE);
    plan = endTurn(plan, 5 * MINUTE);
    expect(worked(plan)).toEqual([4, 0, 1]);
    expect(plan.ms).toBe(5 * MINUTE);
  });

  it("does not count the pause between two turns", () => {
    let plan = endTurn(start(), 2 * MINUTE);
    plan = startTurn(plan, 500 * MINUTE);
    plan = goToStep(plan, 2, 501 * MINUTE);
    expect(worked(plan)).toEqual([3, 0, 0]);
  });

  it("takes any step number, so a slip never costs a second call", () => {
    expect(goToStep(start(), 0, 0).current).toBe(0);
    expect(goToStep(start(), 4, 0).current).toBe(2);
  });

  it("keeps the time worked when the steps change", () => {
    const plan = setSteps(
      goToStep(start(), 2, 3 * MINUTE),
      ["A", "New", "B"],
      3,
      5 * MINUTE,
    );
    expect(worked(plan)).toEqual([3, 0, 2]);
    expect(plan.ms).toBe(5 * MINUTE);
  });

  it("starts a new plan from zero, even with the same step names", () => {
    const unfinished = goToStep(start(), 2, 5 * MINUTE);
    const finished = endTurn(start(3), 5 * MINUTE);
    for (const next of [
      setSteps(unfinished, ["A", "B"], 1, 9 * MINUTE),
      setSteps(finished, ["A", "B"], 2, 9 * MINUTE),
    ]) {
      expect(worked(next)).toEqual([0, 0]);
      expect(next).toMatchObject({ ms: 0, endedAt: null });
    }
  });

  it("is done when a turn ends on the last step, and paused before it", () => {
    expect(endTurn(start(3), MINUTE).endedAt).toBe(MINUTE);
    expect(endTurn(start(2), MINUTE)).toMatchObject({
      endedAt: null,
      hidden: false,
      tickingSince: null,
    });
  });

  it("goes away after a turn about something else, and comes back when moved", () => {
    let plan = startTurn(endTurn(start(2), MINUTE), 2 * MINUTE);
    plan = endTurn(plan, 3 * MINUTE);
    expect(plan.hidden).toBe(true);
    expect(goToStep(plan, 3, 4 * MINUTE).hidden).toBe(false);
  });
});

describe("format", () => {
  it("shows a clock while it runs and a rounded time after", () => {
    expect([7_000, 271_000, 3_729_000].map(formatClock)).toEqual([
      "0:07",
      "4:31",
      "1:02:09",
    ]);
    expect([42_900, 271_000, 3_600_000, 3_900_000].map(formatDuration)).toEqual([
      "42s",
      "4m",
      "1h",
      "1h 5m",
    ]);
  });
});
