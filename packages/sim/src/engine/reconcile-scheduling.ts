import { matchesLabels } from "../selectors";
import type {
  KubeDeployment,
  KubeHorizontalPodAutoscaler,
  KubeLimitRange,
  KubeNamespace,
  KubeNode,
  KubePersistentVolumeClaim,
  KubeResourceQuota,
  NodeSelectorRequirement,
  Pod,
} from "../types";
import type { EngineContext } from "./context";
import {
  deploymentPods,
  hpaTarget,
  nodeMatchesPod,
  parseCpuMillis,
  parseMemoryBytes,
} from "./helpers";

export function reconcileAutoscalers(ctx: EngineContext): void {
  for (const autoscaler of ctx.store.list<KubeHorizontalPodAutoscaler>("HorizontalPodAutoscaler")) {
    const deployment = ctx.store.get<KubeDeployment>(
      "Deployment",
      autoscaler.spec.scaleTargetRef.name,
      autoscaler.metadata.namespace,
    );
    if (deployment === undefined) {
      continue;
    }

    const actualReplicas = deployment.spec.replicas;
    const status = (autoscaler.status ?? {
      currentReplicas: actualReplicas,
      desiredReplicas: actualReplicas,
    }) as KubeHorizontalPodAutoscaler["status"];
    const target = hpaTarget(autoscaler);
    let utilization =
      target === undefined
        ? undefined
        : target.resource === "cpu"
          ? status.currentCPUUtilization
          : target.resource === "memory"
            ? status.currentMemoryUtilization
            : status.currentExternalMetric;

    if (target !== undefined) {
      if (utilization === undefined && target.resource !== "external") {
        utilization = averageUtilization(ctx, deployment, target.resource);
      } else if (
        utilization !== undefined &&
        actualReplicas > 0 &&
        status.currentReplicas > 0 &&
        status.currentReplicas !== actualReplicas
      ) {
        utilization = Math.round((utilization * status.currentReplicas) / actualReplicas);
      }
    }

    const withinTolerance =
      target !== undefined &&
      utilization !== undefined &&
      Math.abs(utilization - target.target) <= target.target * 0.1;
    let desired =
      target === undefined || utilization === undefined
        ? Math.min(
            autoscaler.spec.maxReplicas,
            Math.max(autoscaler.spec.minReplicas, status.desiredReplicas),
          )
        : Math.min(
            autoscaler.spec.maxReplicas,
            Math.max(
              autoscaler.spec.minReplicas,
              withinTolerance
                ? actualReplicas
                : Math.ceil((actualReplicas * utilization) / target.target),
            ),
          );

    const stabilization = autoscaler.spec.behavior?.scaleDown?.stabilizationWindowSeconds ?? 0;
    if (
      desired < actualReplicas &&
      stabilization > 0 &&
      ctx.clock.tick - (status.lastScaleTick ?? autoscaler.metadata.creationTick) < stabilization
    ) {
      desired = actualReplicas;
    }

    const scaled = desired !== actualReplicas;
    ctx.store.upsert({
      ...autoscaler,
      status: {
        currentReplicas: actualReplicas,
        desiredReplicas: desired,
        ...(utilization === undefined
          ? {}
          : target?.resource === "memory"
            ? { currentMemoryUtilization: utilization }
            : target?.resource === "external"
              ? { currentExternalMetric: utilization }
              : { currentCPUUtilization: utilization }),
        ...(scaled
          ? { lastScaleTick: ctx.clock.tick }
          : status.lastScaleTick === undefined
            ? {}
            : { lastScaleTick: status.lastScaleTick }),
      },
    });

    if (deployment.spec.replicas === desired) {
      continue;
    }
    ctx.store.upsert({
      ...deployment,
      spec: { ...deployment.spec, replicas: desired },
      status: {
        replicas: 0,
        readyReplicas: 0,
        updatedReplicas: 0,
        availableReplicas: 0,
      },
    });
  }
}

function averageUtilization(
  ctx: EngineContext,
  deployment: KubeDeployment,
  resource: "cpu" | "memory",
): number | undefined {
  let totalUsage = 0;
  let totalRequest = 0;

  for (const pod of deploymentPods(ctx.store, deployment)) {
    const usage =
      resource === "cpu" ? pod.status.usage?.cpuMillicores : pod.status.usage?.memoryBytes;
    const request = pod.spec.containers.reduce((sum, container) => {
      const value =
        resource === "cpu"
          ? container.resources?.requests?.cpu
          : container.resources?.requests?.memory;
      return (
        sum +
        (value === undefined
          ? 0
          : resource === "cpu"
            ? parseCpuMillis(value)
            : parseMemoryBytes(value))
      );
    }, 0);
    if (usage === undefined || request <= 0) {
      continue;
    }
    totalUsage += usage;
    totalRequest += request;
  }

  return totalRequest === 0 ? undefined : Math.round((totalUsage / totalRequest) * 100);
}

export function reconcileResourceQuotas(ctx: EngineContext): void {
  for (const quota of ctx.store.list<KubeResourceQuota>("ResourceQuota")) {
    const pods = ctx.store
      .list<Pod>("Pod", quota.metadata.namespace)
      .filter((pod) => pod.status.phase !== "Succeeded");
    const used: Record<string, string> = {
      pods: String(pods.length),
      "requests.cpu": `${pods.reduce(
        (sum, pod) =>
          sum +
          pod.spec.containers.reduce((containerSum, container) => {
            const cpu = container.resources?.requests?.cpu;
            return containerSum + (cpu === undefined ? 0 : parseCpuMillis(cpu));
          }, 0),
        0,
      )}m`,
      "requests.memory": `${pods.reduce(
        (sum, pod) =>
          sum +
          pod.spec.containers.reduce((containerSum, container) => {
            const memory = container.resources?.requests?.memory;
            return containerSum + (memory === undefined ? 0 : parseMemoryBytes(memory));
          }, 0),
        0,
      )}`,
    };
    ctx.store.upsert({
      ...quota,
      status: { ...quota.status, used },
    });
  }
}

export function applyLimitRangeDefaults(ctx: EngineContext, pod: Pod): Pod {
  const limitRanges = ctx.store.list<KubeLimitRange>("LimitRange", pod.metadata.namespace);
  if (limitRanges.length === 0) {
    return pod;
  }
  const containerLimits = limitRanges.flatMap((range) =>
    range.spec.limits.filter((limit) => limit.type === "Container"),
  );
  const defaultReqCpu = containerLimits.find((limit) => limit.defaultRequest?.cpu !== undefined)
    ?.defaultRequest?.cpu;
  const defaultReqMem = containerLimits.find((limit) => limit.defaultRequest?.memory !== undefined)
    ?.defaultRequest?.memory;
  const defaultLimCpu = containerLimits.find((limit) => limit.default?.cpu !== undefined)?.default
    ?.cpu;
  const defaultLimMem = containerLimits.find((limit) => limit.default?.memory !== undefined)
    ?.default?.memory;
  let changed = false;
  const containers = pod.spec.containers.map((container) => {
    const requests = container.resources?.requests;
    const limits = container.resources?.limits;
    const addReqCpu = requests?.cpu === undefined && defaultReqCpu !== undefined;
    const addReqMem = requests?.memory === undefined && defaultReqMem !== undefined;
    const addLimCpu = limits?.cpu === undefined && defaultLimCpu !== undefined;
    const addLimMem = limits?.memory === undefined && defaultLimMem !== undefined;
    if (!addReqCpu && !addReqMem && !addLimCpu && !addLimMem) {
      return container;
    }
    changed = true;
    const nextRequests =
      requests !== undefined || addReqCpu || addReqMem
        ? {
            ...(addReqCpu ? { cpu: defaultReqCpu } : {}),
            ...(addReqMem ? { memory: defaultReqMem } : {}),
            ...requests,
          }
        : undefined;
    const nextLimits =
      limits !== undefined || addLimCpu || addLimMem
        ? {
            ...(addLimCpu ? { cpu: defaultLimCpu } : {}),
            ...(addLimMem ? { memory: defaultLimMem } : {}),
            ...limits,
          }
        : undefined;
    return {
      ...container,
      resources: {
        ...container.resources,
        ...(nextRequests === undefined ? {} : { requests: nextRequests }),
        ...(nextLimits === undefined ? {} : { limits: nextLimits }),
      },
    };
  });
  if (!changed) {
    return pod;
  }
  const updated = { ...pod, spec: { ...pod.spec, containers } };
  ctx.store.upsert(updated);
  return updated;
}

export function podSecurityViolation(ctx: EngineContext, pod: Pod): string | undefined {
  const namespace = ctx.store.get<KubeNamespace>("Namespace", pod.metadata.namespace, "");
  const level = namespace?.metadata.labels["pod-security.kubernetes.io/enforce"];
  if (level === "restricted") {
    if (pod.spec.securityContext?.runAsNonRoot !== true) {
      return 'violates PodSecurity "restricted": runAsNonRoot=true is required';
    }
    for (const container of [...(pod.spec.initContainers ?? []), ...pod.spec.containers]) {
      if (container.securityContext?.allowPrivilegeEscalation !== false) {
        return `violates PodSecurity "restricted": container ${container.name} must disable privilege escalation`;
      }
    }
  }
  return undefined;
}

export function quotaError(ctx: EngineContext, pod: Pod): string | undefined {
  const admitted = ctx.store
    .list<Pod>("Pod", pod.metadata.namespace)
    .filter(
      (candidate) =>
        candidate.status.phase !== "Succeeded" &&
        (candidate.status.phase !== "Pending" || candidate.spec.nodeName !== undefined),
    );
  const pods = admitted.some((candidate) => candidate.metadata.name === pod.metadata.name)
    ? admitted
    : [...admitted, pod];
  for (const quota of ctx.store.list<KubeResourceQuota>("ResourceQuota", pod.metadata.namespace)) {
    const hardPods = Number(quota.spec.hard.pods);
    if (!Number.isNaN(hardPods) && pods.length > hardPods) {
      return `exceeded quota: ${quota.metadata.name}, requested: pods=${pods.length}, used: ${hardPods}`;
    }
    const hardCpu = quota.spec.hard["requests.cpu"];
    if (hardCpu !== undefined) {
      const usedCpu = pods.reduce(
        (sum, candidate) =>
          sum +
          candidate.spec.containers.reduce((containerSum, container) => {
            const cpu = container.resources?.requests?.cpu;
            return containerSum + (cpu === undefined ? 0 : parseCpuMillis(cpu));
          }, 0),
        0,
      );
      if (usedCpu > parseCpuMillis(hardCpu)) {
        return `exceeded quota: ${quota.metadata.name}, requested: requests.cpu=${usedCpu}m`;
      }
    }
    const hardMemory = quota.spec.hard["requests.memory"];
    if (hardMemory !== undefined) {
      const usedMemory = pods.reduce(
        (sum, candidate) =>
          sum +
          candidate.spec.containers.reduce((containerSum, container) => {
            const memory = container.resources?.requests?.memory;
            return containerSum + (memory === undefined ? 0 : parseMemoryBytes(memory));
          }, 0),
        0,
      );
      if (usedMemory > parseMemoryBytes(hardMemory)) {
        return `exceeded quota: ${quota.metadata.name}, requested: requests.memory=${usedMemory}`;
      }
    }
  }
  return undefined;
}

export function podFitsNode(ctx: EngineContext, node: KubeNode, pod: Pod): boolean {
  if (node.spec?.unschedulable === true) {
    return false;
  }
  for (const volume of pod.spec.volumes ?? []) {
    const claimName = volume.persistentVolumeClaim?.claimName;
    if (claimName !== undefined) {
      const claim = ctx.store.get<KubePersistentVolumeClaim>(
        "PersistentVolumeClaim",
        claimName,
        pod.metadata.namespace,
      );
      if (claim === undefined || claim.status.phase !== "Bound") {
        return false;
      }
    }
  }
  if (!nodeMatchesPod(node, pod)) {
    return false;
  }

  const nodeTerms =
    pod.spec.affinity?.nodeAffinity?.requiredDuringSchedulingIgnoredDuringExecution
      ?.nodeSelectorTerms;
  if (nodeTerms !== undefined) {
    const matches = nodeTerms.some((term) =>
      (term.matchExpressions ?? []).every((expression) =>
        nodeExpressionMatches(ctx, node, expression),
      ),
    );
    if (!matches) {
      return false;
    }
  }

  const placed = ctx.store
    .list<Pod>("Pod")
    .filter(
      (candidate) =>
        candidate.metadata.name !== pod.metadata.name &&
        candidate.spec.nodeName !== undefined &&
        candidate.metadata.namespace === pod.metadata.namespace,
    );
  const nodeByName = new Map(
    ctx.store.list<KubeNode>("Node").map((candidate) => [candidate.metadata.name, candidate]),
  );
  const matchesTerm = (term: { labelSelector?: Record<string, string>; topologyKey: string }) => {
    const targetTopology = node.metadata.labels[term.topologyKey];
    if (targetTopology === undefined) {
      return false;
    }
    return placed.some((candidate) => {
      if (!matchesLabels(candidate.metadata.labels, term.labelSelector ?? {})) {
        return false;
      }
      const candidateNode = nodeByName.get(candidate.spec.nodeName ?? "");
      return (
        candidateNode !== undefined &&
        candidateNode.metadata.labels[term.topologyKey] === targetTopology
      );
    });
  };

  for (const term of pod.spec.affinity?.podAffinity
    ?.requiredDuringSchedulingIgnoredDuringExecution ?? []) {
    if (!matchesTerm(term)) {
      return false;
    }
  }
  for (const term of pod.spec.affinity?.podAntiAffinity
    ?.requiredDuringSchedulingIgnoredDuringExecution ?? []) {
    if (matchesTerm(term)) {
      return false;
    }
  }

  for (const constraint of pod.spec.topologySpreadConstraints ?? []) {
    if (constraint.whenUnsatisfiable !== "DoNotSchedule") {
      continue;
    }
    const candidateValue = node.metadata.labels[constraint.topologyKey];
    if (candidateValue === undefined) {
      return false;
    }
    const counts = new Map<string, number>();
    for (const candidateNode of nodeByName.values()) {
      if (!candidateNode.status.ready) {
        continue;
      }
      const domainValue = candidateNode.metadata.labels[constraint.topologyKey];
      if (domainValue !== undefined) {
        counts.set(domainValue, 0);
      }
    }
    for (const candidate of placed) {
      if (!matchesLabels(candidate.metadata.labels, constraint.labelSelector ?? {})) {
        continue;
      }
      const candidateNode = nodeByName.get(candidate.spec.nodeName ?? "");
      const value = candidateNode?.metadata.labels[constraint.topologyKey];
      if (value !== undefined) {
        counts.set(value, (counts.get(value) ?? 0) + 1);
      }
    }
    const candidateCount = counts.get(candidateValue) ?? 0;
    const allCounts = [...counts.values()];
    const min = allCounts.length === 0 ? 0 : Math.min(...allCounts);
    if (candidateCount >= min + constraint.maxSkew) {
      return false;
    }
  }

  return true;
}

function nodeExpressionMatches(
  _ctx: EngineContext,
  node: KubeNode,
  expression: NodeSelectorRequirement,
): boolean {
  const value = node.metadata.labels[expression.key];
  if (expression.operator === "Exists") {
    return value !== undefined;
  }
  if (expression.operator === "DoesNotExist") {
    return value === undefined;
  }
  const values = expression.values ?? [];
  return expression.operator === "In"
    ? value !== undefined && values.includes(value)
    : value === undefined || !values.includes(value);
}
