import type { ContainerStatus, KubeEvent, Pod, ProbeState } from "../types";
import type { EngineContext } from "./context";

export function reconcilePodHealth(ctx: EngineContext, pod: Pod): void {
  const hasProbes = pod.spec.containers.some(
    (container) =>
      container.readinessProbe !== undefined ||
      container.livenessProbe !== undefined ||
      container.startupProbe !== undefined,
  );
  if (!hasProbes) {
    return;
  }

  const tick = ctx.clock.tick;
  if (pod.status.backoffUntil !== undefined && tick < pod.status.backoffUntil) {
    return;
  }

  const statuses = containerStatusesFor(ctx, pod);
  const probeState: Record<string, ProbeState> = { ...(pod.status.probeState ?? {}) };
  const conditions = [...(pod.status.conditions ?? [])];
  let reason = pod.status.reason;
  let backoffUntil = pod.status.backoffUntil;
  let changed = false;

  if (backoffUntil !== undefined) {
    backoffUntil = undefined;
    reason = undefined;
    changed = true;
  }

  let restartHappened = false;
  let crashLoop = false;
  let probeEvaluated = false;

  for (const container of pod.spec.containers) {
    const containerStatus = statuses.find((status) => status.name === container.name);
    if (containerStatus === undefined) {
      continue;
    }

    if (container.startupProbe !== undefined) {
      const result = checkProbe(ctx, "startup", container, pod, probeState);
      if (result !== undefined) {
        probeEvaluated = true;
      }
      if (
        result !== undefined &&
        !result.ok &&
        result.failures >= (container.startupProbe.failureThreshold ?? 3)
      ) {
        containerStatus.ready = false;
        containerStatus.reason = "StartupProbeFailed";
        setReadyCondition(
          ctx,
          conditions,
          false,
          "StartupProbeFailed",
          `Startup probe failed: ${result.detail}`,
        );
        if (result.failures === (container.startupProbe.failureThreshold ?? 3)) {
          recordProbeEvent(ctx, pod, "Unhealthy", `Startup probe failed: ${result.detail}`);
        }
        changed = true;
        continue;
      }
      if ((probeState[`${container.name}:startup`]?.successes ?? 0) === 0) {
        continue;
      }
      if (result?.ok && container.readinessProbe === undefined && !containerStatus.ready) {
        containerStatus.ready = true;
        delete containerStatus.reason;
        changed = true;
      }
    }

    if (container.readinessProbe !== undefined) {
      const result = checkProbe(ctx, "readiness", container, pod, probeState);
      if (result !== undefined) {
        probeEvaluated = true;
        if (result.ok) {
          if (!containerStatus.ready) {
            containerStatus.ready = true;
            changed = true;
          }
          delete containerStatus.reason;
        } else if (result.failures >= (container.readinessProbe.failureThreshold ?? 3)) {
          if (containerStatus.reason !== "ContainersNotReady") {
            recordProbeEvent(ctx, pod, "Unhealthy", `Readiness probe failed: ${result.detail}`);
          }
          containerStatus.ready = false;
          containerStatus.reason = "ContainersNotReady";
          setReadyCondition(
            ctx,
            conditions,
            false,
            "ContainersNotReady",
            `Readiness probe failed: ${result.detail}`,
          );
          changed = true;
        }
      }
    }

    if (container.livenessProbe !== undefined) {
      const result = checkProbe(ctx, "liveness", container, pod, probeState);
      if (result !== undefined) {
        probeEvaluated = true;
      }
      if (
        result !== undefined &&
        !result.ok &&
        result.failures >= (container.livenessProbe.failureThreshold ?? 3)
      ) {
        containerStatus.restartCount += 1;
        containerStatus.ready = false;
        containerStatus.reason =
          containerStatus.restartCount >= 3 ? "CrashLoopBackOff" : "ContainerRestarting";
        containerStatus.state = "running";
        restartHappened = true;
        changed = true;
        probeState[`${container.name}:readiness`] = { lastTick: tick, failures: 0, successes: 0 };
        probeState[`${container.name}:liveness`] = { lastTick: tick, failures: 0, successes: 0 };
        recordProbeEvent(ctx, pod, "Unhealthy", `Liveness probe failed: ${result.detail}`);

        if (containerStatus.restartCount >= 3) {
          const delay = Math.min(30, 2 ** (containerStatus.restartCount - 3));
          crashLoop = true;
          reason = "CrashLoopBackOff";
          backoffUntil = tick + delay;
          recordProbeEvent(
            ctx,
            pod,
            "BackOff",
            `Back-off ${delay}s restarting failed container ${container.name}`,
          );
        }
      } else if (
        result?.ok &&
        (containerStatus.reason === "ContainerRestarting" ||
          containerStatus.reason === "CrashLoopBackOff")
      ) {
        delete containerStatus.reason;
        if (container.readinessProbe === undefined || containerStatus.ready) {
          containerStatus.ready = true;
        }
        changed = true;
      }
    }
  }

  const allReady = statuses.every((status) => status.ready);
  if (crashLoop) {
    setReadyCondition(
      ctx,
      conditions,
      false,
      "CrashLoopBackOff",
      pod.status.message ?? "back-off restarting failed container",
    );
  } else if (restartHappened) {
    setReadyCondition(ctx, conditions, allReady, allReady ? "Ready" : "ContainerRestarting");
  } else if (allReady) {
    const current = conditions.find((condition) => condition.type === "Ready");
    if (current?.status !== "True") {
      setReadyCondition(ctx, conditions, true, "Ready");
      changed = true;
    }
  }

  if (!crashLoop) {
    reason = undefined;
  }

  if (!changed && !probeEvaluated && pod.status.probeState !== undefined) {
    return;
  }

  ctx.store.upsert({
    ...pod,
    status: {
      ...pod.status,
      conditions,
      containerStatuses: statuses,
      probeState,
      ...(reason === undefined ? { reason: undefined } : { reason }),
      ...(backoffUntil === undefined ? { backoffUntil: undefined } : { backoffUntil }),
    },
  });
}

function checkProbe(
  ctx: EngineContext,
  kind: "readiness" | "liveness" | "startup",
  container: Pod["spec"]["containers"][number],
  pod: Pod,
  probeState: Record<string, ProbeState>,
): { ok: boolean; detail: string; failures: number; successes: number } | undefined {
  const probe =
    kind === "readiness"
      ? container.readinessProbe
      : kind === "liveness"
        ? container.livenessProbe
        : container.startupProbe;
  if (probe === undefined) {
    return undefined;
  }

  const tick = ctx.clock.tick;
  const initialDelay = probe.initialDelaySeconds ?? 0;
  if (tick - pod.metadata.creationTick < initialDelay) {
    return undefined;
  }

  const key = `${container.name}:${kind}`;
  const previous = probeState[key];
  const period = probe.periodSeconds ?? 10;
  if (previous !== undefined && tick - previous.lastTick < period) {
    return undefined;
  }

  const evaluated = evaluateProbe(ctx, kind, container);
  const failures = evaluated.ok ? 0 : (previous?.failures ?? 0) + 1;
  const successes = evaluated.ok ? (previous?.successes ?? 0) + 1 : 0;
  probeState[key] = { lastTick: tick, failures, successes };
  return { ...evaluated, failures, successes };
}

function evaluateProbe(
  _ctx: EngineContext,
  kind: "readiness" | "liveness" | "startup",
  container: Pod["spec"]["containers"][number],
): { ok: boolean; detail: string } {
  const probe =
    kind === "readiness"
      ? container.readinessProbe
      : kind === "liveness"
        ? container.livenessProbe
        : container.startupProbe;
  if (probe?.httpGet !== undefined) {
    const status = container.simulator?.probeStatus?.[kind] ?? 200;
    return {
      ok: status >= 200 && status < 400,
      detail: `GET ${probe.httpGet.path ?? "/"} :${probe.httpGet.port} -> ${status}`,
    };
  }
  if (probe?.exec !== undefined) {
    const command = probe.exec.command.join(" ");
    const failed = /(^|\s)(false|exit 1)(\s|$)/.test(command);
    return {
      ok: !failed,
      detail: `exec [${probe.exec.command.join(", ")}]`,
    };
  }
  if (probe?.grpc !== undefined) {
    const status = container.simulator?.probeStatus?.[kind] ?? 200;
    return {
      ok: status < 400,
      detail: `gRPC :${probe.grpc.port} -> ${status}`,
    };
  }
  if (probe?.tcpSocket !== undefined) {
    const status = container.simulator?.probeStatus?.[kind] ?? 200;
    return {
      ok: status < 400,
      detail: `TCP :${probe.tcpSocket.port} -> ${status}`,
    };
  }
  return { ok: true, detail: "no handler" };
}

function containerStatusesFor(_ctx: EngineContext, pod: Pod): ContainerStatus[] {
  return pod.spec.containers.map((container) => {
    const existing = pod.status.containerStatuses?.find((status) => status.name === container.name);
    return existing !== undefined
      ? { ...existing }
      : {
          name: container.name,
          ready: container.readinessProbe === undefined && container.startupProbe === undefined,
          restartCount: 0,
          state: "running",
        };
  });
}

function setReadyCondition(
  _ctx: EngineContext,
  conditions: NonNullable<Pod["status"]["conditions"]>,
  ready: boolean,
  reason?: string,
  message?: string,
): void {
  const existingIndex = conditions.findIndex((condition) => condition.type === "Ready");
  const next = {
    type: "Ready",
    status: ready ? ("True" as const) : ("False" as const),
    ...(reason === undefined ? {} : { reason }),
    ...(message === undefined ? {} : { message }),
  };
  if (existingIndex === -1) {
    conditions.push(next);
  } else {
    conditions[existingIndex] = next;
  }
}

function recordProbeEvent(ctx: EngineContext, pod: Pod, reason: string, message: string): void {
  const name = `${pod.metadata.name}.${reason.toLowerCase()}-${ctx.nextUid("event")}`;
  ctx.store.upsert<KubeEvent>({
    apiVersion: "v1",
    kind: "Event",
    metadata: {
      name,
      namespace: pod.metadata.namespace,
      labels: {},
      uid: ctx.nextUid("event"),
      resourceVersion: 0,
      creationTick: ctx.clock.tick,
    },
    type: "Warning",
    reason,
    message,
    involvedObject: {
      kind: "Pod",
      name: pod.metadata.name,
      namespace: pod.metadata.namespace,
    },
  });
}
