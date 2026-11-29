import { stringify as stringifyYaml } from "yaml";
import type { ParsedCommand } from "../kubectl";
import { filterPods, isPodReady, matchesLabels, type PodFilter } from "../selectors";
import type {
  CommandResult,
  KubeConfigMap,
  KubeCronJob,
  KubeDaemonSet,
  KubeDeployment,
  KubeEvent,
  KubeGateway,
  KubeGatewayClass,
  KubeHorizontalPodAutoscaler,
  KubeHTTPRoute,
  KubeIngress,
  KubeJob,
  KubeLimitRange,
  KubeNamespace,
  KubeNetworkPolicy,
  KubeNode,
  KubeObject,
  KubePersistentVolume,
  KubePersistentVolumeClaim,
  KubePodDisruptionBudget,
  KubeReplicaSet,
  KubeResourceQuota,
  KubeRoleBinding,
  KubeSecret,
  KubeService,
  KubeStatefulSet,
  KubeStorageClass,
  Pod,
} from "../types";
import type { EngineContext } from "./context";
import {
  formatLabels,
  formatTable,
  hashString,
  hpaTarget,
  notFound,
  parseCpuMillis,
  parseMemoryBytes,
  replicaSetPods,
} from "./helpers";
import { evaluateCustomColumns, evaluateJsonPath } from "./jsonpath";
import { servicePods } from "./network-policy";

export function executeGet(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  if (command.resources !== undefined && command.resources.length > 0) {
    return executeGetMulti(ctx, command, command.resources);
  }

  if (command.output === "yaml") {
    return getYaml(ctx, command);
  }

  if (command.output === "jsonpath") {
    return getJsonPath(ctx, command);
  }

  if (command.output === "custom-columns") {
    return getCustomColumns(ctx, command);
  }

  if (command.resource === "pods") {
    return getPods(ctx, command);
  }

  if (command.resource === "nodes") {
    return getNodes(ctx, command);
  }

  if (command.resource === "deployments") {
    return getDeployments(ctx, command);
  }

  if (command.resource === "replicasets") {
    return getReplicaSets(ctx, command);
  }

  if (command.resource === "daemonsets") {
    return getDaemonSets(ctx, command);
  }

  if (command.resource === "statefulsets") {
    return getStatefulSets(ctx, command);
  }

  if (command.resource === "jobs") {
    return getJobs(ctx, command);
  }

  if (command.resource === "cronjobs") {
    return getCronJobs(ctx, command);
  }

  if (command.resource === "services") {
    return getServices(ctx, command);
  }

  if (command.resource === "endpoints") {
    return getEndpoints(ctx, command);
  }

  if (command.resource === "ingresses") {
    return getIngresses(ctx, command);
  }

  if (command.resource === "gatewayclasses") {
    return getGatewayClasses(ctx, command);
  }

  if (command.resource === "gateways") {
    return getGateways(ctx, command);
  }

  if (command.resource === "httproutes") {
    return getHTTPRoutes(ctx, command);
  }

  if (command.resource === "configmaps") {
    return getConfigMaps(ctx, command);
  }

  if (command.resource === "secrets") {
    return getSecrets(ctx, command);
  }

  if (command.resource === "storageclasses") {
    return getStorageClasses(ctx, command);
  }

  if (command.resource === "persistentvolumes") {
    return getPersistentVolumes(ctx, command);
  }

  if (command.resource === "persistentvolumeclaims") {
    return getPersistentVolumeClaims(ctx, command);
  }

  if (command.resource === "networkpolicies") {
    return getNetworkPolicies(ctx, command);
  }

  if (command.resource === "resourcequotas") {
    return getResourceQuotas(ctx, command);
  }

  if (command.resource === "limitranges") {
    return getLimitRanges(ctx, command);
  }

  if (command.resource === "poddisruptionbudgets") {
    return getPodDisruptionBudgets(ctx, command);
  }

  if (command.resource === "serviceaccounts") {
    return getSimple(ctx, command, "ServiceAccount", "serviceaccounts");
  }

  if (command.resource === "roles") {
    return getRoles(ctx, command);
  }

  if (command.resource === "rolebindings") {
    return getRoleBindings(ctx, command);
  }

  if (command.resource === "clusterroles") {
    return getSimple(ctx, command, "ClusterRole", "clusterroles", true);
  }

  if (command.resource === "clusterrolebindings") {
    return getSimple(ctx, command, "ClusterRoleBinding", "clusterrolebindings", true);
  }

  if (command.resource === "namespaces") {
    return getNamespaces(ctx, command);
  }

  if (command.resource === "horizontalpodautoscalers") {
    return getHorizontalPodAutoscalers(ctx, command);
  }

  if (command.resource === "events") {
    return getEvents(ctx, command);
  }

  const customKind = ctx.customKind(command.resource);
  if (ctx.store.list(customKind).length > 0) {
    return getSimple(ctx, command, customKind, command.resource);
  }

  return {
    ok: false,
    output: `error: the server doesn't have a resource type "${command.resource}" in this lesson`,
  };
}

function executeGetMulti(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
  resources: string[],
): CommandResult {
  const { resources: _ignored, ...baseCommand } = command;
  if (
    command.output === "yaml" ||
    command.output === "jsonpath" ||
    command.output === "custom-columns"
  ) {
    const collected: unknown[] = [];
    for (const resource of resources) {
      const resolved = resolveObjectsForGet(ctx, { ...baseCommand, resource });
      if ("error" in resolved) {
        return resolved.error;
      }
      collected.push(...resolved.objects);
    }
    if (command.output === "jsonpath") {
      return {
        ok: true,
        output: evaluateJsonPath(
          { apiVersion: "v1", kind: "List", items: collected },
          command.jsonPath ?? "",
        ),
      };
    }
    if (collected.length === 0) {
      return noResources(ctx, command);
    }
    if (command.output === "yaml") {
      return {
        ok: true,
        output: collected.map((object) => stringifyYaml(object).trimEnd()).join("\n---\n"),
      };
    }
    const { headers, rows } = evaluateCustomColumns(collected, command.customColumns ?? "");
    return { ok: true, output: formatTable(headers, rows) };
  }

  const sections: string[] = [];
  for (const resource of resources) {
    const single = executeGet(ctx, { ...baseCommand, resource });
    if (!single.ok) {
      return single;
    }
    if (!single.output.startsWith("No resources found")) {
      sections.push(prefixMultiTable(resource, single.output));
    }
  }
  if (sections.length === 0) {
    return noResources(ctx, command);
  }
  return { ok: true, output: sections.join("\n\n") };
}

function prefixMultiTable(resource: string, table: string): string {
  const prefixes: Record<string, string> = {
    pods: "pod",
    services: "service",
    deployments: "deployment.apps",
    replicasets: "replicaset.apps",
    daemonsets: "daemonset.apps",
    statefulsets: "statefulset.apps",
    jobs: "job.batch",
    cronjobs: "cronjob.batch",
    ingresses: "ingress.networking.k8s.io",
    gatewayclasses: "gatewayclass.gateway.networking.k8s.io",
    gateways: "gateway.gateway.networking.k8s.io",
    httproutes: "httproute.gateway.networking.k8s.io",
    configmaps: "configmap",
    secrets: "secret",
    endpoints: "endpoints",
    persistentvolumeclaims: "persistentvolumeclaim",
    networkpolicies: "networkpolicy.networking.k8s.io",
  };
  const prefix = prefixes[resource] ?? resource;
  const lines = table.split("\n");
  if (lines.length <= 1) {
    return table;
  }
  return [
    lines[0],
    ...lines.slice(1).map((line) => {
      const firstSpace = line.indexOf(" ");
      if (firstSpace === -1) {
        return `${prefix}/${line}`;
      }
      return `${prefix}/${line.slice(0, firstSpace)}${line.slice(firstSpace)}`;
    }),
  ].join("\n");
}

function resolveObjectsForGet(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): { objects: unknown[]; clusterScoped: boolean } | { error: CommandResult } {
  const resources: Record<string, { kind: string; clusterScoped?: boolean }> = {
    pods: { kind: "Pod" },
    nodes: { kind: "Node", clusterScoped: true },
    deployments: { kind: "Deployment" },
    replicasets: { kind: "ReplicaSet" },
    daemonsets: { kind: "DaemonSet" },
    statefulsets: { kind: "StatefulSet" },
    jobs: { kind: "Job" },
    cronjobs: { kind: "CronJob" },
    services: { kind: "Service" },
    ingresses: { kind: "Ingress" },
    gatewayclasses: { kind: "GatewayClass", clusterScoped: true },
    gateways: { kind: "Gateway" },
    httproutes: { kind: "HTTPRoute" },
    configmaps: { kind: "ConfigMap" },
    secrets: { kind: "Secret" },
    storageclasses: { kind: "StorageClass", clusterScoped: true },
    persistentvolumes: { kind: "PersistentVolume", clusterScoped: true },
    persistentvolumeclaims: { kind: "PersistentVolumeClaim" },
    networkpolicies: { kind: "NetworkPolicy" },
    resourcequotas: { kind: "ResourceQuota" },
    limitranges: { kind: "LimitRange" },
    poddisruptionbudgets: { kind: "PodDisruptionBudget" },
    serviceaccounts: { kind: "ServiceAccount" },
    roles: { kind: "Role" },
    rolebindings: { kind: "RoleBinding" },
    clusterroles: { kind: "ClusterRole", clusterScoped: true },
    clusterrolebindings: { kind: "ClusterRoleBinding", clusterScoped: true },
    namespaces: { kind: "Namespace", clusterScoped: true },
    horizontalpodautoscalers: { kind: "HorizontalPodAutoscaler" },
    events: { kind: "Event" },
  };

  if (command.resource === "endpoints") {
    const services = command.name
      ? [ctx.store.get<KubeService>("Service", command.name, command.namespace)].filter(
          (service): service is KubeService => service !== undefined,
        )
      : ctx.store.list<KubeService>(
          "Service",
          command.allNamespaces ? undefined : command.namespace,
        );
    if (command.name !== undefined && services.length === 0) {
      return { error: notFound("endpoints", command.name) };
    }
    const filteredServices = services
      .filter((service) => matchesLabels(service.metadata.labels, command.selector))
      .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name));
    const endpointObjects = filteredServices.map((service) => {
      const readyPods = servicePods(ctx, service);
      const ports = service.spec.ports.map((port) => ({ port: port.targetPort }));
      return {
        apiVersion: "v1",
        kind: "Endpoints",
        metadata: service.metadata,
        subsets:
          readyPods.length === 0
            ? []
            : [
                {
                  addresses: readyPods
                    .filter((pod) => pod.status.podIP !== undefined)
                    .map((pod) => ({ ip: pod.status.podIP })),
                  ports,
                },
              ],
      };
    });
    return { objects: endpointObjects, clusterScoped: false };
  }

  const known = resources[command.resource];
  const custom = known === undefined ? ctx.customKind(command.resource) : undefined;
  if (custom !== undefined && ctx.store.list(custom).length === 0) {
    return {
      error: {
        ok: false,
        output: `error: the server doesn't have a resource type "${command.resource}" in this lesson`,
      },
    };
  }
  const target = known ?? { kind: custom as string };
  const namespace = target.clusterScoped || command.allNamespaces ? undefined : command.namespace;
  const objects = command.name
    ? [
        ctx.store.get<KubeObject>(
          target.kind,
          command.name,
          target.clusterScoped ? "" : command.namespace,
        ),
      ].filter((object): object is KubeObject => object !== undefined)
    : ctx.store.list<KubeObject>(target.kind, namespace);

  if (command.name !== undefined && objects.length === 0) {
    return { error: notFound(command.resource, command.name) };
  }

  const selector = Object.entries(command.selector);
  const filtered = objects
    .filter((object) => selector.every(([key, value]) => object.metadata.labels[key] === value))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name));

  return { objects: filtered, clusterScoped: Boolean(target.clusterScoped) };
}

function getYaml(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const resolved = resolveObjectsForGet(ctx, command);
  if ("error" in resolved) {
    return resolved.error;
  }
  if (resolved.objects.length === 0) {
    return {
      ok: true,
      output:
        resolved.clusterScoped || command.allNamespaces
          ? "No resources found."
          : `No resources found in ${command.namespace} namespace.`,
    };
  }
  return {
    ok: true,
    output: resolved.objects.map((object) => stringifyYaml(object).trimEnd()).join("\n---\n"),
  };
}

function getJsonPath(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const resolved = resolveObjectsForGet(ctx, command);
  if ("error" in resolved) {
    return resolved.error;
  }
  const data =
    command.name !== undefined
      ? resolved.objects[0]
      : { apiVersion: "v1", kind: "List", items: resolved.objects };
  return {
    ok: true,
    output: evaluateJsonPath(data, command.jsonPath ?? ""),
  };
}

function getCustomColumns(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const resolved = resolveObjectsForGet(ctx, command);
  if ("error" in resolved) {
    return resolved.error;
  }
  if (resolved.objects.length === 0) {
    return {
      ok: true,
      output:
        resolved.clusterScoped || command.allNamespaces
          ? "No resources found."
          : `No resources found in ${command.namespace} namespace.`,
    };
  }
  const { headers, rows } = evaluateCustomColumns(resolved.objects, command.customColumns ?? "");
  return { ok: true, output: formatTable(headers, rows) };
}

export function executeTop(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "top" }>,
): CommandResult {
  if (command.resource === "nodes") {
    const nodes = ctx.store
      .list<KubeNode>("Node")
      .filter((node) => command.name === undefined || node.metadata.name === command.name)
      .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name));
    if (command.name !== undefined && nodes.length === 0) {
      return notFound("nodes", command.name);
    }
    return {
      ok: true,
      output: formatTable(
        ["NAME", "CPU(cores)", "CPU%", "MEMORY(bytes)", "MEMORY%"],
        nodes.map((node) => {
          const cpu = parseCpuMillis(node.status.allocatable.cpu);
          const memory = parseMemoryBytes(node.status.allocatable.memory);
          const usedCpu = Math.max(12, Math.round(cpu * 0.18));
          const usedMemory = Math.max(64, Math.round(memory * 0.31));
          return [
            node.metadata.name,
            `${usedCpu}m`,
            `${Math.round((usedCpu / cpu) * 100)}%`,
            `${Math.round(usedMemory / (1024 * 1024))}Mi`,
            `${Math.round((usedMemory / memory) * 100)}%`,
          ];
        }),
      ),
    };
  }

  const pods = filterPods(ctx.store.list<Pod>("Pod"), {
    ...(command.allNamespaces ? {} : { namespace: command.namespace }),
    ...(command.name === undefined ? {} : { name: command.name }),
  }).sort((left, right) => left.metadata.name.localeCompare(right.metadata.name));
  if (command.name !== undefined && pods.length === 0) {
    return notFound("pods", command.name);
  }
  if (pods.length === 0) {
    return {
      ok: true,
      output: command.allNamespaces
        ? "No resources found."
        : `No resources found in ${command.namespace} namespace.`,
    };
  }
  return {
    ok: true,
    output: formatTable(
      ["NAME", "CPU(cores)", "MEMORY(bytes)"],
      pods.map((pod) => {
        const cpu = pod.status.usage?.cpuMillicores ?? 8 + (hashString(pod.metadata.name) % 92);
        const memoryBytes =
          pod.status.usage?.memoryBytes ??
          (32 + (hashString(`${pod.metadata.name}:memory`) % 224)) * 1024 * 1024;
        return [
          command.allNamespaces
            ? `${pod.metadata.namespace}/${pod.metadata.name}`
            : pod.metadata.name,
          `${cpu}m`,
          `${Math.round(memoryBytes / (1024 * 1024))}Mi`,
        ];
      }),
    ),
  };
}

function getPods(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const filter: PodFilter = {
    ...(command.allNamespaces && command.name === undefined
      ? {}
      : { namespace: command.namespace }),
    ...(command.name === undefined ? {} : { name: command.name }),
    labels: command.selector,
  };

  const pods = filterPods(ctx.store.list<Pod>("Pod"), filter);

  if (command.name !== undefined && pods.length === 0) {
    return notFound("pods", command.name);
  }

  const wide = command.output === "wide";
  const headers = ["NAME", "READY", "STATUS", "RESTARTS", "AGE"];
  if (wide) {
    headers.push("IP", "NODE");
  }
  if (command.showLabels) {
    headers.push("LABELS");
  }

  const rows = [...pods]
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((pod) => {
      const ready =
        pod.status.containerStatuses === undefined
          ? isPodReady(pod)
            ? pod.spec.containers.length
            : 0
          : pod.status.containerStatuses.filter((status) => status.ready).length;
      const restarts =
        pod.status.containerStatuses?.reduce((sum, status) => sum + status.restartCount, 0) ?? 0;
      const age = `${Math.max(0, ctx.clock.tick - pod.metadata.creationTick)}s`;
      const name = command.allNamespaces
        ? `${pod.metadata.namespace}/${pod.metadata.name}`
        : pod.metadata.name;
      const row = [
        name,
        `${ready}/${pod.spec.containers.length}`,
        pod.status.reason ?? pod.status.phase,
        String(restarts),
        age,
      ];
      if (wide) {
        row.push(pod.status.podIP ?? "<none>", pod.spec.nodeName ?? "<none>");
      }
      if (command.showLabels) {
        row.push(formatLabels(pod.metadata.labels));
      }
      return row;
    });

  if (rows.length === 0) {
    const scope = command.allNamespaces
      ? "No resources found."
      : `No resources found in ${command.namespace} namespace.`;
    return { ok: true, output: scope };
  }

  return { ok: true, output: formatTable(headers, rows) };
}

function getNodes(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const nodes = (
    command.name
      ? [ctx.store.get<KubeNode>("Node", command.name, "")].filter(
          (node): node is KubeNode => node !== undefined,
        )
      : ctx.store.list<KubeNode>("Node")
  ).filter((node) => matchesLabels(node.metadata.labels, command.selector));

  if (command.name !== undefined && nodes.length === 0) {
    return notFound("nodes", command.name);
  }

  if (nodes.length === 0) {
    return { ok: true, output: "No resources found." };
  }

  const headers = ["NAME", "STATUS", "ROLES", "AGE", "VERSION"];
  if (command.showLabels) {
    headers.push("LABELS");
  }
  const rows = nodes.map((node) => {
    const baseStatus = node.status.ready ? "Ready" : "NotReady";
    const status =
      node.spec?.unschedulable === true ? `${baseStatus},SchedulingDisabled` : baseStatus;
    const role =
      node.metadata.labels["node-role.kubernetes.io/control-plane"] !== undefined
        ? "control-plane"
        : "<none>";
    const row = [node.metadata.name, status, role, "1d", node.spec?.version ?? "v1.30.4"];
    if (command.showLabels) {
      row.push(formatLabels(node.metadata.labels));
    }
    return row;
  });

  return { ok: true, output: formatTable(headers, rows) };
}

function getDeployments(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const deployments = command.name
    ? [ctx.store.get<KubeDeployment>("Deployment", command.name, command.namespace)].filter(
        (deployment): deployment is KubeDeployment => deployment !== undefined,
      )
    : ctx.store.list<KubeDeployment>(
        "Deployment",
        command.allNamespaces ? undefined : command.namespace,
      );

  if (command.name !== undefined && deployments.length === 0) {
    return notFound("deployments.apps", command.name);
  }

  const selector = Object.entries(command.selector);
  const filtered = deployments
    .filter((deployment) =>
      selector.every(([key, value]) => deployment.metadata.labels[key] === value),
    )
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name));

  if (filtered.length === 0) {
    const scope = command.allNamespaces
      ? "No resources found."
      : `No resources found in ${command.namespace} namespace.`;
    return { ok: true, output: scope };
  }

  const headers = ["NAME", "READY", "UP-TO-DATE", "AVAILABLE", "AGE"];
  if (command.showLabels) {
    headers.push("LABELS");
  }

  const rows = filtered.map((deployment) => {
    const name = command.allNamespaces
      ? `${deployment.metadata.namespace}/${deployment.metadata.name}`
      : deployment.metadata.name;
    const row = [
      name,
      `${deployment.status.readyReplicas}/${deployment.spec.replicas}`,
      String(deployment.status.updatedReplicas),
      String(deployment.status.availableReplicas),
      `${Math.max(0, ctx.clock.tick - deployment.metadata.creationTick)}s`,
    ];
    if (command.showLabels) {
      row.push(formatLabels(deployment.metadata.labels));
    }
    return row;
  });

  return { ok: true, output: formatTable(headers, rows) };
}

function getReplicaSets(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const replicaSets = command.name
    ? [ctx.store.get<KubeReplicaSet>("ReplicaSet", command.name, command.namespace)].filter(
        (replicaSet): replicaSet is KubeReplicaSet => replicaSet !== undefined,
      )
    : ctx.store.list<KubeReplicaSet>(
        "ReplicaSet",
        command.allNamespaces ? undefined : command.namespace,
      );

  if (command.name !== undefined && replicaSets.length === 0) {
    return notFound("replicasets.apps", command.name);
  }

  const selector = Object.entries(command.selector);
  const filtered = replicaSets
    .filter((replicaSet) =>
      selector.every(([key, value]) => replicaSet.metadata.labels[key] === value),
    )
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name));

  if (filtered.length === 0) {
    const scope = command.allNamespaces
      ? "No resources found."
      : `No resources found in ${command.namespace} namespace.`;
    return { ok: true, output: scope };
  }

  const headers = ["NAME", "DESIRED", "CURRENT", "READY", "AGE"];
  if (command.showLabels) {
    headers.push("LABELS");
  }

  const rows = filtered.map((replicaSet) => {
    const pods = replicaSetPods(ctx.store, replicaSet);
    const ready = pods.filter(isPodReady).length;
    const name = command.allNamespaces
      ? `${replicaSet.metadata.namespace}/${replicaSet.metadata.name}`
      : replicaSet.metadata.name;
    const row = [
      name,
      String(replicaSet.spec.replicas),
      String(pods.length),
      String(ready),
      `${Math.max(0, ctx.clock.tick - replicaSet.metadata.creationTick)}s`,
    ];
    if (command.showLabels) {
      row.push(formatLabels(replicaSet.metadata.labels));
    }
    return row;
  });

  return { ok: true, output: formatTable(headers, rows) };
}

function getServices(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const services = command.name
    ? [ctx.store.get<KubeService>("Service", command.name, command.namespace)].filter(
        (service): service is KubeService => service !== undefined,
      )
    : ctx.store.list<KubeService>("Service", command.allNamespaces ? undefined : command.namespace);

  if (command.name !== undefined && services.length === 0) {
    return notFound("services", command.name);
  }

  const selector = Object.entries(command.selector);
  const filtered = services
    .filter((service) => selector.every(([key, value]) => service.metadata.labels[key] === value))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name));

  if (filtered.length === 0) {
    const scope = command.allNamespaces
      ? "No resources found."
      : `No resources found in ${command.namespace} namespace.`;
    return { ok: true, output: scope };
  }

  const headers = ["NAME", "TYPE", "CLUSTER-IP", "EXTERNAL-IP", "PORT(S)", "AGE"];
  if (command.showLabels) {
    headers.push("LABELS");
  }

  const rows = filtered.map((service) => {
    const name = command.allNamespaces
      ? `${service.metadata.namespace}/${service.metadata.name}`
      : service.metadata.name;
    const ports = service.spec.ports
      .map(
        (port) =>
          `${port.port}${port.nodePort === undefined ? "" : `:${port.nodePort}`}/${port.targetPort}`,
      )
      .join(",");
    const row = [
      name,
      service.spec.type,
      service.spec.clusterIP === "None" ? "<none>" : service.spec.clusterIP,
      service.spec.type === "LoadBalancer" ? "<pending>" : "<none>",
      ports,
      `${Math.max(0, ctx.clock.tick - service.metadata.creationTick)}s`,
    ];
    if (command.showLabels) {
      row.push(formatLabels(service.metadata.labels));
    }
    return row;
  });

  return { ok: true, output: formatTable(headers, rows) };
}

function getEndpoints(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const services = command.name
    ? [ctx.store.get<KubeService>("Service", command.name, command.namespace)].filter(
        (service): service is KubeService => service !== undefined,
      )
    : ctx.store.list<KubeService>("Service", command.allNamespaces ? undefined : command.namespace);

  if (command.name !== undefined && services.length === 0) {
    return notFound("endpoints", command.name);
  }

  const selector = Object.entries(command.selector);
  const filtered = services
    .filter((service) => selector.every(([key, value]) => service.metadata.labels[key] === value))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name));

  if (filtered.length === 0) {
    const scope = command.allNamespaces
      ? "No resources found."
      : `No resources found in ${command.namespace} namespace.`;
    return { ok: true, output: scope };
  }

  const rows = filtered.map((service) => {
    const pods = servicePods(ctx, service);
    const port = service.spec.ports[0]?.targetPort ?? 80;
    const endpoints = pods.map((pod) => `${pod.status.podIP ?? "<none>"}:${port}`).join(",");
    const name = command.allNamespaces
      ? `${service.metadata.namespace}/${service.metadata.name}`
      : service.metadata.name;
    return [
      name,
      endpoints.length > 0 ? endpoints : "<none>",
      `${Math.max(0, ctx.clock.tick - service.metadata.creationTick)}s`,
    ];
  });

  return { ok: true, output: formatTable(["NAME", "ENDPOINTS", "AGE"], rows) };
}

function getDaemonSets(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const items = command.name
    ? [ctx.store.get<KubeDaemonSet>("DaemonSet", command.name, command.namespace)].filter(
        (item): item is KubeDaemonSet => item !== undefined,
      )
    : ctx.store.list<KubeDaemonSet>(
        "DaemonSet",
        command.allNamespaces ? undefined : command.namespace,
      );
  if (command.name !== undefined && items.length === 0) {
    return notFound("daemonsets.apps", command.name);
  }
  const rows = items
    .filter((item) => matchesLabels(item.metadata.labels, command.selector))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((item) => [
      command.allNamespaces
        ? `${item.metadata.namespace}/${item.metadata.name}`
        : item.metadata.name,
      String(item.status.desiredNumberScheduled),
      String(item.status.currentNumberScheduled),
      String(item.status.numberReady),
      `${Math.max(0, ctx.clock.tick - item.metadata.creationTick)}s`,
    ]);
  return rows.length === 0
    ? noResources(ctx, command)
    : {
        ok: true,
        output: formatTable(["NAME", "DESIRED", "CURRENT", "READY", "AGE"], rows),
      };
}

function getStatefulSets(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const items = command.name
    ? [ctx.store.get<KubeStatefulSet>("StatefulSet", command.name, command.namespace)].filter(
        (item): item is KubeStatefulSet => item !== undefined,
      )
    : ctx.store.list<KubeStatefulSet>(
        "StatefulSet",
        command.allNamespaces ? undefined : command.namespace,
      );
  if (command.name !== undefined && items.length === 0) {
    return notFound("statefulsets.apps", command.name);
  }
  const rows = items
    .filter((item) => matchesLabels(item.metadata.labels, command.selector))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((item) => [
      command.allNamespaces
        ? `${item.metadata.namespace}/${item.metadata.name}`
        : item.metadata.name,
      `${item.status.readyReplicas}/${item.spec.replicas}`,
      `${Math.max(0, ctx.clock.tick - item.metadata.creationTick)}s`,
    ]);
  return rows.length === 0
    ? noResources(ctx, command)
    : { ok: true, output: formatTable(["NAME", "READY", "AGE"], rows) };
}

function getJobs(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const items = command.name
    ? [ctx.store.get<KubeJob>("Job", command.name, command.namespace)].filter(
        (item): item is KubeJob => item !== undefined,
      )
    : ctx.store.list<KubeJob>("Job", command.allNamespaces ? undefined : command.namespace);
  if (command.name !== undefined && items.length === 0) {
    return notFound("jobs.batch", command.name);
  }
  const rows = items
    .filter((item) => matchesLabels(item.metadata.labels, command.selector))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((item) => {
      const status =
        item.status.succeeded >= item.spec.completions
          ? "Complete"
          : item.status.failed > 0
            ? "Failed"
            : item.status.active > 0
              ? "Running"
              : "Pending";
      return [
        command.allNamespaces
          ? `${item.metadata.namespace}/${item.metadata.name}`
          : item.metadata.name,
        status,
        `${item.status.succeeded}/${item.spec.completions}`,
        `${Math.max(0, ctx.clock.tick - item.metadata.creationTick)}s`,
      ];
    });
  return rows.length === 0
    ? noResources(ctx, command)
    : { ok: true, output: formatTable(["NAME", "STATUS", "COMPLETIONS", "AGE"], rows) };
}

function getCronJobs(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const items = command.name
    ? [ctx.store.get<KubeCronJob>("CronJob", command.name, command.namespace)].filter(
        (item): item is KubeCronJob => item !== undefined,
      )
    : ctx.store.list<KubeCronJob>("CronJob", command.allNamespaces ? undefined : command.namespace);
  if (command.name !== undefined && items.length === 0) {
    return notFound("cronjobs.batch", command.name);
  }
  const rows = items
    .filter((item) => matchesLabels(item.metadata.labels, command.selector))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((item) => {
      const active = ctx.store
        .list<KubeJob>("Job", item.metadata.namespace)
        .filter(
          (job) => job.metadata.labels.cronjob === item.metadata.name && job.status.active > 0,
        ).length;
      return [
        command.allNamespaces
          ? `${item.metadata.namespace}/${item.metadata.name}`
          : item.metadata.name,
        item.spec.schedule,
        "False",
        String(active),
        item.status.lastScheduleTick === undefined
          ? "<none>"
          : `${Math.max(0, ctx.clock.tick - item.status.lastScheduleTick)}s ago`,
        `${Math.max(0, ctx.clock.tick - item.metadata.creationTick)}s`,
      ];
    });
  return rows.length === 0
    ? noResources(ctx, command)
    : {
        ok: true,
        output: formatTable(
          ["NAME", "SCHEDULE", "SUSPEND", "ACTIVE", "LAST SCHEDULE", "AGE"],
          rows,
        ),
      };
}

function getResourceQuotas(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const items = command.name
    ? [ctx.store.get<KubeResourceQuota>("ResourceQuota", command.name, command.namespace)].filter(
        (item): item is KubeResourceQuota => item !== undefined,
      )
    : ctx.store.list<KubeResourceQuota>(
        "ResourceQuota",
        command.allNamespaces ? undefined : command.namespace,
      );
  if (command.name !== undefined && items.length === 0) {
    return notFound("resourcequotas", command.name);
  }
  const rows = items
    .filter((item) => matchesLabels(item.metadata.labels, command.selector))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((item) => [
      command.allNamespaces
        ? `${item.metadata.namespace}/${item.metadata.name}`
        : item.metadata.name,
      Object.entries(item.status.used ?? {})
        .map(([key, value]) => `${key}=${value}`)
        .join(",") || "<none>",
      Object.entries(item.spec.hard)
        .map(([key, value]) => `${key}=${value}`)
        .join(",") || "<none>",
      `${Math.max(0, ctx.clock.tick - item.metadata.creationTick)}s`,
    ]);
  return rows.length === 0
    ? noResources(ctx, command)
    : { ok: true, output: formatTable(["NAME", "USED", "HARD", "AGE"], rows) };
}

function getLimitRanges(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const items = command.name
    ? [ctx.store.get<KubeLimitRange>("LimitRange", command.name, command.namespace)].filter(
        (item): item is KubeLimitRange => item !== undefined,
      )
    : ctx.store.list<KubeLimitRange>(
        "LimitRange",
        command.allNamespaces ? undefined : command.namespace,
      );
  if (command.name !== undefined && items.length === 0) {
    return notFound("limitranges", command.name);
  }
  const rows = items
    .filter((item) => matchesLabels(item.metadata.labels, command.selector))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((item) => [
      command.allNamespaces
        ? `${item.metadata.namespace}/${item.metadata.name}`
        : item.metadata.name,
      String(item.spec.limits.length),
      `${Math.max(0, ctx.clock.tick - item.metadata.creationTick)}s`,
    ]);
  return rows.length === 0
    ? noResources(ctx, command)
    : { ok: true, output: formatTable(["NAME", "LIMITS", "AGE"], rows) };
}

function getPodDisruptionBudgets(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const items = command.name
    ? [
        ctx.store.get<KubePodDisruptionBudget>(
          "PodDisruptionBudget",
          command.name,
          command.namespace,
        ),
      ].filter((item): item is KubePodDisruptionBudget => item !== undefined)
    : ctx.store.list<KubePodDisruptionBudget>(
        "PodDisruptionBudget",
        command.allNamespaces ? undefined : command.namespace,
      );
  if (command.name !== undefined && items.length === 0) {
    return notFound("poddisruptionbudgets", command.name);
  }
  const rows = items
    .filter((item) => matchesLabels(item.metadata.labels, command.selector))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((item) => [
      command.allNamespaces
        ? `${item.metadata.namespace}/${item.metadata.name}`
        : item.metadata.name,
      String(item.spec.minAvailable ?? "<none>"),
      String(item.spec.maxUnavailable ?? "<none>"),
      String(item.status.disruptionsAllowed),
      `${Math.max(0, ctx.clock.tick - item.metadata.creationTick)}s`,
    ]);
  return rows.length === 0
    ? noResources(ctx, command)
    : {
        ok: true,
        output: formatTable(["NAME", "MIN AVAILABLE", "MAX UNAVAILABLE", "ALLOWED", "AGE"], rows),
      };
}

function getConfigMaps(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const configMaps = command.name
    ? [ctx.store.get<KubeConfigMap>("ConfigMap", command.name, command.namespace)].filter(
        (configMap): configMap is KubeConfigMap => configMap !== undefined,
      )
    : ctx.store.list<KubeConfigMap>(
        "ConfigMap",
        command.allNamespaces ? undefined : command.namespace,
      );

  if (command.name !== undefined && configMaps.length === 0) {
    return notFound("configmaps", command.name);
  }

  const selector = Object.entries(command.selector);
  const headers = ["NAME", "DATA", "AGE"];
  if (command.showLabels) {
    headers.push("LABELS");
  }
  const rows = configMaps
    .filter((configMap) =>
      selector.every(([key, value]) => configMap.metadata.labels[key] === value),
    )
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((configMap) => {
      const row = [
        command.allNamespaces
          ? `${configMap.metadata.namespace}/${configMap.metadata.name}`
          : configMap.metadata.name,
        String(Object.keys(configMap.data ?? {}).length),
        `${Math.max(0, ctx.clock.tick - configMap.metadata.creationTick)}s`,
      ];
      if (command.showLabels) {
        row.push(formatLabels(configMap.metadata.labels));
      }
      return row;
    });

  if (rows.length === 0) {
    return {
      ok: true,
      output: command.allNamespaces
        ? "No resources found."
        : `No resources found in ${command.namespace} namespace.`,
    };
  }

  return { ok: true, output: formatTable(headers, rows) };
}

function getSecrets(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const secrets = command.name
    ? [ctx.store.get<KubeSecret>("Secret", command.name, command.namespace)].filter(
        (secret): secret is KubeSecret => secret !== undefined,
      )
    : ctx.store.list<KubeSecret>("Secret", command.allNamespaces ? undefined : command.namespace);

  if (command.name !== undefined && secrets.length === 0) {
    return notFound("secrets", command.name);
  }

  const selector = Object.entries(command.selector);
  const headers = ["NAME", "TYPE", "DATA", "AGE"];
  if (command.showLabels) {
    headers.push("LABELS");
  }
  const rows = secrets
    .filter((secret) => selector.every(([key, value]) => secret.metadata.labels[key] === value))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((secret) => {
      const row = [
        command.allNamespaces
          ? `${secret.metadata.namespace}/${secret.metadata.name}`
          : secret.metadata.name,
        secret.type ?? "Opaque",
        String(Object.keys(secret.data ?? {}).length),
        `${Math.max(0, ctx.clock.tick - secret.metadata.creationTick)}s`,
      ];
      if (command.showLabels) {
        row.push(formatLabels(secret.metadata.labels));
      }
      return row;
    });

  if (rows.length === 0) {
    return {
      ok: true,
      output: command.allNamespaces
        ? "No resources found."
        : `No resources found in ${command.namespace} namespace.`,
    };
  }

  return { ok: true, output: formatTable(headers, rows) };
}

function noResources(
  _ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  return {
    ok: true,
    output: command.allNamespaces
      ? "No resources found."
      : `No resources found in ${command.namespace} namespace.`,
  };
}

function getSimple(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
  kind: string,
  resource: string,
  clusterScoped = false,
): CommandResult {
  const objects = command.name
    ? [
        ctx.store.get<KubeObject>(kind, command.name, clusterScoped ? "" : command.namespace),
      ].filter((object): object is KubeObject => object !== undefined)
    : ctx.store.list<KubeObject>(
        kind,
        clusterScoped || command.allNamespaces ? undefined : command.namespace,
      );

  if (command.name !== undefined && objects.length === 0) {
    return notFound(resource, command.name);
  }

  const rows = objects
    .filter((object) => matchesLabels(object.metadata.labels, command.selector))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((object) => [
      command.allNamespaces && !clusterScoped
        ? `${object.metadata.namespace}/${object.metadata.name}`
        : object.metadata.name,
      `${Math.max(0, ctx.clock.tick - object.metadata.creationTick)}s`,
    ]);

  if (rows.length === 0) {
    return clusterScoped ? { ok: true, output: "No resources found." } : noResources(ctx, command);
  }

  return { ok: true, output: formatTable(["NAME", "AGE"], rows) };
}

function getStorageClasses(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const items = command.name
    ? [ctx.store.get<KubeStorageClass>("StorageClass", command.name, "")].filter(
        (item): item is KubeStorageClass => item !== undefined,
      )
    : ctx.store.list<KubeStorageClass>("StorageClass");

  if (command.name !== undefined && items.length === 0) {
    return notFound("storageclasses.storage.k8s.io", command.name);
  }

  const rows = [...items]
    .filter((item) => matchesLabels(item.metadata.labels, command.selector))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((item) => [
      item.metadata.name,
      item.provisioner,
      item.reclaimPolicy ?? "Delete",
      item.volumeBindingMode ?? "Immediate",
      String(item.allowVolumeExpansion ?? false),
      `${Math.max(0, ctx.clock.tick - item.metadata.creationTick)}s`,
    ]);

  if (rows.length === 0) {
    return { ok: true, output: "No resources found." };
  }

  return {
    ok: true,
    output: formatTable(
      ["NAME", "PROVISIONER", "RECLAIMPOLICY", "VOLUMEBINDINGMODE", "ALLOWVOLUMEEXPANSION", "AGE"],
      rows,
    ),
  };
}

function getPersistentVolumes(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const items = command.name
    ? [ctx.store.get<KubePersistentVolume>("PersistentVolume", command.name, "")].filter(
        (item): item is KubePersistentVolume => item !== undefined,
      )
    : ctx.store.list<KubePersistentVolume>("PersistentVolume");

  if (command.name !== undefined && items.length === 0) {
    return notFound("persistentvolumes", command.name);
  }

  const rows = [...items]
    .filter((item) => matchesLabels(item.metadata.labels, command.selector))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((item) => [
      item.metadata.name,
      item.spec.capacity.storage,
      item.spec.accessModes.join(","),
      item.spec.reclaimPolicy ?? "Retain",
      item.status.phase,
      item.spec.claimRef === undefined
        ? ""
        : `${item.spec.claimRef.namespace}/${item.spec.claimRef.name}`,
      item.spec.storageClassName ?? "",
      `${Math.max(0, ctx.clock.tick - item.metadata.creationTick)}s`,
    ]);

  if (rows.length === 0) {
    return { ok: true, output: "No resources found." };
  }

  return {
    ok: true,
    output: formatTable(
      [
        "NAME",
        "CAPACITY",
        "ACCESS MODES",
        "RECLAIM POLICY",
        "STATUS",
        "CLAIM",
        "STORAGECLASS",
        "AGE",
      ],
      rows,
    ),
  };
}

function getPersistentVolumeClaims(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const items = command.name
    ? [
        ctx.store.get<KubePersistentVolumeClaim>(
          "PersistentVolumeClaim",
          command.name,
          command.namespace,
        ),
      ].filter((item): item is KubePersistentVolumeClaim => item !== undefined)
    : ctx.store.list<KubePersistentVolumeClaim>(
        "PersistentVolumeClaim",
        command.allNamespaces ? undefined : command.namespace,
      );

  if (command.name !== undefined && items.length === 0) {
    return notFound("persistentvolumeclaims", command.name);
  }

  const rows = [...items]
    .filter((item) => matchesLabels(item.metadata.labels, command.selector))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((item) => [
      command.allNamespaces
        ? `${item.metadata.namespace}/${item.metadata.name}`
        : item.metadata.name,
      item.status.phase,
      item.spec.volumeName ?? "",
      item.status.capacity ?? item.spec.resources.requests.storage,
      item.spec.accessModes.join(","),
      item.spec.storageClassName ?? "",
      `${Math.max(0, ctx.clock.tick - item.metadata.creationTick)}s`,
    ]);

  if (rows.length === 0) {
    return noResources(ctx, command);
  }

  return {
    ok: true,
    output: formatTable(
      ["NAME", "STATUS", "VOLUME", "CAPACITY", "ACCESS MODES", "STORAGECLASS", "AGE"],
      rows,
    ),
  };
}

function getNetworkPolicies(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const items = command.name
    ? [ctx.store.get<KubeNetworkPolicy>("NetworkPolicy", command.name, command.namespace)].filter(
        (item): item is KubeNetworkPolicy => item !== undefined,
      )
    : ctx.store.list<KubeNetworkPolicy>(
        "NetworkPolicy",
        command.allNamespaces ? undefined : command.namespace,
      );

  if (command.name !== undefined && items.length === 0) {
    return notFound("networkpolicies.networking.k8s.io", command.name);
  }

  const rows = [...items]
    .filter((item) => matchesLabels(item.metadata.labels, command.selector))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((item) => [
      command.allNamespaces
        ? `${item.metadata.namespace}/${item.metadata.name}`
        : item.metadata.name,
      formatLabels(item.spec.podSelector),
      `${Math.max(0, ctx.clock.tick - item.metadata.creationTick)}s`,
    ]);

  if (rows.length === 0) {
    return noResources(ctx, command);
  }

  return { ok: true, output: formatTable(["NAME", "POD-SELECTOR", "AGE"], rows) };
}

function getRoles(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  return getSimple(ctx, command, "Role", "roles.rbac.authorization.k8s.io");
}

function getRoleBindings(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const items = command.name
    ? [ctx.store.get<KubeRoleBinding>("RoleBinding", command.name, command.namespace)].filter(
        (item): item is KubeRoleBinding => item !== undefined,
      )
    : ctx.store.list<KubeRoleBinding>(
        "RoleBinding",
        command.allNamespaces ? undefined : command.namespace,
      );

  if (command.name !== undefined && items.length === 0) {
    return notFound("rolebindings.rbac.authorization.k8s.io", command.name);
  }

  const rows = [...items]
    .filter((item) => matchesLabels(item.metadata.labels, command.selector))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((item) => [
      command.allNamespaces
        ? `${item.metadata.namespace}/${item.metadata.name}`
        : item.metadata.name,
      `${item.roleRef.kind}/${item.roleRef.name}`,
      `${Math.max(0, ctx.clock.tick - item.metadata.creationTick)}s`,
    ]);

  if (rows.length === 0) {
    return noResources(ctx, command);
  }

  return { ok: true, output: formatTable(["NAME", "ROLE", "AGE"], rows) };
}

function getNamespaces(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const items = command.name
    ? [ctx.store.get<KubeNamespace>("Namespace", command.name, "")].filter(
        (item): item is KubeNamespace => item !== undefined,
      )
    : ctx.store.list<KubeNamespace>("Namespace");

  if (command.name !== undefined && items.length === 0) {
    return notFound("namespaces", command.name);
  }

  const rows = [...items]
    .filter((item) => matchesLabels(item.metadata.labels, command.selector))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((item) => [
      item.metadata.name,
      item.status.phase,
      `${Math.max(0, ctx.clock.tick - item.metadata.creationTick)}s`,
    ]);

  if (rows.length === 0) {
    return { ok: true, output: "No resources found." };
  }

  return { ok: true, output: formatTable(["NAME", "STATUS", "AGE"], rows) };
}

function getHorizontalPodAutoscalers(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const items = command.name
    ? [
        ctx.store.get<KubeHorizontalPodAutoscaler>(
          "HorizontalPodAutoscaler",
          command.name,
          command.namespace,
        ),
      ].filter((item): item is KubeHorizontalPodAutoscaler => item !== undefined)
    : ctx.store.list<KubeHorizontalPodAutoscaler>(
        "HorizontalPodAutoscaler",
        command.allNamespaces ? undefined : command.namespace,
      );

  if (command.name !== undefined && items.length === 0) {
    return notFound("horizontalpodautoscalers.autoscaling", command.name);
  }

  const rows = [...items]
    .filter((item) => matchesLabels(item.metadata.labels, command.selector))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((item) => {
      const status = item.status ?? {
        currentReplicas: 0,
        desiredReplicas: 0,
      };
      const target = hpaTarget(item);
      const utilization =
        target === undefined
          ? undefined
          : target.resource === "cpu"
            ? status.currentCPUUtilization
            : target.resource === "memory"
              ? status.currentMemoryUtilization
              : status.currentExternalMetric;
      return [
        command.allNamespaces
          ? `${item.metadata.namespace}/${item.metadata.name}`
          : item.metadata.name,
        `${item.spec.scaleTargetRef.kind}/${item.spec.scaleTargetRef.name}`,
        target === undefined
          ? "<none>"
          : `${target.resource}: ${
              utilization === undefined
                ? "<unknown>"
                : target.resource === "external"
                  ? String(utilization)
                  : `${utilization}%`
            }/${target.resource === "external" ? String(target.target) : `${target.target}%`}`,
        String(item.spec.minReplicas),
        String(item.spec.maxReplicas),
        String(status.currentReplicas),
        `${Math.max(0, ctx.clock.tick - item.metadata.creationTick)}s`,
      ];
    });

  if (rows.length === 0) {
    return noResources(ctx, command);
  }

  return {
    ok: true,
    output: formatTable(
      ["NAME", "REFERENCE", "TARGETS", "MINPODS", "MAXPODS", "REPLICAS", "AGE"],
      rows,
    ),
  };
}

function getEvents(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const items = command.name
    ? [ctx.store.get<KubeEvent>("Event", command.name, command.namespace)].filter(
        (item): item is KubeEvent => item !== undefined,
      )
    : ctx.store.list<KubeEvent>("Event", command.allNamespaces ? undefined : command.namespace);

  if (command.name !== undefined && items.length === 0) {
    return notFound("events", command.name);
  }

  const rows = [...items]
    .filter(
      (item) =>
        ctx.clock.tick - item.metadata.creationTick <= 300 &&
        matchesLabels(item.metadata.labels, command.selector),
    )
    .sort((left, right) => right.metadata.creationTick - left.metadata.creationTick)
    .map((item) => [
      `${Math.max(0, ctx.clock.tick - item.metadata.creationTick)}s`,
      item.type,
      item.reason,
      `${item.involvedObject.kind}/${
        command.allNamespaces ? `${item.involvedObject.namespace ?? item.metadata.namespace}/` : ""
      }${item.involvedObject.name}`,
      item.message,
    ]);

  if (rows.length === 0) {
    return noResources(ctx, command);
  }

  return {
    ok: true,
    output: formatTable(["LAST SEEN", "TYPE", "REASON", "OBJECT", "MESSAGE"], rows),
  };
}

function getIngresses(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const ingresses = command.name
    ? [ctx.store.get<KubeIngress>("Ingress", command.name, command.namespace)].filter(
        (ingress): ingress is KubeIngress => ingress !== undefined,
      )
    : ctx.store.list<KubeIngress>("Ingress", command.allNamespaces ? undefined : command.namespace);

  if (command.name !== undefined && ingresses.length === 0) {
    return notFound("ingresses.networking.k8s.io", command.name);
  }

  const selector = Object.entries(command.selector);
  const filtered = ingresses
    .filter((ingress) => selector.every(([key, value]) => ingress.metadata.labels[key] === value))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name));

  if (filtered.length === 0) {
    const scope = command.allNamespaces
      ? "No resources found."
      : `No resources found in ${command.namespace} namespace.`;
    return { ok: true, output: scope };
  }

  const headers = ["NAME", "CLASS", "HOSTS", "ADDRESS", "PORTS", "AGE"];
  if (command.showLabels) {
    headers.push("LABELS");
  }

  const rows = filtered.map((ingress) => {
    const name = command.allNamespaces
      ? `${ingress.metadata.namespace}/${ingress.metadata.name}`
      : ingress.metadata.name;
    const hosts = ingress.spec.rules.map((rule) => rule.host).join(",");
    const ports = ingress.spec.rules.map((rule) => rule.servicePort).join(",");
    const row = [
      name,
      ingress.spec.ingressClassName ?? "<none>",
      hosts,
      "<none>",
      ports,
      `${Math.max(0, ctx.clock.tick - ingress.metadata.creationTick)}s`,
    ];
    if (command.showLabels) {
      row.push(formatLabels(ingress.metadata.labels));
    }
    return row;
  });

  return { ok: true, output: formatTable(headers, rows) };
}

function getGatewayClasses(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const items = command.name
    ? [ctx.store.get<KubeGatewayClass>("GatewayClass", command.name, "")].filter(
        (item): item is KubeGatewayClass => item !== undefined,
      )
    : ctx.store.list<KubeGatewayClass>("GatewayClass");

  if (command.name !== undefined && items.length === 0) {
    return notFound("gatewayclasses.gateway.networking.k8s.io", command.name);
  }

  const rows = [...items]
    .filter((item) => matchesLabels(item.metadata.labels, command.selector))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((item) => [
      item.metadata.name,
      item.spec?.controllerName ?? "<none>",
      "True",
      `${Math.max(0, ctx.clock.tick - item.metadata.creationTick)}s`,
    ]);

  if (rows.length === 0) {
    return { ok: true, output: "No resources found." };
  }

  return { ok: true, output: formatTable(["NAME", "CONTROLLER", "ACCEPTED", "AGE"], rows) };
}

function getGateways(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const items = command.name
    ? [ctx.store.get<KubeGateway>("Gateway", command.name, command.namespace)].filter(
        (item): item is KubeGateway => item !== undefined,
      )
    : ctx.store.list<KubeGateway>("Gateway", command.allNamespaces ? undefined : command.namespace);

  if (command.name !== undefined && items.length === 0) {
    return notFound("gateways.gateway.networking.k8s.io", command.name);
  }

  const rows = [...items]
    .filter((item) => matchesLabels(item.metadata.labels, command.selector))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((item) => {
      const classExists =
        item.spec?.gatewayClassName !== undefined &&
        ctx.store.get<KubeGatewayClass>("GatewayClass", item.spec.gatewayClassName, "") !==
          undefined;
      return [
        command.allNamespaces
          ? `${item.metadata.namespace}/${item.metadata.name}`
          : item.metadata.name,
        item.spec?.gatewayClassName ?? "<none>",
        "10.96.10.1",
        classExists ? "True" : "False",
        `${Math.max(0, ctx.clock.tick - item.metadata.creationTick)}s`,
      ];
    });

  if (rows.length === 0) {
    return noResources(ctx, command);
  }

  return {
    ok: true,
    output: formatTable(["NAME", "CLASS", "ADDRESS", "PROGRAMMED", "AGE"], rows),
  };
}

function getHTTPRoutes(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "get" }>,
): CommandResult {
  const items = command.name
    ? [ctx.store.get<KubeHTTPRoute>("HTTPRoute", command.name, command.namespace)].filter(
        (item): item is KubeHTTPRoute => item !== undefined,
      )
    : ctx.store.list<KubeHTTPRoute>(
        "HTTPRoute",
        command.allNamespaces ? undefined : command.namespace,
      );

  if (command.name !== undefined && items.length === 0) {
    return notFound("httproutes.gateway.networking.k8s.io", command.name);
  }

  const rows = [...items]
    .filter((item) => matchesLabels(item.metadata.labels, command.selector))
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
    .map((item) => [
      command.allNamespaces
        ? `${item.metadata.namespace}/${item.metadata.name}`
        : item.metadata.name,
      (item.spec?.hostnames ?? []).join(",") || "*",
      `${Math.max(0, ctx.clock.tick - item.metadata.creationTick)}s`,
    ]);

  if (rows.length === 0) {
    return noResources(ctx, command);
  }

  return { ok: true, output: formatTable(["NAME", "HOSTNAMES", "AGE"], rows) };
}
