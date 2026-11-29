import type { ClusterStore } from "../store";
import type {
  CommandResult,
  KubeDeployment,
  KubeHorizontalPodAutoscaler,
  KubeNode,
  KubeReplicaSet,
  Pod,
  PodTemplate,
} from "../types";

export const HELP = `kubectl controls the Kubelab simulated cluster.

Supported in this scaffold:
  kubectl get pods|deployments|replicasets|services|endpoints|ingresses|configmaps|secrets
  kubectl get pv|pvc|storageclass|networkpolicy|serviceaccount|role|rolebinding|namespace|hpa|events
  kubectl get nodes [name] [-o yaml]
  kubectl top pods|nodes
  kubectl run <name> --image=<image> [--labels=key=value]
  kubectl create deployment <name> --image=<image> [--replicas=N]
  kubectl create configmap <name> --from-literal=KEY=VALUE
  kubectl create secret generic <name> --from-literal=KEY=VALUE
  kubectl create ingress <name> --rule=host/path=service:port
  kubectl exec <pod> [-n ns] -- <command> [args...]
  kubectl logs <pod> [-c container] [-n ns]
  kubectl auth can-i <verb> <resource> [--as=<subject>]
  kubectl expose deployment|pod <name> --port=80 [--type=ClusterIP]
  kubectl scale deployment <name> --replicas=N
  kubectl set image deployment/<name> <container>=<image>
  kubectl set env deployment/<name> --from=configmap|secret/<name>
  kubectl rollout status|undo deployment/<name>
  kubectl apply -f <file> | -k <dir>
  kubectl describe pod|deployment|service|ingress|node|pvc|networkpolicy|role|rolebinding|namespace|hpa <name>
  helm list|status|history
  argocd app list|get
  kubectl kustomize <dir>
  kubectl delete pod|deployment|service|ingress|configmap|secret <name>
  kubectl help

Coming next: apply, volumes, storage, ingress backends.`;

export function encodeBase64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

export function decodeBase64(value: string): string {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new TextDecoder().decode(bytes);
}

export function matchesIngressPath(rulePath: string, requestPath: string): boolean {
  if (rulePath === "/") {
    return true;
  }
  if (requestPath === rulePath) {
    return true;
  }
  return requestPath.startsWith(rulePath.endsWith("/") ? rulePath : `${rulePath}/`);
}

export function formatLabels(labels: Record<string, string>): string {
  const entries = Object.entries(labels).sort(([left], [right]) => left.localeCompare(right));
  return entries.length === 0
    ? "<none>"
    : entries.map(([key, value]) => `${key}=${value}`).join(",");
}

export function templateHash(template: PodTemplate): string {
  const containers = template.containers
    .map((container) => {
      const env = (container.env ?? [])
        .map((variable) => `${variable.name}=${variable.value}`)
        .join("&");
      const envFrom = (container.envFrom ?? [])
        .map((source) => `${source.kind}:${source.name}`)
        .join("&");
      return `${container.name}:${container.image}[${env}][${envFrom}]`;
    })
    .join(",");
  const labels = Object.entries(template.labels)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join(",");
  const text = `${labels}|${containers}`;
  let hash = 2166136261;

  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(36).slice(0, 6);
}

export function toleratesTaint(
  pod: Pod,
  taint: { key: string; value?: string; effect: string },
): boolean {
  if (taint.effect !== "NoSchedule" && taint.effect !== "NoExecute") {
    return true;
  }

  return (pod.spec.tolerations ?? []).some((toleration) => {
    if (toleration.effect !== undefined && toleration.effect !== taint.effect) {
      return false;
    }
    if (toleration.operator === "Exists") {
      return toleration.key === undefined || toleration.key === taint.key;
    }
    return (
      toleration.key === taint.key &&
      (toleration.value === undefined || toleration.value === taint.value)
    );
  });
}

export function nodeMatchesPod(node: KubeNode, pod: Pod): boolean {
  const selector = pod.spec.nodeSelector ?? {};
  if (!Object.entries(selector).every(([key, value]) => node.metadata.labels[key] === value)) {
    return false;
  }
  return (node.spec?.taints ?? []).every((taint) => toleratesTaint(pod, taint));
}

export function resolveStrategyCount(
  value: number | string | undefined,
  desired: number,
  fallback: number,
): number {
  if (value === undefined) {
    return fallback;
  }
  if (typeof value === "number") {
    return Math.max(0, value);
  }
  const percent = /^(\d+)%$/.exec(value);
  if (percent !== null) {
    return Math.max(0, Math.ceil((desired * Number(percent[1])) / 100));
  }
  const parsed = Number(value);
  return Number.isNaN(parsed) ? fallback : Math.max(0, parsed);
}

export function ipInCidr(ip: string, cidr: string): boolean {
  const [network, bitsText] = cidr.split("/");
  if (network === undefined || bitsText === undefined || bitsText.length === 0) {
    return false;
  }
  const bits = Number(bitsText);
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) {
    return false;
  }
  const ipParts = ip.split(".").map(Number);
  const networkParts = network.split(".").map(Number);
  if (ipParts.length !== 4 || networkParts.length !== 4) {
    return false;
  }
  const ipValue = ipParts.reduce((value, part) => (value << 8) | part, 0) >>> 0;
  const networkValue = networkParts.reduce((value, part) => (value << 8) | part, 0) >>> 0;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (ipValue & mask) === (networkValue & mask);
}

export function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function parseCpuMillis(value: string): number {
  if (value.endsWith("m")) {
    return Number(value.slice(0, -1)) || 1000;
  }
  return (Number(value) || 1) * 1000;
}

export function parseMemoryBytes(value: string): number {
  const units: Record<string, number> = {
    Ki: 1024,
    Mi: 1024 ** 2,
    Gi: 1024 ** 3,
    Ti: 1024 ** 4,
  };
  const match = /^(\d+(?:\.\d+)?)([KMGT]i)?$/.exec(value);
  if (match === null) {
    return 1024 ** 3;
  }
  return Number(match[1]) * (match[2] === undefined ? 1 : (units[match[2]] ?? 1));
}

export function formatTable(headers: string[], rows: string[][]): string {
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...rows.map((row) => (row[index] ?? "").length)),
  );

  const renderRow = (row: string[]): string =>
    row
      .map((cell, index) => (cell ?? "").padEnd(widths[index] ?? 0))
      .join("   ")
      .trimEnd();

  return [renderRow(headers), ...rows.map(renderRow)].join("\n");
}

export function notFound(resource: string, name: string): CommandResult {
  return {
    ok: false,
    output: `Error from server (NotFound): ${resource} "${name}" not found`,
  };
}

export function notSimulated(action: string, resource: string): CommandResult {
  return { ok: false, output: `error: ${action} ${resource} is not simulated yet` };
}

export function normalizeEnvFrom(containers: unknown): void {
  if (!Array.isArray(containers)) {
    return;
  }
  for (const container of containers) {
    if (typeof container !== "object" || container === null) {
      continue;
    }
    const value = container as Record<string, unknown>;
    if (!Array.isArray(value.envFrom)) {
      continue;
    }
    value.envFrom = value.envFrom.flatMap((source) => {
      if (typeof source !== "object" || source === null) {
        return [];
      }
      const entry = source as Record<string, unknown>;
      const configMapRef = entry.configMapRef as Record<string, unknown> | undefined;
      const secretRef = entry.secretRef as Record<string, unknown> | undefined;
      if (typeof configMapRef?.name === "string") {
        return [{ kind: "ConfigMap", name: configMapRef.name }];
      }
      if (typeof secretRef?.name === "string") {
        return [{ kind: "Secret", name: secretRef.name }];
      }
      return [entry];
    });
  }
}

export function normalizePodTemplate(template: Record<string, unknown>): void {
  const podSpec = template.spec as Record<string, unknown> | undefined;
  if (podSpec !== undefined) {
    const metadata = template.metadata as { labels?: Record<string, string> } | undefined;
    template.labels = metadata?.labels ?? {};
    for (const [key, value] of Object.entries(podSpec)) {
      template[key] = value;
    }
    delete template.spec;
    delete template.metadata;
  }
  normalizeEnvFrom(template.containers);
}

export function normalizeManifest(manifest: Record<string, unknown>): void {
  const kind = manifest.kind;
  const spec = manifest.spec as Record<string, unknown> | undefined;
  if (kind === "Pod") {
    normalizeEnvFrom(spec?.containers);
    return;
  }
  if (
    kind === "Deployment" ||
    kind === "ReplicaSet" ||
    kind === "StatefulSet" ||
    kind === "DaemonSet" ||
    kind === "Job"
  ) {
    const template = spec?.template as Record<string, unknown> | undefined;
    if (template !== undefined) {
      normalizePodTemplate(template);
    }
    return;
  }
  if (kind === "CronJob") {
    const jobSpec = (spec?.jobTemplate as Record<string, unknown> | undefined)?.spec as
      | Record<string, unknown>
      | undefined;
    const template = jobSpec?.template as Record<string, unknown> | undefined;
    if (template !== undefined) {
      normalizePodTemplate(template);
    }
  }
}

export function mergeManifest(
  base: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const result = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    const current = result[key];
    if (
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      typeof current === "object" &&
      current !== null &&
      !Array.isArray(current)
    ) {
      result[key] = mergeManifest(
        current as Record<string, unknown>,
        value as Record<string, unknown>,
      );
    } else {
      result[key] = value;
    }
  }
  return result;
}

export function replicaSetsFor(store: ClusterStore, deployment: KubeDeployment): KubeReplicaSet[] {
  return store
    .list<KubeReplicaSet>("ReplicaSet", deployment.metadata.namespace)
    .filter((replicaSet) => replicaSet.metadata.labels.deployment === deployment.metadata.name);
}

export function currentReplicaSet(
  store: ClusterStore,
  deployment: KubeDeployment,
): KubeReplicaSet | undefined {
  const hash = templateHash(deployment.spec.template);
  return replicaSetsFor(store, deployment).find(
    (replicaSet) => replicaSet.metadata.labels["pod-template-hash"] === hash,
  );
}

export function deploymentPods(store: ClusterStore, deployment: KubeDeployment): Pod[] {
  const hash = templateHash(deployment.spec.template);
  return store
    .list<Pod>("Pod", deployment.metadata.namespace)
    .filter(
      (pod) =>
        pod.metadata.labels.deployment === deployment.metadata.name &&
        pod.metadata.labels["pod-template-hash"] === hash,
    );
}

export function replicaSetPods(store: ClusterStore, replicaSet: KubeReplicaSet): Pod[] {
  return store
    .list<Pod>("Pod", replicaSet.metadata.namespace)
    .filter(
      (pod) =>
        pod.metadata.labels.deployment === replicaSet.metadata.labels.deployment &&
        pod.metadata.labels["pod-template-hash"] ===
          replicaSet.metadata.labels["pod-template-hash"],
    );
}

export function hpaTarget(
  autoscaler: KubeHorizontalPodAutoscaler,
): { resource: "cpu" | "memory" | "external"; target: number } | undefined {
  for (const metric of autoscaler.spec.metrics ?? []) {
    if (metric.type === "Resource") {
      if (
        (metric.resource.name === "cpu" || metric.resource.name === "memory") &&
        metric.resource.target.type === "Utilization" &&
        (metric.resource.target.averageUtilization ?? 0) > 0
      ) {
        return {
          resource: metric.resource.name,
          target: metric.resource.target.averageUtilization ?? 0,
        };
      }
    } else if (metric.type === "External") {
      const target = Number(metric.target.averageValue);
      if (!Number.isNaN(target) && target > 0) {
        return { resource: "external", target };
      }
    }
  }
  return undefined;
}
