import { matchesLabels } from "../selectors";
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

Supported commands:
  kubectl get pods|deployments|replicasets|services|endpoints|ingresses|configmaps|secrets
  kubectl get pv|pvc|storageclass|networkpolicy|serviceaccount|role|rolebinding|namespace|hpa|events
  kubectl get nodes [name] [-l selector] [-o wide|yaml|jsonpath=...|custom-columns=...]
  kubectl get all | kubectl get deploy,svc,pods
  kubectl cordon|uncordon <node>
  kubectl drain <node> [--ignore-daemonsets] [--delete-emptydir-data] [--force]
  kubectl taint nodes <node> <key>=<value>:<NoSchedule|PreferNoSchedule|NoExecute>[-]
  etcdctl snapshot save|status|restore <file> [--data-dir=<dir>]
  kubeadm version | kubeadm upgrade plan|apply <version>|node
  crictl ps [-a] | crictl logs|inspect <container-id>
  kubectl top pods|nodes
  kubectl run <name> --image=<image> [--labels=key=value] [--dry-run=client -o yaml]
  kubectl create deployment <name> --image=<image> [--replicas=N] [--dry-run=client -o yaml]
  kubectl create job <name> --from=cronjob/<cronjob> [--dry-run=client -o yaml]
  kubectl create configmap <name> --from-literal=KEY=VALUE [--dry-run=client -o yaml]
  kubectl create secret generic <name> --from-literal=KEY=VALUE [--dry-run=client -o yaml]
  kubectl create ingress <name> --rule=host/path=service:port [--dry-run=client -o yaml]
  kubectl edit <resource>/<name>
  kubectl patch <resource> <name> [--type=strategic|merge|json] -p '<payload>'
  kubectl exec <pod> [-n ns] -- <command> [args...]
  kubectl logs <pod> [-c container] [-n ns] [-f]
  kubectl auth can-i <verb> <resource> [--as=<subject>] [--as-group=<group>]
  kubectl expose deployment|pod <name> --port=80 [--type=ClusterIP]
  kubectl scale deployment <name> --replicas=N
  kubectl set image deployment/<name> <container>=<image>
  kubectl set env deployment/<name> --from=configmap|secret/<name>
  kubectl rollout status|undo deployment/<name>
  kubectl apply -f <file> | -k <dir>
  kubectl describe pod|deployment|service|ingress|configmap|secret|node|pvc|networkpolicy|role|rolebinding|namespace|hpa <name>
  helm list|status|history|install|upgrade|rollback
  argocd app list|get|sync
  kubectl kustomize <dir>
  kubectl delete pod|deployment|service|ingress|configmap|secret|pvc|pv|job|cronjob <name>
  kubectl help`;

export function encodeBase64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

export function decodeBase64(value: string): string {
  try {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return value;
  }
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

function canonicalSerialize(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalSerialize(entry)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, entry]) => `${JSON.stringify(key)}:${canonicalSerialize(entry)}`);
  return `{${entries.join(",")}}`;
}

export function templateHash(template: PodTemplate): string {
  const text = canonicalSerialize(template);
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
  const cidrParts = cidr.split("/");
  if (cidrParts.length !== 2) {
    return false;
  }
  const [network, bitsText] = cidrParts;
  if (network === undefined || bitsText === undefined || bitsText.length === 0) {
    return false;
  }
  const bits = Number(bitsText);
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) {
    return false;
  }
  const ipTokens = ip.split(".");
  const networkTokens = network.split(".");
  if (ipTokens.length !== 4 || networkTokens.length !== 4) {
    return false;
  }
  const parseOctets = (tokens: string[]): number[] | undefined => {
    const parts: number[] = [];
    for (const token of tokens) {
      if (!/^\d+$/.test(token)) {
        return undefined;
      }
      const part = Number(token);
      if (!Number.isInteger(part) || part < 0 || part > 255) {
        return undefined;
      }
      parts.push(part);
    }
    return parts;
  };
  const ipParts = parseOctets(ipTokens);
  const networkParts = parseOctets(networkTokens);
  if (ipParts === undefined || networkParts === undefined) {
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
    const parsed = Number(value.slice(0, -1));
    return Number.isNaN(parsed) ? 1000 : parsed;
  }
  const parsed = Number(value);
  return (Number.isNaN(parsed) ? 1 : parsed) * 1000;
}

export function parseMemoryBytes(value: string): number {
  const units: Record<string, number> = {
    Ki: 1024,
    Mi: 1024 ** 2,
    Gi: 1024 ** 3,
    Ti: 1024 ** 4,
    k: 1000,
    M: 1000 ** 2,
    G: 1000 ** 3,
    T: 1000 ** 4,
  };
  const match = /^(\d+(?:\.\d+)?)([KMGT]i|k|[MGT])?$/.exec(value);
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

function unwrapLabelSelector(selector: unknown): Record<string, string> {
  if (typeof selector !== "object" || selector === null || Array.isArray(selector)) {
    return {};
  }
  const record = selector as Record<string, unknown>;
  if ("matchLabels" in record) {
    const inner = record.matchLabels;
    return typeof inner === "object" && inner !== null && !Array.isArray(inner)
      ? (inner as Record<string, string>)
      : {};
  }
  return record as Record<string, string>;
}

function normalizePodSpecSelectors(spec: Record<string, unknown> | undefined): void {
  if (spec === undefined) {
    return;
  }
  const affinity = spec.affinity as Record<string, unknown> | undefined;
  if (typeof affinity === "object" && affinity !== null) {
    for (const key of ["podAffinity", "podAntiAffinity"] as const) {
      const section = affinity[key] as Record<string, unknown> | undefined;
      const terms = section?.requiredDuringSchedulingIgnoredDuringExecution;
      if (Array.isArray(terms)) {
        for (const term of terms) {
          if (typeof term === "object" && term !== null && "labelSelector" in term) {
            const entry = term as Record<string, unknown>;
            entry.labelSelector = unwrapLabelSelector(entry.labelSelector);
          }
        }
      }
    }
  }
  const spread = spec.topologySpreadConstraints;
  if (Array.isArray(spread)) {
    for (const constraint of spread) {
      if (typeof constraint === "object" && constraint !== null && "labelSelector" in constraint) {
        const entry = constraint as Record<string, unknown>;
        entry.labelSelector = unwrapLabelSelector(entry.labelSelector);
      }
    }
  }
}

export function normalizePodTemplate(template: Record<string, unknown>): void {
  const existingLabels =
    typeof template.labels === "object" &&
    template.labels !== null &&
    !Array.isArray(template.labels)
      ? (template.labels as Record<string, string>)
      : {};
  const metadata =
    typeof template.metadata === "object" &&
    template.metadata !== null &&
    !Array.isArray(template.metadata)
      ? (template.metadata as { labels?: Record<string, string> })
      : undefined;
  const podSpec =
    typeof template.spec === "object" && template.spec !== null && !Array.isArray(template.spec)
      ? (template.spec as Record<string, unknown>)
      : undefined;

  if (metadata !== undefined) {
    template.labels = {
      ...existingLabels,
      ...(typeof metadata.labels === "object" && metadata.labels !== null ? metadata.labels : {}),
    };
    delete template.metadata;
  } else if (podSpec !== undefined) {
    template.labels = existingLabels;
  }

  if (podSpec !== undefined) {
    for (const [key, value] of Object.entries(podSpec)) {
      template[key] = value;
    }
    delete template.spec;
  } else if ("spec" in template) {
    delete template.spec;
  }

  normalizeEnvFrom(template.containers);
  normalizePodSpecSelectors(template);
}

export function normalizeManifest(manifest: Record<string, unknown>): void {
  const kind = manifest.kind;
  const spec = manifest.spec as Record<string, unknown> | undefined;
  if (kind === "Pod") {
    normalizeEnvFrom(spec?.containers);
    normalizePodSpecSelectors(spec);
    return;
  }
  if (kind === "Service") {
    if (spec !== undefined) {
      if (!Array.isArray(spec.ports)) {
        spec.ports = [];
      }
      for (const port of spec.ports as unknown[]) {
        if (typeof port === "object" && port !== null) {
          const entry = port as Record<string, unknown>;
          if (entry.targetPort === undefined && typeof entry.port === "number") {
            entry.targetPort = entry.port;
          }
        }
      }
    }
    return;
  }
  if (kind === "NetworkPolicy") {
    const netSpec = spec ?? {};
    manifest.spec = netSpec;
    netSpec.podSelector = unwrapLabelSelector(netSpec.podSelector);
    const normalizePeers = (rules: unknown, peerKey: "from" | "to") => {
      if (!Array.isArray(rules)) {
        return;
      }
      for (const rule of rules) {
        if (typeof rule !== "object" || rule === null) {
          continue;
        }
        const peers = (rule as Record<string, unknown>)[peerKey];
        if (!Array.isArray(peers)) {
          continue;
        }
        for (const peer of peers) {
          if (typeof peer !== "object" || peer === null) {
            continue;
          }
          const entry = peer as Record<string, unknown>;
          if ("podSelector" in entry && entry.podSelector !== undefined) {
            entry.podSelector = unwrapLabelSelector(entry.podSelector);
          }
          if ("namespaceSelector" in entry && entry.namespaceSelector !== undefined) {
            entry.namespaceSelector = unwrapLabelSelector(entry.namespaceSelector);
          }
        }
      }
    };
    normalizePeers(netSpec.ingress, "from");
    normalizePeers(netSpec.egress, "to");
    return;
  }
  if (kind === "PodDisruptionBudget") {
    const pdbSpec = spec ?? {};
    manifest.spec = pdbSpec;
    pdbSpec.selector = unwrapLabelSelector(pdbSpec.selector);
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

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function mergeManifest(
  base: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const result = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (UNSAFE_KEYS.has(key)) {
      continue;
    }
    if (value === null) {
      delete result[key];
      continue;
    }
    const current = Object.hasOwn(result, key) ? result[key] : undefined;
    if (
      typeof value === "object" &&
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
  const deploymentLabel = replicaSet.metadata.labels.deployment;
  const hashLabel = replicaSet.metadata.labels["pod-template-hash"];
  const pods = store.list<Pod>("Pod", replicaSet.metadata.namespace);
  if (deploymentLabel !== undefined && hashLabel !== undefined) {
    return pods.filter(
      (pod) =>
        pod.metadata.labels.deployment === deploymentLabel &&
        pod.metadata.labels["pod-template-hash"] === hashLabel,
    );
  }
  const selector = replicaSet.spec.template.labels ?? {};
  if (Object.keys(selector).length === 0) {
    return [];
  }
  return pods.filter((pod) => matchesLabels(pod.metadata.labels, selector));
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
      const externalMetric = metric as {
        target?: { averageValue?: string };
        external?: { target?: { averageValue?: string } };
      };
      const rawValue =
        externalMetric.external?.target?.averageValue ?? externalMetric.target?.averageValue;
      const target = rawValue === undefined ? Number.NaN : Number(rawValue);
      if (!Number.isNaN(target) && target > 0) {
        return { resource: "external", target };
      }
    }
  }
  return undefined;
}
