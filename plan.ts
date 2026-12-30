import { z } from "zod";

export const planSchema = z.object({
  /** `ms` is the time worked on a step, without the pauses between turns. */
  steps: z.array(z.object({ title: z.string(), ms: z.number() })).min(1),
  /** Index of the step in work. The steps before it are done. */
  current: z.number().int().nonnegative(),
  /** Time worked on the whole plan, dropped steps included. */
  ms: z.number(),
  /** When the clock was last started, or null while it is stopped. */
  tickingSince: z.number().nullable(),
  /** Whether the agent has moved the bar during the current turn. */
  touched: z.boolean(),
  endedAt: z.number().nullable(),
  hidden: z.boolean(),
});

export type Plan = z.infer<typeof planSchema>;

export function stopClock(plan: Plan, now: number): Plan {
  if (plan.tickingSince === null) return plan;
  const elapsed = Math.max(0, now - plan.tickingSince);
  return {
    ...plan,
    ms: plan.ms + elapsed,
    steps: plan.steps.map((step, index) =>
      index === plan.current ? { ...step, ms: step.ms + elapsed } : step,
    ),
    tickingSince: null,
  };
}

/** `step` counts from 1, as the agent sends it. */
export function goToStep(plan: Plan, step: number, now: number): Plan {
  return {
    ...stopClock(plan, now),
    current: Math.min(Math.max(step, 1), plan.steps.length) - 1,
    tickingSince: now,
    touched: true,
    endedAt: null,
    hidden: false,
  };
}

/**
 * Sets the steps and the one in work. A plan sent from its first step is a new
 * one. Sent from a later step, it is the unfinished plan with other steps, so
 * the time worked is kept.
 */
export function setSteps(
  previous: Plan | null,
  titles: readonly string[],
  step: number,
  now: number,
): Plan {
  const old =
    step > 1 && previous?.endedAt === null ? stopClock(previous, now) : null;
  const worked = new Map(old?.steps.map(({ title, ms }) => [title, ms]));
  return goToStep(
    {
      steps: titles.map((title) => ({ title, ms: worked.get(title) ?? 0 })),
      current: 0,
      ms: old?.ms ?? 0,
      tickingSince: null,
      touched: true,
      endedAt: null,
      hidden: false,
    },
    step,
    now,
  );
}

export function startTurn(plan: Plan, now: number): Plan {
  if (plan.endedAt !== null) return plan;
  return { ...stopClock(plan, now), tickingSince: now, touched: false };
}

/**
 * What the end of a turn means for the bar. On the last step the plan is done.
 * On an earlier one it is paused, or put away when the whole turn went by
 * without touching it: that turn was about something else.
 */
export function endTurn(plan: Plan, now: number): Plan {
  if (plan.endedAt !== null) return plan;
  const paused = stopClock(plan, now);
  if (plan.current === plan.steps.length - 1) return { ...paused, endedAt: now };
  return plan.touched ? paused : { ...paused, hidden: true };
}
