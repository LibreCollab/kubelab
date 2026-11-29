import { resolveServiceDns } from "../dns";
import { MAX_REPLICAS, type ParsedCommand } from "../kubectl";
import { isPodReady } from "../selectors";
import type {
  CommandResult,
  KubeConfigMap,
  KubeCronJob,
  KubeDeployment,
  KubeIngress,
  KubeJob,
  KubeObject,
  KubePersistentVolume,
  KubePersistentVolumeClaim,
  KubeRole,
  KubeRoleBinding,
  KubeSecret,
  KubeService,
  KubeStorageClass,
  Pod,
  PodTemplate,
} from "../types";
import type { EngineContext } from "./context";
import {
  currentReplicaSet,
  decodeBase64,
  deploymentPods,
  encodeBase64,
  matchesIngressPath,
  notFound,
  notSimulated,
  replicaSetPods,
  replicaSetsFor,
} from "./helpers";
import { ingressAllowed, servicePods } from "./network-policy";

export function executeRun(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "run" }>,
): CommandResult {
  if (ctx.store.get<Pod>("Pod", command.name, command.namespace) !== undefined) {
    return {
      ok: false,
      output: `Error from server (AlreadyExists): pods "${command.name}" already exists`,
    };
  }

  const tick = ctx.clock.tick;
  const pod: Pod = {
    apiVersion: "v1",
    kind: "Pod",
    metadata: {
      name: command.name,
      namespace: command.namespace,
      labels: { run: command.name, ...command.labels },
      uid: ctx.nextUid("pod"),
      resourceVersion: 0,
      creationTick: tick,
    },
    spec: {
      containers: [{ name: command.name, image: command.image }],
    },
    status: {
      phase: "Pending",
    },
  };

  const stored = ctx.store.upsert(pod);
  ctx.events.emit({ type: "pod.created", tick, pod: stored });

  return { ok: true, output: `pod/${command.name} created` };
}

export function executeCreateDeployment(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "create"; resource: "deployments" }>,
): CommandResult {
  if (command.replicas > MAX_REPLICAS) {
    return { ok: false, output: `error: replicas must be at most ${MAX_REPLICAS}` };
  }

  if (ctx.store.get<KubeDeployment>("Deployment", command.name, command.namespace)) {
    return {
      ok: false,
      output: `Error from server (AlreadyExists): deployments.apps "${command.name}" already exists`,
    };
  }

  const tick = ctx.clock.tick;
  const imageName = command.image.split("/").pop() ?? command.name;
  const containerName = imageName.split("@")[0]?.split(":")[0] ?? command.name;
  const template: PodTemplate = {
    labels: { app: command.name },
    containers: [{ name: containerName, image: command.image }],
  };
  const deployment: KubeDeployment = {
    apiVersion: "apps/v1",
    kind: "Deployment",
    metadata: {
      name: command.name,
      namespace: command.namespace,
      labels: { app: command.name },
      uid: ctx.nextUid("deployment"),
      resourceVersion: 0,
      creationTick: tick,
    },
    spec: {
      replicas: command.replicas,
      template,
    },
    status: {
      replicas: 0,
      readyReplicas: 0,
      updatedReplicas: 0,
      availableReplicas: 0,
    },
  };

  ctx.store.upsert(deployment);
  return { ok: true, output: `deployment.apps/${command.name} created` };
}

export function executeCreateConfigMap(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "create"; resource: "configmaps" }>,
): CommandResult {
  if (ctx.store.get<KubeConfigMap>("ConfigMap", command.name, command.namespace)) {
    return {
      ok: false,
      output: `Error from server (AlreadyExists): configmaps "${command.name}" already exists`,
    };
  }

  ctx.store.upsert<KubeConfigMap>({
    apiVersion: "v1",
    kind: "ConfigMap",
    metadata: {
      name: command.name,
      namespace: command.namespace,
      labels: { app: command.name },
      uid: ctx.nextUid("configmap"),
      resourceVersion: 0,
      creationTick: ctx.clock.tick,
    },
    data: command.data,
  });

  return { ok: true, output: `configmap/${command.name} created` };
}

export function executeCreateSecret(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "create"; resource: "secrets" }>,
): CommandResult {
  if (ctx.store.get<KubeSecret>("Secret", command.name, command.namespace)) {
    return {
      ok: false,
      output: `Error from server (AlreadyExists): secrets "${command.name}" already exists`,
    };
  }

  ctx.store.upsert<KubeSecret>({
    apiVersion: "v1",
    kind: "Secret",
    type: "Opaque",
    metadata: {
      name: command.name,
      namespace: command.namespace,
      labels: { app: command.name },
      uid: ctx.nextUid("secret"),
      resourceVersion: 0,
      creationTick: ctx.clock.tick,
    },
    data: Object.fromEntries(
      Object.entries(command.data).map(([name, value]) => [name, encodeBase64(value)]),
    ),
  });

  return { ok: true, output: `secret/${command.name} created` };
}

export function executeCreateIngress(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "create"; resource: "ingresses" }>,
): CommandResult {
  if (ctx.store.get<KubeIngress>("Ingress", command.name, command.namespace)) {
    return {
      ok: false,
      output: `Error from server (AlreadyExists): ingresses.networking.k8s.io "${command.name}" already exists`,
    };
  }

  ctx.store.upsert<KubeIngress>({
    apiVersion: "networking.k8s.io/v1",
    kind: "Ingress",
    metadata: {
      name: command.name,
      namespace: command.namespace,
      labels: { app: command.name },
      uid: ctx.nextUid("ingress"),
      resourceVersion: 0,
      creationTick: ctx.clock.tick,
    },
    spec: {
      ...(command.ingressClassName === undefined
        ? {}
        : { ingressClassName: command.ingressClassName }),
      rules: [command.rule],
    },
  });

  return { ok: true, output: `ingress.networking.k8s.io/${command.name} created` };
}

export function executeExec(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "exec" }>,
): CommandResult {
  const pod = ctx.store.get<Pod>("Pod", command.name, command.namespace);
  if (pod === undefined) {
    return notFound("pods", command.name);
  }
  if (pod.status.phase !== "Running") {
    return {
      ok: false,
      output: `error: pod "${command.name}" is not running (${pod.status.phase})`,
    };
  }

  if (command.command === "nslookup" || command.command === "getent") {
    let query: string | undefined;
    if (command.command === "getent") {
      if (command.args[0] !== "hosts" || command.args.length !== 2) {
        return { ok: false, output: "getent: usage: getent hosts <name>" };
      }
      query = command.args[1];
    } else {
      if (command.args.length !== 1) {
        return { ok: false, output: "nslookup: usage: nslookup <name>" };
      }
      query = command.args[0];
    }
    if (query === undefined) {
      return { ok: false, output: `${command.command}: missing host` };
    }

    const target = resolveServiceDns(query, command.namespace);
    const service =
      target === undefined
        ? undefined
        : ctx.store.get<KubeService>("Service", target.name, target.namespace);

    if (target === undefined || service === undefined) {
      return {
        ok: false,
        output: `** server can't find ${query}: NXDOMAIN`,
      };
    }

    const addresses =
      service.spec.clusterIP === "None"
        ? servicePods(ctx, service).flatMap((pod) =>
            pod.status.podIP === undefined ? [] : [pod.status.podIP],
          )
        : [service.spec.clusterIP];
    if (addresses.length === 0) {
      return {
        ok: false,
        output: `** server can't find ${query}: NXDOMAIN`,
      };
    }

    if (command.command === "getent") {
      return {
        ok: true,
        output: addresses.map((address) => `${address} ${target.canonical}`).join("\n"),
      };
    }

    return {
      ok: true,
      output: [
        "Server:         10.96.0.10",
        "Address:        10.96.0.10:53",
        "",
        `Name:           ${target.canonical}`,
        ...addresses.map((address) => `Address:        ${address}`),
      ].join("\n"),
    };
  }

  if (command.command === "cat" && command.args.length === 1) {
    const path = command.args[0];
    if (path === "/var/run/secrets/kubernetes.io/serviceaccount/token") {
      return {
        ok: true,
        output: `kubelab-token.${pod.metadata.namespace}.${pod.spec.serviceAccountName ?? "default"}.${pod.metadata.uid}`,
      };
    }
    if (path === "/var/run/secrets/kubernetes.io/serviceaccount/namespace") {
      return { ok: true, output: pod.metadata.namespace };
    }
    if (path === "/var/run/secrets/kubernetes.io/serviceaccount/ca.crt") {
      return {
        ok: true,
        output: "-----BEGIN CERTIFICATE-----\nKUBELAB-CA\n-----END CERTIFICATE-----",
      };
    }
    return { ok: false, output: `cat: ${path}: No such file or directory` };
  }

  if (command.command === "env" || command.command === "printenv") {
    const container = pod.spec.containers[0];
    const resolvedEnv = new Map<string, string>();
    for (const source of container?.envFrom ?? []) {
      if (source.kind === "ConfigMap") {
        const configMap = ctx.store.get<KubeConfigMap>(
          "ConfigMap",
          source.name,
          pod.metadata.namespace,
        );
        for (const [key, value] of Object.entries(configMap?.data ?? {})) {
          resolvedEnv.set(key, value);
        }
      }
      if (source.kind === "Secret") {
        const secret = ctx.store.get<KubeSecret>("Secret", source.name, pod.metadata.namespace);
        for (const [key, value] of Object.entries(secret?.data ?? {})) {
          resolvedEnv.set(key, decodeBase64(value));
        }
      }
    }
    for (const entry of container?.env ?? []) {
      resolvedEnv.set(entry.name, entry.value);
    }

    if (command.command === "printenv") {
      const name = command.args[0];
      if (name === undefined) {
        return { ok: false, output: "printenv: missing variable name" };
      }
      const value = resolvedEnv.get(name);
      return value === undefined
        ? { ok: false, output: `printenv: ${name}: not found` }
        : { ok: true, output: value };
    }

    return {
      ok: true,
      output: [...resolvedEnv.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([name, value]) => `${name}=${value}`)
        .join("\n"),
    };
  }

  if (command.command === "curl") {
    let hostHeader: string | undefined;
    for (let index = 0; index < command.args.length; index += 1) {
      const argument = command.args[index];
      let headerValue: string | undefined;
      if (argument === "-H" || argument === "--header") {
        headerValue = command.args[index + 1];
        index += 1;
      } else if (argument?.startsWith("--header=")) {
        headerValue = argument.slice("--header=".length);
      }
      if (headerValue?.toLowerCase().startsWith("host:")) {
        hostHeader = headerValue.slice("host:".length).trim().split(":")[0] ?? "";
      }
    }
    const url = command.args.find(
      (argument) => argument.startsWith("http://") || argument.startsWith("https://"),
    );

    let host = hostHeader;
    let path = "/";
    let secure = false;
    let urlPort: number | undefined;

    if (url !== undefined) {
      try {
        const parsed = new URL(url);
        host = host ?? parsed.hostname;
        path = parsed.pathname.length === 0 ? "/" : parsed.pathname;
        secure = parsed.protocol === "https:";
        if (parsed.port.length > 0) {
          const parsedPort = Number(parsed.port);
          if (Number.isInteger(parsedPort) && parsedPort > 0) {
            urlPort = parsedPort;
          }
        }
      } catch {
        return { ok: false, output: `curl: (3) URL rejected: ${url}` };
      }
    }

    if (host === undefined || host.length === 0) {
      return { ok: false, output: "curl: (6) Could not resolve host" };
    }

    const route = ctx.store
      .list<KubeIngress>("Ingress", command.namespace)
      .flatMap((ingress) =>
        (ingress.spec.rules ?? []).map((rule) => ({
          ingress,
          rule,
        })),
      )
      .filter(
        ({ rule }) =>
          rule.host.toLowerCase() === host.toLowerCase() && matchesIngressPath(rule.path, path),
      )
      .sort((left, right) => right.rule.path.length - left.rule.path.length)[0];

    if (secure) {
      const tlsHosts = route?.ingress.spec.tls?.flatMap((tls) => tls.hosts) ?? [];
      if (
        route === undefined ||
        !tlsHosts.some((entry) => entry.toLowerCase() === host.toLowerCase())
      ) {
        return {
          ok: false,
          output: `curl: (35) SSL connect error\nno TLS certificate matches ${host}`,
        };
      }
    }

    if (route === undefined) {
      const dnsTarget = resolveServiceDns(host, command.namespace);
      const directService =
        dnsTarget === undefined
          ? undefined
          : ctx.store.get<KubeService>("Service", dnsTarget.name, dnsTarget.namespace);
      if (directService !== undefined) {
        const servicePorts = directService.spec.ports ?? [];
        const matchedPort =
          urlPort === undefined
            ? servicePorts[0]?.port
            : servicePorts.find((entry) => entry.port === urlPort)?.port;
        if (urlPort !== undefined && matchedPort === undefined) {
          return {
            ok: false,
            output: `curl: (7) Failed to connect to ${host} port ${urlPort}: Connection refused`,
          };
        }
        const backend = servicePods(ctx, directService)[0];
        if (backend === undefined) {
          return {
            ok: false,
            output: `HTTP/1.1 503 Service Unavailable\nContent-Type: text/plain\n\nno ready endpoints for ${directService.metadata.name}`,
          };
        }
        if (!ingressAllowed(ctx, backend, pod, matchedPort ?? 80)) {
          return {
            ok: true,
            output: `HTTP/1.1 403 Forbidden\nContent-Type: text/plain\n\nNetworkPolicy denied access to ${directService.metadata.name}`,
          };
        }
        return {
          ok: true,
          output: [
            "HTTP/1.1 200 OK",
            "Content-Type: text/plain",
            `X-Kubelab-Backend: ${directService.metadata.name}`,
            "",
            `${directService.metadata.name} -> ${backend.metadata.name} (${backend.status.podIP ?? "<none>"})`,
          ].join("\n"),
        };
      }

      return {
        ok: false,
        output: `HTTP/1.1 404 Not Found\nContent-Type: text/plain\n\nno Ingress rule for ${host}${path}`,
      };
    }

    const service = ctx.store.get<KubeService>(
      "Service",
      route.rule.serviceName,
      route.ingress.metadata.namespace,
    );
    const backend = service === undefined ? undefined : servicePods(ctx, service)[0];
    if (
      service === undefined ||
      !service.spec.ports.some((port) => port.port === route.rule.servicePort) ||
      backend === undefined
    ) {
      return {
        ok: false,
        output: `HTTP/1.1 503 Service Unavailable\nContent-Type: text/plain\n\nno ready endpoints for ${route.rule.serviceName}`,
      };
    }

    if (!ingressAllowed(ctx, backend, pod, route.rule.servicePort)) {
      return {
        ok: true,
        output: `HTTP/1.1 403 Forbidden\nContent-Type: text/plain\n\nNetworkPolicy denied access to ${service.metadata.name}`,
      };
    }

    return {
      ok: true,
      output: [
        "HTTP/1.1 200 OK",
        "Content-Type: text/plain",
        `X-Kubelab-Backend: ${service.metadata.name}`,
        "",
        `${route.ingress.metadata.name} -> ${service.metadata.name} -> ${backend.metadata.name} (${backend.status.podIP ?? "<none>"})`,
      ].join("\n"),
    };
  }

  return { ok: false, output: `error: executable file not found: ${command.command}` };
}

export function executeExpose(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "expose" }>,
): CommandResult {
  if (ctx.store.get<KubeService>("Service", command.serviceName, command.namespace)) {
    return {
      ok: false,
      output: `Error from server (AlreadyExists): services "${command.serviceName}" already exists`,
    };
  }

  let selector: Record<string, string>;

  if (command.resource === "deployments") {
    const deployment = ctx.store.get<KubeDeployment>("Deployment", command.name, command.namespace);
    if (deployment === undefined) {
      return notFound("deployments.apps", command.name);
    }
    selector = { ...deployment.spec.template.labels };
  } else {
    const pod = ctx.store.get<Pod>("Pod", command.name, command.namespace);
    if (pod === undefined) {
      return notFound("pods", command.name);
    }
    selector = Object.fromEntries(
      Object.entries(pod.metadata.labels).filter(
        ([key]) => key !== "pod-template-hash" && key !== "deployment",
      ),
    );
  }

  const service: KubeService = {
    apiVersion: "v1",
    kind: "Service",
    metadata: {
      name: command.serviceName,
      namespace: command.namespace,
      labels: { ...selector },
      uid: ctx.nextUid("service"),
      resourceVersion: 0,
      creationTick: ctx.clock.tick,
    },
    spec: {
      type: command.serviceType,
      selector,
      ports: [
        {
          port: command.port,
          targetPort: command.targetPort,
          ...(command.serviceType === "NodePort" ? { nodePort: ctx.nextNodePort() } : {}),
        },
      ],
      clusterIP: ctx.nextServiceIp(),
    },
  };

  ctx.store.upsert(service);
  return { ok: true, output: `service/${command.serviceName} exposed` };
}

export function executeScale(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "scale" }>,
): CommandResult {
  if (command.replicas > MAX_REPLICAS) {
    return { ok: false, output: `error: replicas must be at most ${MAX_REPLICAS}` };
  }

  const deployment = ctx.store.get<KubeDeployment>("Deployment", command.name, command.namespace);
  if (deployment === undefined) {
    return notFound("deployments.apps", command.name);
  }

  ctx.store.upsert({
    ...deployment,
    spec: { ...deployment.spec, replicas: command.replicas },
    status: {
      replicas: 0,
      readyReplicas: 0,
      updatedReplicas: 0,
      availableReplicas: 0,
    },
  });
  return { ok: true, output: `deployment.apps/${command.name} scaled` };
}

export function executeSetImage(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "set"; action: "image" }>,
): CommandResult {
  const deployment = ctx.store.get<KubeDeployment>("Deployment", command.name, command.namespace);
  if (deployment === undefined) {
    return notFound("deployments.apps", command.name);
  }

  if (
    !deployment.spec.template.containers.some((container) => container.name === command.container)
  ) {
    return { ok: false, output: `error: unable to find container named ${command.container}` };
  }

  ctx.store.upsert({
    ...deployment,
    spec: {
      ...deployment.spec,
      template: {
        ...deployment.spec.template,
        containers: deployment.spec.template.containers.map((container) =>
          container.name === command.container ? { ...container, image: command.image } : container,
        ),
      },
    },
    status: {
      replicas: 0,
      readyReplicas: 0,
      updatedReplicas: 0,
      availableReplicas: 0,
    },
  });

  return { ok: true, output: `deployment.apps/${command.name} image updated` };
}

export function executeSetEnv(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "set"; action: "env" }>,
): CommandResult {
  const deployment = ctx.store.get<KubeDeployment>("Deployment", command.name, command.namespace);
  if (deployment === undefined) {
    return notFound("deployments.apps", command.name);
  }

  const configMap =
    command.fromKind === "ConfigMap"
      ? ctx.store.get<KubeConfigMap>("ConfigMap", command.fromName, command.namespace)
      : undefined;
  const secret =
    command.fromKind === "Secret"
      ? ctx.store.get<KubeSecret>("Secret", command.fromName, command.namespace)
      : undefined;
  const source = configMap ?? secret;

  if (source === undefined) {
    return notFound(`${command.fromKind.toLowerCase()}s`, command.fromName);
  }

  let values: Record<string, string>;
  try {
    values =
      command.fromKind === "Secret"
        ? Object.fromEntries(
            Object.entries(source.data ?? {}).map(([name, value]) => [name, decodeBase64(value)]),
          )
        : (source.data ?? {});
  } catch {
    return {
      ok: false,
      output: `error: ${command.fromKind.toLowerCase()} "${command.fromName}" contains invalid data`,
    };
  }

  ctx.store.upsert({
    ...deployment,
    spec: {
      ...deployment.spec,
      template: {
        ...deployment.spec.template,
        containers: deployment.spec.template.containers.map((container) => {
          const env = [...(container.env ?? [])];
          for (const [name, value] of Object.entries(values)) {
            const existing = env.findIndex((variable) => variable.name === name);
            const entry = {
              name,
              value,
              source: { kind: command.fromKind, name: command.fromName },
            };
            if (existing === -1) {
              env.push(entry);
            } else {
              env[existing] = entry;
            }
          }

          const envFrom = [...(container.envFrom ?? [])];
          if (
            !envFrom.some(
              (entry) => entry.kind === command.fromKind && entry.name === command.fromName,
            )
          ) {
            envFrom.push({ kind: command.fromKind, name: command.fromName });
          }

          return { ...container, env, envFrom };
        }),
      },
    },
    status: {
      replicas: 0,
      readyReplicas: 0,
      updatedReplicas: 0,
      availableReplicas: 0,
    },
  });

  return { ok: true, output: `deployment.apps/${command.name} env updated` };
}

export function executeRollout(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "rollout" }>,
): CommandResult {
  const deployment = ctx.store.get<KubeDeployment>("Deployment", command.name, command.namespace);
  if (deployment === undefined) {
    return notFound("deployments.apps", command.name);
  }

  if (command.action === "undo") {
    const replicaSets = replicaSetsFor(ctx.store, deployment);
    const current = currentReplicaSet(ctx.store, deployment);
    const previous =
      current === undefined
        ? [...replicaSets].sort((left, right) => right.spec.revision - left.spec.revision)[0]
        : replicaSets
            .filter((replicaSet) => replicaSet.spec.revision < current.spec.revision)
            .sort((left, right) => right.spec.revision - left.spec.revision)[0];

    if (previous === undefined) {
      return {
        ok: false,
        output: `error: no rollout history found for deployment "${command.name}"`,
      };
    }

    const nextRevision =
      Math.max(0, ...replicaSets.map((replicaSet) => replicaSet.spec.revision)) + 1;
    ctx.store.upsert({
      ...previous,
      spec: { ...previous.spec, revision: nextRevision },
    });
    ctx.store.upsert({
      ...deployment,
      spec: { ...deployment.spec, template: previous.spec.template },
      status: {
        replicas: 0,
        readyReplicas: 0,
        updatedReplicas: 0,
        availableReplicas: 0,
      },
    });

    return { ok: true, output: `deployment.apps/${command.name} rolled back` };
  }

  const pods = deploymentPods(ctx.store, deployment);
  const ready = pods.filter(isPodReady).length;
  const current = currentReplicaSet(ctx.store, deployment);
  const desired = deployment.spec.replicas;
  const currentDesired = current?.spec.replicas ?? 0;

  if (ready === desired && pods.length === desired && currentDesired === desired) {
    return { ok: true, output: `deployment "${command.name}" successfully rolled out` };
  }

  if (desired === 0) {
    return {
      ok: true,
      output: `Waiting for deployment "${command.name}" scale down to finish: ${pods.length} old replicas remain`,
    };
  }

  if (pods.length > desired) {
    return {
      ok: true,
      output: `Waiting for deployment "${command.name}" scale down to finish: ${pods.length - desired} old replicas remain`,
    };
  }

  return {
    ok: true,
    output: `Waiting for deployment "${command.name}" rollout to finish: ${ready} out of ${desired} updated replicas are available...`,
  };
}

export function executeLogs(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "logs" }>,
): CommandResult {
  const pod = ctx.store.get<Pod>("Pod", command.name, command.namespace);
  if (pod === undefined) {
    return notFound("pods", command.name);
  }

  if (command.container !== undefined) {
    if (!pod.spec.containers.some((container) => container.name === command.container)) {
      return {
        ok: false,
        output: `error: container ${command.container} is not valid for pod ${command.name}`,
      };
    }
  } else if (pod.spec.containers.length > 1) {
    return {
      ok: false,
      output: `error: a container name must be specified for pod ${command.name}`,
    };
  }

  return { ok: true, output: (pod.logs ?? ["(no logs)"]).join("\n") };
}

export function executeAuth(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "auth" }>,
): CommandResult {
  const match = /^system:serviceaccount:([^:]+):(.+)$/.exec(command.as ?? "");
  if (match === null) {
    return { ok: true, output: "no" };
  }
  const [, saNamespace, name] = match;
  if (saNamespace === undefined || name === undefined) {
    return { ok: true, output: "no" };
  }

  const allowed = [
    ...ctx.store.list<KubeRoleBinding>("RoleBinding", command.namespace),
    ...ctx.store.list<KubeRoleBinding>("ClusterRoleBinding"),
  ]
    .filter((binding) =>
      binding.subjects.some(
        (subject) =>
          subject.kind === "ServiceAccount" &&
          subject.name === name &&
          (subject.namespace ?? binding.metadata.namespace) === saNamespace,
      ),
    )
    .some((binding) => {
      const role =
        binding.roleRef.kind === "ClusterRole"
          ? ctx.store.get<KubeRole>("ClusterRole", binding.roleRef.name, "")
          : ctx.store.get<KubeRole>("Role", binding.roleRef.name, binding.metadata.namespace);
      return (
        role?.rules.some(
          (rule) =>
            (rule.verbs.includes(command.subjectVerb) || rule.verbs.includes("*")) &&
            (rule.resources.includes(command.subjectResource) || rule.resources.includes("*")),
        ) ?? false
      );
    });

  return { ok: true, output: allowed ? "yes" : "no" };
}

export function executeDelete(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "delete" }>,
): CommandResult {
  const tick = ctx.clock.tick;

  if (command.resource === "deployments") {
    const deployment = ctx.store.get<KubeDeployment>("Deployment", command.name, command.namespace);
    if (deployment === undefined) {
      return notFound("deployments.apps", command.name);
    }

    for (const replicaSet of replicaSetsFor(ctx.store, deployment)) {
      for (const pod of replicaSetPods(ctx.store, replicaSet)) {
        ctx.store.delete("Pod", pod.metadata.name, pod.metadata.namespace);
        ctx.events.emit({ type: "pod.deleted", tick, pod });
      }
      ctx.store.delete("ReplicaSet", replicaSet.metadata.name, replicaSet.metadata.namespace);
    }
    ctx.store.delete("Deployment", deployment.metadata.name, deployment.metadata.namespace);

    return { ok: true, output: `deployment.apps "${command.name}" deleted` };
  }

  if (command.resource === "services") {
    const service = ctx.store.get<KubeService>("Service", command.name, command.namespace);
    if (service === undefined) {
      return notFound("services", command.name);
    }

    ctx.store.delete("Service", service.metadata.name, service.metadata.namespace);
    return { ok: true, output: `service "${command.name}" deleted` };
  }

  if (command.resource === "ingresses") {
    const ingress = ctx.store.get<KubeIngress>("Ingress", command.name, command.namespace);
    if (ingress === undefined) {
      return notFound("ingresses.networking.k8s.io", command.name);
    }

    ctx.store.delete("Ingress", ingress.metadata.name, ingress.metadata.namespace);
    return { ok: true, output: `ingress.networking.k8s.io "${command.name}" deleted` };
  }

  if (command.resource === "configmaps") {
    const configMap = ctx.store.get<KubeConfigMap>("ConfigMap", command.name, command.namespace);
    if (configMap === undefined) {
      return notFound("configmaps", command.name);
    }
    ctx.store.delete("ConfigMap", configMap.metadata.name, configMap.metadata.namespace);
    return { ok: true, output: `configmap "${command.name}" deleted` };
  }

  if (command.resource === "secrets") {
    const secret = ctx.store.get<KubeSecret>("Secret", command.name, command.namespace);
    if (secret === undefined) {
      return notFound("secrets", command.name);
    }
    ctx.store.delete("Secret", secret.metadata.name, secret.metadata.namespace);
    return { ok: true, output: `secret "${command.name}" deleted` };
  }

  if (command.resource === "persistentvolumeclaims") {
    const claim = ctx.store.get<KubePersistentVolumeClaim>(
      "PersistentVolumeClaim",
      command.name,
      command.namespace,
    );
    if (claim === undefined) {
      return notFound("persistentvolumeclaims", command.name);
    }
    const volume =
      claim.spec.volumeName === undefined
        ? ctx.store
            .list<KubePersistentVolume>("PersistentVolume")
            .find(
              (candidate) =>
                candidate.spec.claimRef?.namespace === claim.metadata.namespace &&
                candidate.spec.claimRef.name === claim.metadata.name,
            )
        : ctx.store.get<KubePersistentVolume>("PersistentVolume", claim.spec.volumeName, "");
    ctx.store.delete("PersistentVolumeClaim", claim.metadata.name, claim.metadata.namespace);
    if (volume !== undefined) {
      const storageClass =
        volume.spec.storageClassName === undefined
          ? undefined
          : ctx.store.get<KubeStorageClass>("StorageClass", volume.spec.storageClassName, "");
      const reclaimPolicy = volume.spec.reclaimPolicy ?? storageClass?.reclaimPolicy ?? "Retain";
      if (reclaimPolicy === "Delete") {
        ctx.store.delete("PersistentVolume", volume.metadata.name, "");
      } else {
        ctx.store.upsert({ ...volume, status: { phase: "Released" } });
      }
    }
    return { ok: true, output: `persistentvolumeclaim "${command.name}" deleted` };
  }

  if (command.resource === "persistentvolumes") {
    const volume = ctx.store.get<KubePersistentVolume>("PersistentVolume", command.name, "");
    if (volume === undefined) {
      return notFound("persistentvolumes", command.name);
    }
    ctx.store.delete("PersistentVolume", volume.metadata.name, "");
    return { ok: true, output: `persistentvolume "${command.name}" deleted` };
  }

  const workloadKinds: Record<string, { kind: string; label: string; suffix: string }> = {
    daemonsets: { kind: "DaemonSet", label: "daemonset", suffix: "apps" },
    statefulsets: { kind: "StatefulSet", label: "statefulset", suffix: "apps" },
    jobs: { kind: "Job", label: "job-name", suffix: "batch" },
  };
  const workload = workloadKinds[command.resource];
  if (workload !== undefined) {
    const object = ctx.store.get<KubeObject>(workload.kind, command.name, command.namespace);
    if (object === undefined) {
      return notFound(`${command.resource}.${workload.suffix}`, command.name);
    }
    for (const pod of ctx.store
      .list<Pod>("Pod", command.namespace)
      .filter((candidate) => candidate.metadata.labels[workload.label] === command.name)) {
      ctx.store.delete("Pod", pod.metadata.name, pod.metadata.namespace);
    }
    ctx.store.delete(workload.kind, command.name, command.namespace);
    return {
      ok: true,
      output: `${command.resource}.${workload.suffix} "${command.name}" deleted`,
    };
  }

  if (command.resource === "cronjobs") {
    const cronJob = ctx.store.get<KubeCronJob>("CronJob", command.name, command.namespace);
    if (cronJob === undefined) {
      return notFound("cronjobs.batch", command.name);
    }
    for (const job of ctx.store
      .list<KubeJob>("Job", command.namespace)
      .filter((candidate) => candidate.metadata.labels.cronjob === command.name)) {
      for (const pod of ctx.store
        .list<Pod>("Pod", command.namespace)
        .filter((candidate) => candidate.metadata.labels["job-name"] === job.metadata.name)) {
        ctx.store.delete("Pod", pod.metadata.name, pod.metadata.namespace);
      }
      ctx.store.delete("Job", job.metadata.name, job.metadata.namespace);
    }
    ctx.store.delete("CronJob", command.name, command.namespace);
    return { ok: true, output: `cronjobs.batch "${command.name}" deleted` };
  }

  if (command.resource !== "pods") {
    return notSimulated("deleting", command.resource);
  }

  const pod = ctx.store.get<Pod>("Pod", command.name, command.namespace);
  if (pod === undefined) {
    return notFound("pods", command.name);
  }

  ctx.store.delete("Pod", command.name, command.namespace);
  ctx.events.emit({ type: "pod.deleted", tick, pod });

  return { ok: true, output: `pod "${command.name}" deleted` };
}
