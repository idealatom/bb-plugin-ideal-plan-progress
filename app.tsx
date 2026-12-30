import {
  definePluginApp,
  experimental_Icon as Icon,
  experimental_showErrorToast,
  experimental_useRpcQuery,
  experimental_useSidebarThreads,
  useComposer,
  useRpc,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import { useEffect, useState, useSyncExternalStore } from "react";
import "./app.css";
import { contract } from "./contract.js";
import { formatClock, formatDuration } from "./format.js";
import type { Plan } from "./plan.js";

type Phase = "running" | "waiting" | "paused" | "failed" | "done";

function phaseOf(plan: Plan, thread: PluginSidebarThread): Phase {
  if (plan.endedAt !== null) return "done";
  if (thread.status === "error") return "failed";
  if (thread.hasPendingInteraction) return "waiting";
  const { backgroundAgents, workflows } = thread.activity;
  const atRest = thread.status === "idle" || thread.status === "pending";
  return atRest && backgroundAgents + workflows === 0 ? "paused" : "running";
}

const STATUS: Partial<Record<Phase, string>> = {
  waiting: "waiting for you",
  paused: "paused",
  failed: "failed",
};

function Clock({ ms, since }: { ms: number; since: number | null }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (since === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [since]);
  const running = since === null ? 0 : Math.max(0, now - since);
  return <>{formatClock(ms + running)}</>;
}

function watchVisibility(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

function Rail({ threadId, plan }: { threadId: string; plan: Plan }) {
  const rpc = useRpc<typeof contract>();
  const onScreen = useSyncExternalStore(
    watchVisibility,
    () => document.visibilityState === "visible",
  );
  const thread = experimental_useSidebarThreads().threads.find(
    ({ id }) => id === threadId,
  );
  if (thread === undefined) return null;
  const phase = phaseOf(plan, thread);

  function hide(): void {
    rpc.call("hide", { threadId }).catch((error: unknown) => {
      experimental_showErrorToast({
        error,
        fallbackMessage: "Couldn't hide the progress bar",
      });
    });
  }

  return (
    <section
      className="ipp"
      data-phase={phase}
      aria-label="Progress"
      // A finished bar stays until someone has seen it, then puts itself away.
      // Without the pause its time would run out in a tab nobody looks at.
      style={{ animationPlayState: onScreen ? "running" : "paused" }}
      onAnimationEnd={({ animationName }) => {
        if (animationName === "ipp-leave") hide();
      }}
    >
      <div className="ipp-body">
        <ol className="ipp-steps">
          {plan.steps.map(({ title, ms }, index) => {
            const isCurrent = phase !== "done" && index === plan.current;
            const isDone = phase === "done" || index < plan.current;
            return (
              <li
                key={index}
                className="ipp-step"
                data-done={isDone || undefined}
                aria-current={isCurrent ? "step" : undefined}
              >
                <div className="ipp-bar" />
                <div className="ipp-caption">
                  <span className="ipp-title">{title}</span>
                  {isCurrent ? (
                    <span className="ipp-status">
                      {STATUS[phase] ?? (
                        <Clock ms={ms} since={plan.tickingSince} />
                      )}
                    </span>
                  ) : isDone && ms >= 1000 ? (
                    <span className="ipp-time">{formatDuration(ms)}</span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
        {phase === "done" ? (
          <p className="ipp-total">Done in {formatDuration(plan.ms)}</p>
        ) : (
          <button
            type="button"
            className="ipp-hide"
            title="Hide progress"
            onClick={hide}
          >
            <Icon name="X" aria-hidden />
          </button>
        )}
      </div>
    </section>
  );
}

function ProgressBanner() {
  const { scope } = useComposer();
  const threadId = scope.kind === "thread" ? scope.threadId : "";
  const { data: plan } = experimental_useRpcQuery({
    contract,
    method: "plan",
    input: { threadId },
    enabled: threadId !== "",
  });
  return plan ? <Rail key={threadId} threadId={threadId} plan={plan} /> : null;
}

export default definePluginApp((app) => {
  app.composer.customize({
    id: "progress",
    scopes: ["thread"],
    banners: [{ id: "bar", chrome: "bare", component: ProgressBanner }],
  });
});
