import { VirtualClock } from "./clock";
import { executeApply, executeArgocd, executeHelm, executeKustomize } from "./engine/apply";
import { executeCrictl, executeEtcdctl, executeKubeadm } from "./engine/cluster-admin";
import {
  executeAuth,
  executeCordon,
  executeCreateConfigMap,
  executeCreateDeployment,
  executeCreateIngress,
  executeCreateJob,
  executeCreateSecret,
  executeDelete,
  executeDrain,
  executeEdit,
  executeExec,
  executeExpose,
  executeLogs,
  executePatch,
  executeRollout,
  executeRun,
  executeScale,
  executeSetEnv,
  executeSetImage,
  executeTaint,
} from "./engine/commands";
import type { EngineContext } from "./engine/context";
import { executeDescribe } from "./engine/describe";
import { executeGet, executeTop } from "./engine/get";
import { HELP, normalizeManifest } from "./engine/helpers";
import { reconcilePodHealth } from "./engine/reconcile-health";
import {
  applyLimitRangeDefaults,
  podFitsNode,
  podSecurityViolation,
  quotaError,
  reconcileAutoscalers,
  reconcileResourceQuotas,
} from "./engine/reconcile-scheduling";
import { reconcileStorage } from "./engine/reconcile-storage";
import {
  reconcileApplications,
  reconcileCronJobs,
  reconcileDaemonSets,
  reconcileDeployments,
  reconcileJobs,
  reconcilePodDisruptionBudgets,
  reconcileReplicaSets,
  reconcileStatefulSets,
  reconcileWidgets,
  updateDeploymentStatuses,
} from "./engine/reconcile-workloads";
import { EventBus } from "./events";
import { type ParsedCommand, parseCommand } from "./kubectl";
import { ClusterStore } from "./store";
import type { CommandResult, KubeNode, KubeObject, Pod, Scenario } from "./types";

export interface SimEngineOptions {
  intervalMs?: number;
}

export class SimEngine {
  readonly store = new ClusterStore();
  readonly clock: VirtualClock;
  readonly events = new EventBus();
  #commands: ParsedCommand[] = [];
  #uid = 0;
  #ipCounter = 0;
  #serviceCounter = 0;
  #nodePortCounter = 30000;
  #files: Record<string, string> = {};
  readonly #ctx: EngineContext;

  constructor(options: SimEngineOptions = {}) {
    this.clock = new VirtualClock(options.intervalMs ?? 500);
    this.#ctx = {
      store: this.store,
      clock: this.clock,
      events: this.events,
      get files() {
        return engineFiles();
      },
      nextUid: (prefix) => this.#nextUid(prefix),
      nextPodIp: () => {
        this.#ipCounter += 1;
        return `10.244.0.${this.#ipCounter}`;
      },
      nextServiceIp: () => {
        this.#serviceCounter += 1;
        return `10.96.${Math.floor((this.#serviceCounter - 1) / 254)}.${((this.#serviceCounter - 1) % 254) + 1}`;
      },
      nextNodePort: () => this.#nextNodePort(),
      customKind: (resource) => this.#customKind(resource),
      seedObject: (raw) => this.#seedObject(raw),
      reconcile: () => this.#reconcile(),
    };
    const engineFiles = () => this.#files;
    this.clock.onTick(() => {
      this.#reconcile();
    });
  }

  get commands(): readonly ParsedCommand[] {
    return this.#commands;
  }

  listFiles(): string[] {
    return Object.keys(this.#files).sort();
  }

  readFile(path: string): string | undefined {
    return this.#files[path];
  }

  writeFile(path: string, content: string): void {
    const trimmed = path.trim();
    if (trimmed.length === 0) {
      return;
    }
    this.#files[trimmed] = content;
  }

  seed(scenario: Scenario): void {
    this.#files = { ...(scenario.files ?? {}) };
    for (const node of scenario.nodes) {
      const kubeNode: KubeNode = {
        apiVersion: "v1",
        kind: "Node",
        metadata: {
          name: node.name,
          namespace: "",
          labels: { "kubernetes.io/hostname": node.name, ...node.labels },
          uid: this.#nextUid("node"),
          resourceVersion: 0,
          creationTick: this.clock.tick,
        },
        ...(node.taints === undefined && node.unschedulable === undefined
          ? {}
          : {
              spec: {
                ...(node.taints === undefined ? {} : { taints: node.taints }),
                ...(node.unschedulable === undefined ? {} : { unschedulable: node.unschedulable }),
              },
            }),
        status: {
          ready: true,
          allocatable: {
            cpu: node.cpu ?? "4",
            memory: node.memory ?? "8Gi",
          },
        },
      };

      this.store.upsert(kubeNode);
    }

    for (const raw of scenario.objects ?? []) {
      this.#seedObject(raw);
    }
  }

  #seedObject(raw: unknown): void {
    if (typeof raw !== "object" || raw === null) {
      return;
    }

    const manifest = structuredClone(raw) as Record<string, unknown>;
    const kind = manifest.kind;
    const metadata = manifest.metadata;
    if (typeof kind !== "string" || typeof metadata !== "object" || metadata === null) {
      return;
    }

    const meta = metadata as Record<string, unknown>;
    const name = meta.name;
    if (typeof name !== "string" || name.length === 0) {
      return;
    }

    const clusterScoped =
      kind === "Namespace" ||
      kind === "Node" ||
      kind === "PersistentVolume" ||
      kind === "StorageClass" ||
      kind === "ClusterRole" ||
      kind === "ClusterRoleBinding" ||
      kind === "GatewayClass";
    const namespace = clusterScoped
      ? ""
      : typeof meta.namespace === "string"
        ? meta.namespace
        : "default";
    const labels =
      typeof meta.labels === "object" && meta.labels !== null
        ? (meta.labels as Record<string, string>)
        : {};

    if (kind === "Pod") {
      manifest.status ??= { phase: "Pending" };
    } else if (kind === "Deployment") {
      manifest.status ??= {
        replicas: 0,
        readyReplicas: 0,
        updatedReplicas: 0,
        availableReplicas: 0,
      };
      const spec = manifest.spec as Record<string, unknown> | undefined;
      if (spec !== undefined) {
        spec.replicas ??= 1;
      }
    } else if (kind === "DaemonSet") {
      manifest.status ??= { desiredNumberScheduled: 0, currentNumberScheduled: 0, numberReady: 0 };
    } else if (kind === "StatefulSet") {
      manifest.status ??= { replicas: 0, readyReplicas: 0 };
      const spec = manifest.spec as Record<string, unknown> | undefined;
      if (spec !== undefined) {
        spec.replicas ??= 1;
      }
    } else if (kind === "Job") {
      manifest.status ??= { active: 0, succeeded: 0, failed: 0 };
      const spec = manifest.spec as Record<string, unknown> | undefined;
      if (spec !== undefined) {
        spec.completions ??= 1;
        spec.parallelism ??= 1;
      }
    } else if (kind === "CronJob") {
      manifest.status ??= {};
    } else if (kind === "HorizontalPodAutoscaler") {
      manifest.status ??= { currentReplicas: 0, desiredReplicas: 0 };
    } else if (kind === "PodDisruptionBudget") {
      manifest.status ??= { currentHealthy: 0, desiredHealthy: 0, disruptionsAllowed: 0 };
    } else if (kind === "ResourceQuota") {
      manifest.status ??= {};
    } else if (kind === "PersistentVolume") {
      manifest.status ??= { phase: "Available" };
    } else if (kind === "PersistentVolumeClaim") {
      manifest.status ??= { phase: "Pending" };
    } else if (kind === "Namespace") {
      manifest.status ??= { phase: "Active" };
    }

    normalizeManifest(manifest);

    const object = {
      apiVersion: "v1",
      ...manifest,
      kind,
      metadata: {
        name,
        namespace,
        labels,
        uid: this.#nextUid(kind.toLowerCase()),
        resourceVersion: 0,
        creationTick: this.clock.tick,
      },
    } as KubeObject;

    this.store.upsert(object);
  }

  start(): void {
    this.clock.start();
  }

  pause(): void {
    this.clock.stop();
  }

  step(): void {
    this.clock.advance();
  }

  followLogs(input: string, onLine: (line: string) => void): (() => void) | undefined {
    const parsed = parseCommand(input);
    if ("error" in parsed || parsed.verb !== "logs" || !parsed.follow) {
      return undefined;
    }
    const pod = this.store.get<Pod>("Pod", parsed.name, parsed.namespace);
    if (pod === undefined) {
      return undefined;
    }
    if (parsed.container !== undefined) {
      if (!pod.spec.containers.some((container) => container.name === parsed.container)) {
        return undefined;
      }
    } else if (pod.spec.containers.length > 1) {
      return undefined;
    }

    this.#commands.push(parsed);
    const uid = pod.metadata.uid;
    let cursor = 0;
    let unsubscribe: (() => void) | undefined;
    const emit = () => {
      const current = this.store.get<Pod>("Pod", parsed.name, parsed.namespace);
      if (current === undefined || current.metadata.uid !== uid) {
        unsubscribe?.();
        return;
      }
      const logs = current.logs ?? [];
      for (; cursor < logs.length; cursor += 1) {
        const line = logs[cursor];
        if (line !== undefined) {
          onLine(line);
        }
      }
    };
    emit();
    unsubscribe = this.clock.onTick(emit);
    return unsubscribe;
  }

  execute(input: string): CommandResult {
    const parsed = parseCommand(input);

    if ("error" in parsed) {
      return { ok: false, output: `error: ${parsed.error}` };
    }

    const result = this.#execute(parsed);

    if (result.ok) {
      this.#commands.push(parsed);
    }

    return result;
  }

  /**
   * Read-only inspection helper used by UI surfaces (e.g. ClusterMap) to render
   * live `describe` or `logs` output without mutating recorded command history.
   */
  inspect(input: string): CommandResult {
    const parsed = parseCommand(input);
    if ("error" in parsed) {
      return { ok: false, output: `error: ${parsed.error}` };
    }
    const readOnly =
      parsed.verb === "get" ||
      parsed.verb === "describe" ||
      parsed.verb === "logs" ||
      parsed.verb === "top" ||
      parsed.verb === "auth" ||
      parsed.verb === "help" ||
      parsed.verb === "kustomize" ||
      (parsed.verb === "helm" &&
        (parsed.action === "list" || parsed.action === "status" || parsed.action === "history")) ||
      (parsed.verb === "argocd" && (parsed.action === "list" || parsed.action === "get")) ||
      parsed.verb === "crictl" ||
      (parsed.verb === "etcdctl" && parsed.action === "snapshot-status") ||
      (parsed.verb === "kubeadm" &&
        (parsed.action === "version" || parsed.action === "upgrade-plan"));
    if (!readOnly) {
      return { ok: false, output: `error: inspect only supports read-only commands` };
    }
    return this.#execute(parsed);
  }

  #execute(parsed: ParsedCommand): CommandResult {
    switch (parsed.verb) {
      case "help":
        return { ok: true, output: HELP };
      case "get":
        return executeGet(this.#ctx, parsed);
      case "run":
        return executeRun(this.#ctx, parsed);
      case "create":
        if (parsed.resource === "ingresses") {
          return executeCreateIngress(this.#ctx, parsed);
        }
        if (parsed.resource === "configmaps") {
          return executeCreateConfigMap(this.#ctx, parsed);
        }
        if (parsed.resource === "secrets") {
          return executeCreateSecret(this.#ctx, parsed);
        }
        if (parsed.resource === "jobs") {
          return executeCreateJob(this.#ctx, parsed);
        }
        return executeCreateDeployment(this.#ctx, parsed);
      case "top":
        return executeTop(this.#ctx, parsed);
      case "exec":
        return executeExec(this.#ctx, parsed);
      case "logs":
        return executeLogs(this.#ctx, parsed);
      case "auth":
        return executeAuth(this.#ctx, parsed);
      case "helm":
        return executeHelm(this.#ctx, parsed);
      case "argocd":
        return executeArgocd(this.#ctx, parsed);
      case "kustomize":
        return executeKustomize(this.#ctx, parsed);
      case "apply":
        return executeApply(this.#ctx, parsed);
      case "expose":
        return executeExpose(this.#ctx, parsed);
      case "scale":
        return executeScale(this.#ctx, parsed);
      case "set":
        return parsed.action === "env"
          ? executeSetEnv(this.#ctx, parsed)
          : executeSetImage(this.#ctx, parsed);
      case "rollout":
        return executeRollout(this.#ctx, parsed);
      case "patch":
        return executePatch(this.#ctx, parsed);
      case "cordon":
      case "uncordon":
        return executeCordon(this.#ctx, parsed);
      case "drain":
        return executeDrain(this.#ctx, parsed);
      case "taint":
        return executeTaint(this.#ctx, parsed);
      case "etcdctl":
        return executeEtcdctl(this.#ctx, parsed);
      case "kubeadm":
        return executeKubeadm(this.#ctx, parsed);
      case "crictl":
        return executeCrictl(this.#ctx, parsed);
      case "edit":
        return executeEdit(this.#ctx, parsed);
      case "delete":
        return executeDelete(this.#ctx, parsed);
      case "describe":
        return executeDescribe(this.#ctx, parsed);
    }
  }

  #reconcile(): void {
    const readyNodes = this.store.list<KubeNode>("Node").filter((node) => node.status.ready);
    const tick = this.clock.tick;

    reconcileWidgets(this.#ctx);
    reconcileApplications(this.#ctx);
    reconcileAutoscalers(this.#ctx);
    reconcileCronJobs(this.#ctx);
    reconcileJobs(this.#ctx);
    reconcileDaemonSets(this.#ctx);
    reconcileStatefulSets(this.#ctx);
    reconcileDeployments(this.#ctx);
    reconcileReplicaSets(this.#ctx);
    reconcileStorage(this.#ctx);

    for (const original of this.store.list<Pod>("Pod")) {
      let pod = original;
      if (pod.status.phase !== "Pending") {
        continue;
      }

      pod = applyLimitRangeDefaults(this.#ctx, pod);
      const securityError = podSecurityViolation(this.#ctx, pod);
      if (securityError !== undefined) {
        this.store.upsert({
          ...pod,
          status: { ...pod.status, phase: "Pending", message: securityError },
        });
        continue;
      }
      const quotaViolation = quotaError(this.#ctx, pod);
      if (quotaViolation !== undefined) {
        this.store.upsert({
          ...pod,
          status: { ...pod.status, phase: "Pending", message: quotaViolation },
        });
        continue;
      }

      if (pod.spec.nodeName === undefined) {
        const eligible = readyNodes
          .filter((candidate) => podFitsNode(this.#ctx, candidate, pod))
          .sort((left, right) => {
            const leftCount = this.store
              .list<Pod>("Pod")
              .filter((candidate) => candidate.spec.nodeName === left.metadata.name).length;
            const rightCount = this.store
              .list<Pod>("Pod")
              .filter((candidate) => candidate.spec.nodeName === right.metadata.name).length;
            return leftCount - rightCount;
          });
        const readyNode = eligible[0];

        if (readyNode === undefined) {
          const unavailable: Pod = {
            ...pod,
            status: {
              ...pod.status,
              phase: "Pending",
              message:
                readyNodes.length === 0
                  ? "0 nodes are available"
                  : `${readyNodes.length} nodes are available, but none match the Pod's selector, affinity, or tolerations`,
            },
          };
          this.store.upsert(unavailable);
          continue;
        }

        this.#ipCounter += 1;
        const scheduled: Pod = {
          ...pod,
          spec: { ...pod.spec, nodeName: readyNode.metadata.name },
          status: {
            ...pod.status,
            phase: "Pending",
            message: `Scheduled on ${readyNode.metadata.name}`,
            podIP: `10.244.0.${this.#ipCounter}`,
          },
        };

        const stored = this.store.upsert(scheduled);

        this.events.emit({ type: "pod.scheduled", tick, pod: stored });
        continue;
      }

      if (
        pod.spec.initContainers !== undefined &&
        pod.spec.initContainers.length > 0 &&
        pod.status.initialized !== true
      ) {
        this.store.upsert({
          ...pod,
          status: {
            ...pod.status,
            phase: "Pending",
            message: `Init:0/${pod.spec.initContainers.length}`,
            initialized: true,
          },
        });
        continue;
      }

      const running: Pod = {
        ...pod,
        status: {
          ...pod.status,
          phase: "Running",
          podIP: pod.status.podIP ?? this.#ctx.nextPodIp(),
          containerStatuses:
            pod.status.containerStatuses ??
            pod.spec.containers.map((container) => ({
              name: container.name,
              ready: container.readinessProbe === undefined && container.startupProbe === undefined,
              restartCount: 0,
              state: "running",
            })),
          ...(pod.status.conditions !== undefined ||
          !pod.spec.containers.some(
            (container) =>
              container.readinessProbe !== undefined || container.startupProbe !== undefined,
          )
            ? {}
            : {
                conditions: [
                  {
                    type: "Ready",
                    status: "False",
                    reason: "ContainersNotReady",
                    message: "containers with unready status",
                  },
                ],
              }),
        },
      };

      const stored = this.store.upsert(running);

      this.events.emit({ type: "pod.running", tick, pod: stored });
    }

    for (const pod of this.store.list<Pod>("Pod")) {
      if (pod.status.phase === "Running") {
        reconcilePodHealth(this.#ctx, pod);
      }
    }

    updateDeploymentStatuses(this.#ctx);
    reconcilePodDisruptionBudgets(this.#ctx);
    reconcileResourceQuotas(this.#ctx);
  }

  #customKind(resource: string): string {
    const base = resource.split(".")[0] ?? resource;
    const singular = base.endsWith("s") ? base.slice(0, -1) : base;
    return `${singular.charAt(0).toUpperCase()}${singular.slice(1)}`;
  }

  #nextNodePort(): number {
    this.#nodePortCounter += 1;
    return this.#nodePortCounter;
  }

  #nextUid(prefix: string): string {
    this.#uid += 1;
    return `${prefix}-${this.#uid.toString(36)}`;
  }
}
