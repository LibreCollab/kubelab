import type { ParsedCommand } from "../kubectl";
import type {
  CommandResult,
  KubeDeployment,
  KubeGateway,
  KubeHTTPRoute,
  KubeIngress,
  KubeNode,
  KubeObject,
  KubeService,
  Pod,
} from "../types";
import type { EngineContext } from "./context";
import { formatLabels, notFound, notSimulated } from "./helpers";
import { servicePods } from "./network-policy";

export function executeDescribe(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "describe" }>,
): CommandResult {
  if (command.resource === "nodes") {
    return describeNode(ctx, command);
  }

  const genericKinds: Record<string, string> = {
    storageclasses: "StorageClass",
    persistentvolumes: "PersistentVolume",
    persistentvolumeclaims: "PersistentVolumeClaim",
    networkpolicies: "NetworkPolicy",
    resourcequotas: "ResourceQuota",
    limitranges: "LimitRange",
    poddisruptionbudgets: "PodDisruptionBudget",
    serviceaccounts: "ServiceAccount",
    roles: "Role",
    rolebindings: "RoleBinding",
    clusterroles: "ClusterRole",
    clusterrolebindings: "ClusterRoleBinding",
    namespaces: "Namespace",
    horizontalpodautoscalers: "HorizontalPodAutoscaler",
    events: "Event",
    jobs: "Job",
    cronjobs: "CronJob",
    statefulsets: "StatefulSet",
    daemonsets: "DaemonSet",
    replicasets: "ReplicaSet",
    configmaps: "ConfigMap",
    secrets: "Secret",
    gatewayclasses: "GatewayClass",
  };
  const genericKind = genericKinds[command.resource];
  if (genericKind !== undefined) {
    return describeGeneric(ctx, command, genericKind);
  }

  if (command.resource === "deployments") {
    return describeDeployment(ctx, command);
  }

  if (command.resource === "services") {
    return describeService(ctx, command);
  }

  if (command.resource === "ingresses") {
    return describeIngress(ctx, command);
  }

  if (command.resource === "gateways") {
    return describeGateway(ctx, command);
  }

  if (command.resource === "httproutes") {
    return describeHTTPRoute(ctx, command);
  }

  if (command.resource !== "pods") {
    const customKind = ctx.customKind(command.resource);
    if (ctx.store.get(customKind, command.name, command.namespace) !== undefined) {
      return describeGeneric(ctx, command, customKind);
    }
    return notSimulated("describing", command.resource);
  }

  const pod = ctx.store.get<Pod>("Pod", command.name, command.namespace);
  if (pod === undefined) {
    return notFound("pods", command.name);
  }

  const labels =
    Object.entries(pod.metadata.labels)
      .map(([key, value]) => `${key}=${value}`)
      .join(",") || "<none>";

  const lines = [
    `Name:         ${pod.metadata.name}`,
    `Namespace:    ${pod.metadata.namespace}`,
    `Node:         ${pod.spec.nodeName ?? "<none>"}`,
    `Status:       ${pod.status.phase}`,
    `Labels:       ${labels}`,
    "Containers:",
    ...pod.spec.containers.map((container) => {
      const containerStatus = pod.status.containerStatuses?.find(
        (status) => status.name === container.name,
      );
      return `  ${container.name}:\n    Image: ${container.image}${
        containerStatus === undefined
          ? ""
          : `\n    Ready: ${containerStatus.ready}\n    Restart Count: ${containerStatus.restartCount}${
              containerStatus.reason === undefined
                ? ""
                : `\n    State Reason: ${containerStatus.reason}`
            }`
      }`;
    }),
  ];

  if (pod.status.podIP !== undefined) {
    lines.push(`IP:           ${pod.status.podIP}`);
  }

  const securityContext = pod.spec.securityContext;
  if (securityContext !== undefined) {
    lines.push(
      `Security:     runAsNonRoot=${securityContext.runAsNonRoot ?? "<unset>"}${
        securityContext.runAsUser === undefined ? "" : ` runAsUser=${securityContext.runAsUser}`
      }${
        securityContext.seccompProfile === undefined
          ? ""
          : ` seccompProfile=${securityContext.seccompProfile.type}`
      }`,
    );
  }

  if (pod.spec.volumes !== undefined && pod.spec.volumes.length > 0) {
    lines.push("Volumes:");
    for (const volume of pod.spec.volumes) {
      const source =
        volume.persistentVolumeClaim === undefined
          ? volume.configMap !== undefined
            ? `ConfigMap/${volume.configMap.name}`
            : volume.secret !== undefined
              ? `Secret/${volume.secret.secretName}`
              : "<none>"
          : `PVC/${volume.persistentVolumeClaim.claimName}`;
      lines.push(`  ${volume.name}: ${source}`);
    }
  }

  for (const container of pod.spec.containers) {
    const containerSecurity = container.securityContext;
    if (containerSecurity !== undefined) {
      lines.push(
        `Container Security (${container.name}): allowPrivilegeEscalation=${containerSecurity.allowPrivilegeEscalation ?? "<unset>"} readOnlyRootFilesystem=${containerSecurity.readOnlyRootFilesystem ?? "<unset>"}${
          containerSecurity.capabilities?.drop === undefined
            ? ""
            : ` drop=${containerSecurity.capabilities.drop.join(",")}`
        }`,
      );
    }
  }

  if (pod.status.conditions !== undefined) {
    lines.push("Conditions:");
    for (const condition of pod.status.conditions) {
      lines.push(
        `  ${condition.type}: ${condition.status}${condition.reason === undefined ? "" : ` (${condition.reason})`}${condition.message === undefined ? "" : ` - ${condition.message}`}`,
      );
    }
  }

  if (pod.status.message !== undefined) {
    lines.push("", `Message:      ${pod.status.message}`);
  }

  return { ok: true, output: lines.join("\n") };
}

function describeNode(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "describe" }>,
): CommandResult {
  const node = ctx.store.get<KubeNode>("Node", command.name, "");
  if (node === undefined) {
    return notFound("nodes", command.name);
  }

  const pods = ctx.store.list<Pod>("Pod").filter((pod) => pod.spec.nodeName === node.metadata.name);
  return {
    ok: true,
    output: [
      `Name:               ${node.metadata.name}`,
      `Labels:             ${formatLabels(node.metadata.labels)}`,
      `Unschedulable:      ${node.spec?.unschedulable === true ? "true" : "false"}`,
      `Kubelet Version:    ${node.spec?.version ?? "v1.30.4"}`,
      `Taints:             ${
        node.spec?.taints === undefined || node.spec.taints.length === 0
          ? "<none>"
          : node.spec.taints
              .map((taint) =>
                taint.value === undefined
                  ? `${taint.key}:${taint.effect}`
                  : `${taint.key}=${taint.value}:${taint.effect}`,
              )
              .join(", ")
      }`,
      `Allocatable:        cpu=${node.status.allocatable.cpu}, memory=${node.status.allocatable.memory}`,
      `Non-terminated Pods: ${pods.length}`,
      ...pods.map((pod) => `  ${pod.metadata.namespace}/${pod.metadata.name}`),
    ].join("\n"),
  };
}

function describeGeneric(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "describe" }>,
  kind: string,
): CommandResult {
  const clusterScoped =
    kind === "GatewayClass" ||
    kind === "Namespace" ||
    kind === "PersistentVolume" ||
    kind === "StorageClass" ||
    kind === "ClusterRole" ||
    kind === "ClusterRoleBinding";
  const object = ctx.store.get<KubeObject>(
    kind,
    command.name,
    clusterScoped ? "" : command.namespace,
  );
  if (object === undefined) {
    return notFound(command.resource, command.name);
  }

  const { metadata: _metadata, ...rest } = object as unknown as Record<string, unknown>;
  return {
    ok: true,
    output: [
      `Name:       ${object.metadata.name}`,
      `Namespace:  ${object.metadata.namespace || "<none>"}`,
      `Labels:     ${formatLabels(object.metadata.labels)}`,
      JSON.stringify(rest, null, 2),
    ].join("\n"),
  };
}

function describeDeployment(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "describe" }>,
): CommandResult {
  const deployment = ctx.store.get<KubeDeployment>("Deployment", command.name, command.namespace);
  if (deployment === undefined) {
    return notFound("deployments.apps", command.name);
  }

  const containerLines = deployment.spec.template.containers.flatMap((container) => {
    const lines = [`  ${container.name}:`, `    Image: ${container.image}`];
    for (const source of container.envFrom ?? []) {
      lines.push(`    EnvFrom: ${source.kind}/${source.name}`);
    }
    for (const variable of container.env ?? []) {
      if (variable.source === undefined) {
        lines.push(`    ${variable.name}: ${variable.value}`);
      }
    }
    return lines;
  });

  return {
    ok: true,
    output: [
      `Name:                   ${deployment.metadata.name}`,
      `Namespace:              ${deployment.metadata.namespace}`,
      `Labels:                 ${formatLabels(deployment.metadata.labels)}`,
      `Selector:               ${formatLabels(deployment.spec.template.labels)}`,
      `Replicas:               ${deployment.spec.replicas} desired | ${deployment.status?.updatedReplicas ?? 0} updated | ${deployment.status?.availableReplicas ?? 0} available`,
      `StrategyType:           ${deployment.spec.strategy?.type ?? "RollingUpdate"}`,
      "Containers:",
      ...containerLines,
    ].join("\n"),
  };
}

function describeService(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "describe" }>,
): CommandResult {
  const service = ctx.store.get<KubeService>("Service", command.name, command.namespace);
  if (service === undefined) {
    return notFound("services", command.name);
  }

  const pods = servicePods(ctx, service);
  const ports = service.spec.ports ?? [];
  const endpoints = pods
    .map((pod) => `${pod.status.podIP ?? "<none>"}:${ports[0]?.targetPort ?? 80}`)
    .join(",");

  return {
    ok: true,
    output: [
      `Name:              ${service.metadata.name}`,
      `Namespace:         ${service.metadata.namespace}`,
      `Labels:            ${formatLabels(service.metadata.labels)}`,
      `Selector:          ${formatLabels(service.spec.selector ?? {})}`,
      `Type:              ${service.spec.type}`,
      `IP:                ${service.spec.clusterIP}`,
      `Port:              ${ports.map((port) => `${port.port}/${port.targetPort}`).join(", ")}`,
      `Endpoints:         ${endpoints.length > 0 ? endpoints : "<none>"}`,
      `Session Affinity:  None`,
    ].join("\n"),
  };
}

function describeIngress(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "describe" }>,
): CommandResult {
  const ingress = ctx.store.get<KubeIngress>("Ingress", command.name, command.namespace);
  if (ingress === undefined) {
    return notFound("ingresses.networking.k8s.io", command.name);
  }

  return {
    ok: true,
    output: [
      `Name:             ${ingress.metadata.name}`,
      `Namespace:        ${ingress.metadata.namespace}`,
      `Labels:           ${formatLabels(ingress.metadata.labels)}`,
      `Ingress Class:    ${ingress.spec.ingressClassName ?? "<none>"}`,
      "Rules:",
      ...(ingress.spec.rules ?? []).map(
        (rule) =>
          `  Host: ${rule.host}\n  Path: ${rule.path}\n  Backend: ${rule.serviceName}:${rule.servicePort}`,
      ),
    ].join("\n"),
  };
}

function describeGateway(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "describe" }>,
): CommandResult {
  const gateway = ctx.store.get<KubeGateway>("Gateway", command.name, command.namespace);
  if (gateway === undefined) {
    return notFound("gateways.gateway.networking.k8s.io", command.name);
  }
  return {
    ok: true,
    output: [
      `Name:             ${gateway.metadata.name}`,
      `Namespace:        ${gateway.metadata.namespace}`,
      `Labels:           ${formatLabels(gateway.metadata.labels)}`,
      `Gateway Class:    ${gateway.spec?.gatewayClassName ?? "<none>"}`,
      "Listeners:",
      ...(gateway.spec?.listeners ?? []).map(
        (listener) =>
          `  ${listener.name}: ${listener.protocol}:${listener.port}${
            listener.hostname ? ` (${listener.hostname})` : ""
          }${
            listener.tls?.certificateRefs?.length
              ? ` tls=${listener.tls.certificateRefs.map((ref) => ref.name).join(",")}`
              : ""
          }`,
      ),
    ].join("\n"),
  };
}

function describeHTTPRoute(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "describe" }>,
): CommandResult {
  const route = ctx.store.get<KubeHTTPRoute>("HTTPRoute", command.name, command.namespace);
  if (route === undefined) {
    return notFound("httproutes.gateway.networking.k8s.io", command.name);
  }
  return {
    ok: true,
    output: [
      `Name:             ${route.metadata.name}`,
      `Namespace:        ${route.metadata.namespace}`,
      `Labels:           ${formatLabels(route.metadata.labels)}`,
      `Hostnames:        ${(route.spec?.hostnames ?? []).join(", ") || "*"}`,
      `Parent Refs:      ${(route.spec?.parentRefs ?? []).map((ref) => `${ref.namespace ? `${ref.namespace}/` : ""}${ref.name}`).join(", ") || "<none>"}`,
      "Rules:",
      ...(route.spec?.rules ?? []).map((rule) => {
        const paths = (rule.matches ?? []).map((m) => m.path?.value ?? "/").join(", ") || "/";
        const backends = (rule.backendRefs ?? [])
          .map((b) => (b.port === undefined ? b.name : `${b.name}:${b.port}`))
          .join(", ");
        return `  Path: ${paths} -> Backend: ${backends || "<none>"}`;
      }),
    ].join("\n"),
  };
}
