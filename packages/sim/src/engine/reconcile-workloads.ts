import { isPodReady, matchesLabels } from "../selectors";
import type {
  KubeApplication,
  KubeConfigMap,
  KubeCronJob,
  KubeDaemonSet,
  KubeDeployment,
  KubeJob,
  KubeNode,
  KubePodDisruptionBudget,
  KubeReplicaSet,
  KubeStatefulSet,
  KubeWidget,
  Pod,
  PodTemplate,
} from "../types";
import { readManifestSource } from "./apply";
import type { EngineContext } from "./context";
import {
  deploymentPods,
  hashString,
  nodeMatchesPod,
  replicaSetPods,
  replicaSetsFor,
  resolveStrategyCount,
  templateHash,
} from "./helpers";

export function reconcileCronJobs(ctx: EngineContext): void {
  const tick = ctx.clock.tick;
  for (const cronJob of ctx.store.list<KubeCronJob>("CronJob")) {
    const lastSchedule = cronJob.status.lastScheduleTick ?? cronJob.metadata.creationTick;
    if (tick - lastSchedule < cronIntervalTicks(ctx, cronJob.spec.schedule)) {
      continue;
    }
    const jobName = `${cronJob.metadata.name}-${tick}`;
    if (ctx.store.get<KubeJob>("Job", jobName, cronJob.metadata.namespace) === undefined) {
      ctx.store.upsert<KubeJob>({
        apiVersion: "batch/v1",
        kind: "Job",
        metadata: {
          name: jobName,
          namespace: cronJob.metadata.namespace,
          labels: { ...cronJob.metadata.labels, cronjob: cronJob.metadata.name },
          uid: ctx.nextUid("job"),
          resourceVersion: 0,
          creationTick: tick,
        },
        spec: {
          ...cronJob.spec.jobTemplate.spec,
          completions: cronJob.spec.jobTemplate.spec.completions ?? 1,
          parallelism: cronJob.spec.jobTemplate.spec.parallelism ?? 1,
          template: {
            ...cronJob.spec.jobTemplate.spec.template,
            containers: cronJob.spec.jobTemplate.spec.template.containers.map((container) => ({
              ...container,
            })),
            ...(cronJob.spec.jobTemplate.spec.template.initContainers === undefined
              ? {}
              : {
                  initContainers: cronJob.spec.jobTemplate.spec.template.initContainers.map(
                    (container) => ({
                      ...container,
                    }),
                  ),
                }),
          },
        },
        status: { active: 0, succeeded: 0, failed: 0, startTick: tick },
      });
    }
    ctx.store.upsert({
      ...cronJob,
      status: { ...cronJob.status, lastScheduleTick: tick },
    });
  }
}

function cronIntervalTicks(_ctx: EngineContext, schedule: string): number {
  const every = /^@every\s+(\d+)s$/.exec(schedule);
  if (every !== null) {
    return Math.max(1, Number(every[1]));
  }
  if (schedule === "@hourly") {
    return 3600;
  }
  const stepped = /^\*\/(\d+)\s+\*\s+\*\s+\*\s+\*$/.exec(schedule);
  if (stepped !== null) {
    return Math.max(1, Number(stepped[1])) * 60;
  }
  return 60;
}

export function reconcileJobs(ctx: EngineContext): void {
  const tick = ctx.clock.tick;
  for (const job of ctx.store.list<KubeJob>("Job")) {
    const pods = ctx.store
      .list<Pod>("Pod", job.metadata.namespace)
      .filter((pod) => pod.metadata.labels["job-name"] === job.metadata.name);

    for (const pod of pods) {
      if (pod.status.phase === "Running" && tick - pod.metadata.creationTick >= 2) {
        ctx.store.upsert({
          ...pod,
          status: { ...pod.status, phase: "Succeeded" },
        });
      }
    }

    const currentPods = ctx.store
      .list<Pod>("Pod", job.metadata.namespace)
      .filter((pod) => pod.metadata.labels["job-name"] === job.metadata.name);
    const completions = job.spec.completions ?? 1;
    const parallelism = job.spec.parallelism ?? 1;
    const succeeded = currentPods.filter((pod) => pod.status.phase === "Succeeded").length;
    const failed = currentPods.filter((pod) => pod.status.phase === "Failed").length;
    let active = currentPods.filter(
      (pod) => pod.status.phase === "Pending" || pod.status.phase === "Running",
    ).length;

    if (succeeded < completions && active < parallelism) {
      const createCount = Math.max(
        0,
        Math.min(parallelism - active, completions - succeeded - active),
      );
      for (let index = 0; index < createCount; index += 1) {
        createWorkloadPod(
          ctx,
          `${job.metadata.name}-${ctx.nextUid("pod")}`,
          job.metadata.namespace,
          job.spec.template,
          { ...job.metadata.labels, "job-name": job.metadata.name, job: job.metadata.name },
        );
      }
      active += createCount;
    }

    ctx.store.upsert({
      ...job,
      status: {
        ...job.status,
        active,
        succeeded,
        failed,
        startTick: job.status.startTick ?? tick,
        ...(succeeded >= completions ? { completionTick: job.status.completionTick ?? tick } : {}),
      },
    });
  }
}

export function reconcileDaemonSets(ctx: EngineContext): void {
  const readyNodes = ctx.store.list<KubeNode>("Node").filter((node) => node.status.ready);
  for (const daemonSet of ctx.store.list<KubeDaemonSet>("DaemonSet")) {
    const pods = ctx.store
      .list<Pod>("Pod", daemonSet.metadata.namespace)
      .filter((pod) => pod.metadata.labels.daemonset === daemonSet.metadata.name);
    const probePod = {
      spec: {
        containers: daemonSet.spec.template.containers,
        ...(daemonSet.spec.template.nodeSelector === undefined
          ? {}
          : { nodeSelector: daemonSet.spec.template.nodeSelector }),
        ...(daemonSet.spec.template.tolerations === undefined
          ? {}
          : { tolerations: daemonSet.spec.template.tolerations }),
      },
    } as Pod;
    const eligibleNodes = readyNodes.filter((node) => nodeMatchesPod(node, probePod));
    const nodeNames = new Set(eligibleNodes.map((node) => node.metadata.name));

    for (const node of eligibleNodes) {
      const podName = `${daemonSet.metadata.name}-${node.metadata.name}`;
      if (!pods.some((pod) => pod.metadata.name === podName)) {
        createWorkloadPod(
          ctx,
          podName,
          daemonSet.metadata.namespace,
          daemonSet.spec.template,
          {
            ...daemonSet.metadata.labels,
            daemonset: daemonSet.metadata.name,
          },
          node.metadata.name,
        );
      }
    }
    for (const pod of pods) {
      if (pod.spec.nodeName === undefined || !nodeNames.has(pod.spec.nodeName)) {
        ctx.store.delete("Pod", pod.metadata.name, pod.metadata.namespace);
        ctx.events.emit({ type: "pod.deleted", tick: ctx.clock.tick, pod });
      }
    }

    const current = ctx.store
      .list<Pod>("Pod", daemonSet.metadata.namespace)
      .filter((pod) => pod.metadata.labels.daemonset === daemonSet.metadata.name);
    ctx.store.upsert({
      ...daemonSet,
      status: {
        desiredNumberScheduled: eligibleNodes.length,
        currentNumberScheduled: current.length,
        numberReady: current.filter(isPodReady).length,
      },
    });
  }
}

export function reconcileStatefulSets(ctx: EngineContext): void {
  for (const statefulSet of ctx.store.list<KubeStatefulSet>("StatefulSet")) {
    const pods = ctx.store
      .list<Pod>("Pod", statefulSet.metadata.namespace)
      .filter((pod) => pod.metadata.labels.statefulset === statefulSet.metadata.name);

    for (let index = 0; index < statefulSet.spec.replicas; index += 1) {
      const podName = `${statefulSet.metadata.name}-${index}`;
      if (!pods.some((pod) => pod.metadata.name === podName)) {
        createWorkloadPod(ctx, podName, statefulSet.metadata.namespace, statefulSet.spec.template, {
          ...statefulSet.metadata.labels,
          statefulset: statefulSet.metadata.name,
          "apps.kubernetes.io/pod-index": String(index),
        });
      }
    }
    for (const pod of pods) {
      const index = Number(pod.metadata.labels["apps.kubernetes.io/pod-index"]);
      if (Number.isNaN(index) || index >= statefulSet.spec.replicas) {
        ctx.store.delete("Pod", pod.metadata.name, pod.metadata.namespace);
        ctx.events.emit({ type: "pod.deleted", tick: ctx.clock.tick, pod });
      }
    }

    const current = ctx.store
      .list<Pod>("Pod", statefulSet.metadata.namespace)
      .filter((pod) => pod.metadata.labels.statefulset === statefulSet.metadata.name);
    ctx.store.upsert({
      ...statefulSet,
      status: {
        replicas: current.length,
        readyReplicas: current.filter(isPodReady).length,
      },
    });
  }
}

function createWorkloadPod(
  ctx: EngineContext,
  name: string,
  namespace: string,
  template: PodTemplate,
  labels: Record<string, string>,
  nodeName?: string,
): void {
  const pod: Pod = {
    apiVersion: "v1",
    kind: "Pod",
    metadata: {
      name,
      namespace,
      labels: { ...template.labels, ...labels },
      uid: ctx.nextUid("pod"),
      resourceVersion: 0,
      creationTick: ctx.clock.tick,
    },
    spec: {
      ...(nodeName === undefined ? {} : { nodeName }),
      containers: template.containers.map((container) => ({ ...container })),
      ...(template.initContainers === undefined
        ? {}
        : { initContainers: template.initContainers.map((container) => ({ ...container })) }),
      ...(template.serviceAccountName === undefined
        ? {}
        : { serviceAccountName: template.serviceAccountName }),
      ...(template.volumes === undefined ? {} : { volumes: structuredClone(template.volumes) }),
      ...(template.affinity === undefined ? {} : { affinity: template.affinity }),
      ...(template.topologySpreadConstraints === undefined
        ? {}
        : { topologySpreadConstraints: template.topologySpreadConstraints }),
      ...(template.nodeSelector === undefined ? {} : { nodeSelector: template.nodeSelector }),
      ...(template.tolerations === undefined ? {} : { tolerations: template.tolerations }),
      ...(template.securityContext === undefined
        ? {}
        : { securityContext: template.securityContext }),
    },
    status: {
      phase: "Pending",
      ...(nodeName === undefined ? {} : { podIP: ctx.nextPodIp() }),
    },
  };
  const stored = ctx.store.upsert(pod);
  ctx.events.emit({ type: "pod.created", tick: ctx.clock.tick, pod: stored });
}

export function reconcileWidgets(ctx: EngineContext): void {
  for (const widget of ctx.store.list<KubeWidget>("Widget")) {
    const childName = `${widget.metadata.name}-config`;
    const child = ctx.store.get<KubeConfigMap>("ConfigMap", childName, widget.metadata.namespace);
    const data = { size: String(widget.spec.size), color: widget.spec.color };
    if (child === undefined) {
      ctx.store.upsert<KubeConfigMap>({
        apiVersion: "v1",
        kind: "ConfigMap",
        metadata: {
          name: childName,
          namespace: widget.metadata.namespace,
          labels: { "app.kubernetes.io/managed-by": "widget-operator" },
          uid: ctx.nextUid("configmap"),
          resourceVersion: 0,
          creationTick: ctx.clock.tick,
        },
        data,
      });
    } else if (child.data.size !== data.size || child.data.color !== data.color) {
      ctx.store.upsert({ ...child, data });
    }
    if (widget.status?.phase !== "Ready") {
      ctx.store.upsert({ ...widget, status: { phase: "Ready" } });
    }
  }
}

export function reconcileApplications(ctx: EngineContext): void {
  for (const application of ctx.store.list<KubeApplication>("Application")) {
    const source = readManifestSource(ctx, application.source.path);
    if (source === undefined || application.lastAppliedHash === undefined) {
      continue;
    }
    if (hashString(source).toString(36) !== application.lastAppliedHash) {
      ctx.store.upsert({
        ...application,
        syncStatus: "OutOfSync",
        healthStatus: "Progressing",
      });
    }
  }
}

export function reconcileDeployments(ctx: EngineContext): void {
  const tick = ctx.clock.tick;

  for (const deployment of ctx.store.list<KubeDeployment>("Deployment")) {
    const replicaSets = replicaSetsFor(ctx.store, deployment);
    const hash = templateHash(deployment.spec.template);
    let current = replicaSets.find(
      (replicaSet) => replicaSet.metadata.labels["pod-template-hash"] === hash,
    );

    if (current === undefined) {
      const revision =
        Math.max(0, ...replicaSets.map((replicaSet) => replicaSet.spec.revision)) + 1;
      current = ctx.store.upsert<KubeReplicaSet>({
        apiVersion: "apps/v1",
        kind: "ReplicaSet",
        metadata: {
          name: `${deployment.metadata.name}-${hash}`,
          namespace: deployment.metadata.namespace,
          labels: {
            app: deployment.spec.template.labels.app ?? deployment.metadata.name,
            deployment: deployment.metadata.name,
            "pod-template-hash": hash,
          },
          uid: ctx.nextUid("replicaset"),
          resourceVersion: 0,
          creationTick: tick,
        },
        spec: {
          replicas: 0,
          revision,
          template: deployment.spec.template,
        },
        status: { replicas: 0, readyReplicas: 0 },
      });
    }

    const oldReplicaSets = replicaSets.filter(
      (replicaSet) =>
        replicaSet.metadata.name !== current.metadata.name && replicaSet.spec.replicas > 0,
    );
    const rolling = oldReplicaSets.length > 0 && deployment.spec.replicas > 0;
    const recreate = deployment.spec.strategy?.type === "Recreate";
    const maxSurge = resolveStrategyCount(
      deployment.spec.strategy?.rollingUpdate?.maxSurge,
      deployment.spec.replicas,
      1,
    );
    const maxUnavailable = resolveStrategyCount(
      deployment.spec.strategy?.rollingUpdate?.maxUnavailable,
      deployment.spec.replicas,
      0,
    );
    const oldPodsCount = oldReplicaSets.reduce(
      (sum, rs) => sum + replicaSetPods(ctx.store, rs).length,
      0,
    );
    const currentReady = replicaSetPods(ctx.store, current).filter(isPodReady).length;
    const currentReplicas = rolling
      ? recreate
        ? oldPodsCount > 0
          ? 0
          : deployment.spec.replicas
        : Math.min(deployment.spec.replicas, Math.max(1, currentReady + Math.max(1, maxSurge)))
      : deployment.spec.replicas;

    ctx.store.upsert({
      ...current,
      spec: {
        ...current.spec,
        replicas: currentReplicas,
        template: deployment.spec.template,
      },
    });

    let oldBudget = rolling
      ? recreate
        ? 0
        : Math.max(
            0,
            Math.min(
              deployment.spec.replicas + maxSurge - currentReplicas,
              deployment.spec.replicas - maxUnavailable - currentReady,
            ),
          )
      : 0;
    for (const replicaSet of replicaSets) {
      if (
        replicaSet.metadata.name === current.metadata.name ||
        replicaSet.metadata.namespace !== current.metadata.namespace
      ) {
        continue;
      }
      const replicas = Math.min(replicaSet.spec.replicas, oldBudget);
      oldBudget -= replicas;
      if (replicaSet.spec.replicas !== replicas) {
        ctx.store.upsert({ ...replicaSet, spec: { ...replicaSet.spec, replicas } });
      }
    }
  }
}

export function reconcileReplicaSets(ctx: EngineContext): void {
  const tick = ctx.clock.tick;

  for (const replicaSet of ctx.store.list<KubeReplicaSet>("ReplicaSet")) {
    const pods = replicaSetPods(ctx.store, replicaSet);

    if (pods.length < replicaSet.spec.replicas) {
      for (let index = pods.length; index < replicaSet.spec.replicas; index += 1) {
        const pod: Pod = {
          apiVersion: "v1",
          kind: "Pod",
          metadata: {
            name: `${replicaSet.metadata.name}-${ctx.nextUid("pod")}`,
            namespace: replicaSet.metadata.namespace,
            labels: { ...replicaSet.spec.template.labels, ...replicaSet.metadata.labels },
            uid: ctx.nextUid("pod"),
            resourceVersion: 0,
            creationTick: tick,
          },
          spec: {
            containers: replicaSet.spec.template.containers.map((container) => ({
              ...container,
            })),
            ...(replicaSet.spec.template.initContainers === undefined
              ? {}
              : {
                  initContainers: replicaSet.spec.template.initContainers.map((container) => ({
                    ...container,
                  })),
                }),
            ...(replicaSet.spec.template.serviceAccountName === undefined
              ? {}
              : { serviceAccountName: replicaSet.spec.template.serviceAccountName }),
            ...(replicaSet.spec.template.volumes === undefined
              ? {}
              : { volumes: structuredClone(replicaSet.spec.template.volumes) }),
            ...(replicaSet.spec.template.affinity === undefined
              ? {}
              : { affinity: replicaSet.spec.template.affinity }),
            ...(replicaSet.spec.template.topologySpreadConstraints === undefined
              ? {}
              : {
                  topologySpreadConstraints: replicaSet.spec.template.topologySpreadConstraints,
                }),
            ...(replicaSet.spec.template.nodeSelector === undefined
              ? {}
              : { nodeSelector: replicaSet.spec.template.nodeSelector }),
            ...(replicaSet.spec.template.tolerations === undefined
              ? {}
              : { tolerations: replicaSet.spec.template.tolerations }),
            ...(replicaSet.spec.template.securityContext === undefined
              ? {}
              : { securityContext: replicaSet.spec.template.securityContext }),
          },
          status: { phase: "Pending" },
        };
        const stored = ctx.store.upsert(pod);
        ctx.events.emit({ type: "pod.created", tick, pod: stored });
      }
    }

    for (const pod of pods.slice(replicaSet.spec.replicas)) {
      ctx.store.delete("Pod", pod.metadata.name, pod.metadata.namespace);
      ctx.events.emit({ type: "pod.deleted", tick, pod });
    }

    const currentPods = replicaSetPods(ctx.store, replicaSet);
    ctx.store.upsert({
      ...replicaSet,
      status: {
        replicas: currentPods.length,
        readyReplicas: currentPods.filter(isPodReady).length,
      },
    });
  }
}

export function updateDeploymentStatuses(ctx: EngineContext): void {
  for (const deployment of ctx.store.list<KubeDeployment>("Deployment")) {
    const pods = deploymentPods(ctx.store, deployment);
    ctx.store.upsert({
      ...deployment,
      status: {
        replicas: pods.length,
        readyReplicas: pods.filter(isPodReady).length,
        updatedReplicas: pods.length,
        availableReplicas: pods.filter(isPodReady).length,
      },
    });
  }
}

export function reconcilePodDisruptionBudgets(ctx: EngineContext): void {
  for (const budget of ctx.store.list<KubePodDisruptionBudget>("PodDisruptionBudget")) {
    const pods = ctx.store
      .list<Pod>("Pod", budget.metadata.namespace)
      .filter(
        (pod) =>
          pod.status.phase !== "Succeeded" &&
          pod.status.phase !== "Failed" &&
          matchesLabels(pod.metadata.labels, budget.spec.selector),
      );
    const currentHealthy = pods.filter(isPodReady).length;
    const minAvailable =
      typeof budget.spec.minAvailable === "string" && budget.spec.minAvailable.endsWith("%")
        ? Math.ceil((pods.length * Number(budget.spec.minAvailable.slice(0, -1))) / 100)
        : Number(budget.spec.minAvailable ?? 0);
    const maxUnavailable =
      typeof budget.spec.maxUnavailable === "string" && budget.spec.maxUnavailable.endsWith("%")
        ? Math.ceil((pods.length * Number(budget.spec.maxUnavailable.slice(0, -1))) / 100)
        : Number(budget.spec.maxUnavailable ?? 0);
    const desiredHealthy =
      budget.spec.minAvailable !== undefined
        ? minAvailable
        : Math.max(0, pods.length - maxUnavailable);
    ctx.store.upsert({
      ...budget,
      status: {
        currentHealthy,
        desiredHealthy,
        disruptionsAllowed: Math.max(0, currentHealthy - desiredHealthy),
      },
    });
  }
}
