import type { KubeObject, SimEngine } from "@kubelab/sim";

export interface CompletionResult {
  value: string;
  cursor: number;
  candidates: string[];
}

const BINARIES = ["kubectl", "helm", "argocd", "etcdctl", "kubeadm", "crictl"];

const KUBECTL_VERBS = [
  "apply",
  "auth",
  "cordon",
  "create",
  "delete",
  "describe",
  "drain",
  "edit",
  "exec",
  "expose",
  "get",
  "help",
  "kustomize",
  "logs",
  "patch",
  "rollout",
  "run",
  "scale",
  "set",
  "taint",
  "top",
  "uncordon",
];

const RESOURCE_TYPES = [
  "all",
  "configmaps",
  "cronjobs",
  "daemonsets",
  "deployments",
  "endpoints",
  "events",
  "gatewayclasses",
  "gateways",
  "horizontalpodautoscalers",
  "httproutes",
  "ingresses",
  "jobs",
  "limitranges",
  "namespaces",
  "networkpolicies",
  "nodes",
  "persistentvolumeclaims",
  "persistentvolumes",
  "poddisruptionbudgets",
  "pods",
  "replicasets",
  "resourcequotas",
  "rolebindings",
  "roles",
  "secrets",
  "serviceaccounts",
  "services",
  "statefulsets",
  "storageclasses",
  "widgets",
];

const RESOURCE_KIND_MAP: Record<string, string> = {
  cm: "ConfigMap",
  configmap: "ConfigMap",
  configmaps: "ConfigMap",
  cj: "CronJob",
  cronjob: "CronJob",
  cronjobs: "CronJob",
  ds: "DaemonSet",
  daemonset: "DaemonSet",
  daemonsets: "DaemonSet",
  deploy: "Deployment",
  deployment: "Deployment",
  deployments: "Deployment",
  hpa: "HorizontalPodAutoscaler",
  horizontalpodautoscaler: "HorizontalPodAutoscaler",
  horizontalpodautoscalers: "HorizontalPodAutoscaler",
  ing: "Ingress",
  ingress: "Ingress",
  ingresses: "Ingress",
  gc: "GatewayClass",
  gatewayclass: "GatewayClass",
  gatewayclasses: "GatewayClass",
  gtw: "Gateway",
  gateway: "Gateway",
  gateways: "Gateway",
  httproute: "HTTPRoute",
  httproutes: "HTTPRoute",
  job: "Job",
  jobs: "Job",
  limitrange: "LimitRange",
  limitranges: "LimitRange",
  ns: "Namespace",
  namespace: "Namespace",
  namespaces: "Namespace",
  netpol: "NetworkPolicy",
  networkpolicy: "NetworkPolicy",
  networkpolicies: "NetworkPolicy",
  no: "Node",
  node: "Node",
  nodes: "Node",
  pdb: "PodDisruptionBudget",
  poddisruptionbudget: "PodDisruptionBudget",
  poddisruptionbudgets: "PodDisruptionBudget",
  po: "Pod",
  pod: "Pod",
  pods: "Pod",
  pv: "PersistentVolume",
  persistentvolume: "PersistentVolume",
  persistentvolumes: "PersistentVolume",
  pvc: "PersistentVolumeClaim",
  persistentvolumeclaim: "PersistentVolumeClaim",
  persistentvolumeclaims: "PersistentVolumeClaim",
  quota: "ResourceQuota",
  resourcequota: "ResourceQuota",
  resourcequotas: "ResourceQuota",
  rs: "ReplicaSet",
  replicaset: "ReplicaSet",
  replicasets: "ReplicaSet",
  role: "Role",
  roles: "Role",
  rolebinding: "RoleBinding",
  rolebindings: "RoleBinding",
  sa: "ServiceAccount",
  serviceaccount: "ServiceAccount",
  serviceaccounts: "ServiceAccount",
  sc: "StorageClass",
  storageclass: "StorageClass",
  storageclasses: "StorageClass",
  secret: "Secret",
  secrets: "Secret",
  svc: "Service",
  service: "Service",
  services: "Service",
  sts: "StatefulSet",
  statefulset: "StatefulSet",
  statefulsets: "StatefulSet",
  widget: "Widget",
  widgets: "Widget",
};

const CLUSTER_SCOPED_KINDS = new Set([
  "GatewayClass",
  "Namespace",
  "Node",
  "PersistentVolume",
  "StorageClass",
]);

function longestCommonPrefix(values: string[]): string {
  const first = values[0];
  if (first === undefined) {
    return "";
  }
  let prefix = first;
  for (let index = 1; index < values.length; index += 1) {
    const candidate = values[index] ?? "";
    let shared = 0;
    while (
      shared < prefix.length &&
      shared < candidate.length &&
      prefix[shared] === candidate[shared]
    ) {
      shared += 1;
    }
    prefix = prefix.slice(0, shared);
    if (prefix.length === 0) {
      break;
    }
  }
  return prefix;
}

function detectNamespace(tokens: string[]): string {
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if ((token === "-n" || token === "--namespace") && tokens[index + 1] !== undefined) {
      return tokens[index + 1] ?? "default";
    }
    if (token?.startsWith("--namespace=")) {
      return token.slice("--namespace=".length) || "default";
    }
    if (token?.startsWith("-n=")) {
      return token.slice("-n=".length) || "default";
    }
  }
  return "default";
}

function objectNamesForKind(engine: SimEngine, kind: string, namespace: string): string[] {
  const objects = CLUSTER_SCOPED_KINDS.has(kind)
    ? engine.store.list<KubeObject>(kind)
    : engine.store.list<KubeObject>(kind, namespace);
  return [...new Set(objects.map((object) => object.metadata.name))].sort();
}

function candidatesForContext(
  tokensBefore: string[],
  currentToken: string,
  engine: SimEngine,
): string[] {
  if (tokensBefore.length === 0) {
    return BINARIES;
  }

  const binary = tokensBefore[0];
  if (binary === "etcdctl") {
    if (tokensBefore.length === 1) {
      return ["snapshot"];
    }
    if (tokensBefore.length === 2 && tokensBefore[1] === "snapshot") {
      return ["save", "status", "restore"];
    }
    return [];
  }
  if (binary === "kubeadm") {
    if (tokensBefore.length === 1) {
      return ["version", "upgrade"];
    }
    if (tokensBefore.length === 2 && tokensBefore[1] === "upgrade") {
      return ["plan", "apply", "node"];
    }
    return [];
  }
  if (binary === "crictl") {
    if (tokensBefore.length === 1) {
      return ["ps", "logs", "inspect"];
    }
    return [];
  }
  if (binary !== "kubectl" && binary !== "k") {
    return [];
  }

  if (tokensBefore.length === 1) {
    return KUBECTL_VERBS;
  }

  const prev = tokensBefore[tokensBefore.length - 1];
  if (prev === "-f" || prev === "--filename") {
    return engine.listFiles();
  }
  if (prev === "-n" || prev === "--namespace") {
    return objectNamesForKind(engine, "Namespace", "");
  }

  // Extract positional tokens after the binary (ignoring flags and their values)
  const positionalAll: string[] = [];
  let sawDoubleDash = false;
  for (let index = 1; index < tokensBefore.length; index += 1) {
    const token = tokensBefore[index] ?? "";
    if (token === "--") {
      sawDoubleDash = true;
      break;
    }
    if (
      token === "-n" ||
      token === "--namespace" ||
      token === "-l" ||
      token === "--selector" ||
      token === "-o" ||
      token === "--output" ||
      token === "-f" ||
      token === "--filename" ||
      token === "-c" ||
      token === "--container" ||
      token === "-p" ||
      token === "--patch" ||
      token === "--type"
    ) {
      index += 1;
      continue;
    }
    if (token.startsWith("-")) {
      continue;
    }
    positionalAll.push(token);
  }

  if (sawDoubleDash) {
    return [];
  }

  const verb = positionalAll[0];
  if (verb === undefined) {
    return KUBECTL_VERBS;
  }
  const positional = positionalAll.slice(1);
  const namespace = detectNamespace(tokensBefore);

  if (verb === "logs" || verb === "exec") {
    return positional.length === 0 ? objectNamesForKind(engine, "Pod", namespace) : [];
  }

  if (verb === "cordon" || verb === "uncordon" || verb === "drain") {
    return positional.length === 0 ? objectNamesForKind(engine, "Node", "") : [];
  }

  if (verb === "taint") {
    if (positional.length === 0) {
      return ["nodes"];
    }
    if (positional.length === 1) {
      return objectNamesForKind(engine, "Node", "");
    }
    return [];
  }

  if (verb === "rollout") {
    if (positional.length === 0) {
      return ["status", "undo"];
    }
    if (positional.length === 1) {
      return ["deployment"];
    }
    if (positional.length === 2) {
      return objectNamesForKind(engine, "Deployment", namespace);
    }
    return [];
  }

  if (verb === "set") {
    if (positional.length === 0) {
      return ["image", "env"];
    }
    if (positional.length === 1) {
      return ["deployment"];
    }
    if (positional.length === 2) {
      return objectNamesForKind(engine, "Deployment", namespace);
    }
    return [];
  }

  if (
    verb === "get" ||
    verb === "describe" ||
    verb === "delete" ||
    verb === "edit" ||
    verb === "patch" ||
    verb === "expose" ||
    verb === "scale"
  ) {
    if (positional.length === 0) {
      if (currentToken.includes("/")) {
        const [resourcePart] = currentToken.split("/");
        const kind = RESOURCE_KIND_MAP[resourcePart ?? ""];
        if (kind !== undefined) {
          return objectNamesForKind(engine, kind, namespace).map(
            (name) => `${resourcePart}/${name}`,
          );
        }
      }
      return RESOURCE_TYPES;
    }

    if (positional.length === 1) {
      const kind = RESOURCE_KIND_MAP[positional[0] ?? ""];
      if (kind !== undefined) {
        return objectNamesForKind(engine, kind, namespace);
      }
    }
  }

  if (verb === "create" && positional.length === 0) {
    return ["deployment", "job", "configmap", "secret", "ingress"];
  }

  if (verb === "top" && positional.length === 0) {
    return ["pods", "nodes"];
  }

  return [];
}

export function completeInput(input: string, cursor: number, engine: SimEngine): CompletionResult {
  const safeCursor = Math.max(0, Math.min(cursor, input.length));
  const before = input.slice(0, safeCursor);
  const after = input.slice(safeCursor);

  const lastSpace = before.lastIndexOf(" ");
  const tokenStart = lastSpace + 1;
  const currentToken = before.slice(tokenStart);
  const prefixText = before.slice(0, tokenStart);
  const tokensBefore = prefixText.trim().length === 0 ? [] : prefixText.trim().split(/\s+/);

  const pool = candidatesForContext(tokensBefore, currentToken, engine);
  const matches = pool.filter((candidate) => candidate.startsWith(currentToken));

  if (matches.length === 0) {
    return { value: input, cursor: safeCursor, candidates: [] };
  }

  if (matches.length === 1) {
    const match = matches[0] ?? currentToken;
    const suffix = after.startsWith(" ") || after.length > 0 ? "" : " ";
    const nextValue = `${prefixText}${match}${suffix}${after}`;
    const nextCursor = prefixText.length + match.length + suffix.length;
    return { value: nextValue, cursor: nextCursor, candidates: [] };
  }

  const common = longestCommonPrefix(matches);
  const nextValue = `${prefixText}${common}${after}`;
  const nextCursor = prefixText.length + common.length;
  return { value: nextValue, cursor: nextCursor, candidates: matches };
}
