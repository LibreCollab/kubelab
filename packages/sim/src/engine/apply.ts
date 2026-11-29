import { parseAllDocuments, stringify as stringifyYaml } from "yaml";
import type { ParsedCommand } from "../kubectl";
import type {
  CommandResult,
  KubeApplication,
  KubeHelmRelease,
  KubeNode,
  KubeService,
} from "../types";
import type { EngineContext } from "./context";
import { encodeBase64, formatTable, hashString, mergeManifest, normalizeManifest } from "./helpers";

export function executeApply(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "apply" }>,
): CommandResult {
  const source = command.path ?? command.file;
  if (source === undefined) {
    return { ok: false, output: "error: apply requires a file or directory" };
  }

  const sources = source
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  const created: string[] = [];

  for (const current of sources) {
    const content = readManifestSource(ctx, current);
    if (content === undefined) {
      return { ok: false, output: `error: unable to read ${current}` };
    }

    let parsed: unknown;
    try {
      const parsedDocs = parseAllDocuments(content);
      const firstError = parsedDocs.find((document) => document.errors.length > 0)?.errors[0];
      if (firstError !== undefined) {
        return { ok: false, output: `error: failed to parse ${current}: ${firstError.message}` };
      }
      const documents = parsedDocs.map((document) => document.toJS());
      parsed = documents.length === 1 ? documents[0] : documents;
    } catch (error) {
      return {
        ok: false,
        output: `error: failed to parse ${current}: ${error instanceof Error ? error.message : "invalid YAML"}`,
      };
    }

    const manifests = Array.isArray(parsed)
      ? parsed
      : typeof parsed === "object" &&
          parsed !== null &&
          "items" in parsed &&
          Array.isArray((parsed as { items?: unknown }).items)
        ? (parsed as { items: unknown[] }).items
        : [parsed];

    for (const manifest of manifests) {
      if (typeof manifest !== "object" || manifest === null) {
        continue;
      }
      const raw = manifest as Record<string, unknown>;
      const kind = raw.kind;
      const metadata = raw.metadata;
      if (typeof kind !== "string" || typeof metadata !== "object" || metadata === null) {
        continue;
      }
      const name = (metadata as Record<string, unknown>).name;
      if (typeof name !== "string" || name.length === 0) {
        continue;
      }

      normalizeManifest(raw);

      if (kind === "Deployment") {
        const spec = raw.spec as Record<string, unknown> | undefined;
        if (spec !== undefined) {
          spec.replicas ??= 1;
        }
        raw.status ??= {
          replicas: 0,
          readyReplicas: 0,
          updatedReplicas: 0,
          availableReplicas: 0,
        };
      } else if (kind === "Pod") {
        raw.status ??= { phase: "Pending" };
      } else if (kind === "PersistentVolumeClaim") {
        raw.status ??= { phase: "Pending" };
      } else if (kind === "PersistentVolume") {
        raw.status ??= { phase: "Available" };
      } else if (kind === "Namespace") {
        raw.status ??= { phase: "Active" };
      } else if (kind === "Node") {
        const existingNode = ctx.store.get<KubeNode>("Node", name, "");
        raw.status ??= existingNode?.status ?? {
          ready: true,
          allocatable: { cpu: "4", memory: "8Gi" },
        };
      } else if (kind === "Service") {
        const spec = raw.spec as Record<string, unknown> | undefined;
        if (spec !== undefined) {
          const serviceNamespace =
            typeof (raw.metadata as Record<string, unknown>).namespace === "string"
              ? ((raw.metadata as Record<string, unknown>).namespace as string)
              : command.namespace;
          const existingService = ctx.store.get<KubeService>("Service", name, serviceNamespace);
          spec.type ??= existingService?.spec.type ?? "ClusterIP";
          if (spec.clusterIP === undefined) {
            spec.clusterIP = existingService?.spec.clusterIP ?? ctx.nextServiceIp();
          }
          if (spec.type === "NodePort" && Array.isArray(spec.ports)) {
            for (const port of spec.ports) {
              if (typeof port === "object" && port !== null) {
                const servicePort = port as Record<string, unknown>;
                const existingPort = existingService?.spec.ports.find(
                  (entry) => entry.port === servicePort.port,
                );
                servicePort.nodePort ??= existingPort?.nodePort ?? ctx.nextNodePort();
              }
            }
          }
        }
      } else if (kind === "Ingress") {
        const spec = raw.spec as Record<string, unknown> | undefined;
        if (spec !== undefined && Array.isArray(spec.rules)) {
          spec.rules = spec.rules.flatMap((rule) => {
            if (typeof rule !== "object" || rule === null) {
              return [];
            }
            const value = rule as Record<string, unknown>;
            const http = value.http as { paths?: Array<Record<string, unknown>> } | undefined;
            if (!Array.isArray(http?.paths)) {
              return [value];
            }
            return http.paths.flatMap((path) => {
              const backend = path.backend as
                | { service?: { name?: string; port?: { number?: number } } }
                | undefined;
              const service = backend?.service;
              if (
                typeof path.path !== "string" ||
                service?.name === undefined ||
                service.port?.number === undefined
              ) {
                return [];
              }
              return [
                {
                  host: typeof value.host === "string" ? value.host : "",
                  path: path.path,
                  serviceName: service.name,
                  servicePort: service.port.number,
                },
              ];
            });
          });
        }
      } else if (kind === "Secret") {
        const stringData = raw.stringData as Record<string, string> | undefined;
        if (stringData !== undefined) {
          const existingData =
            typeof raw.data === "object" && raw.data !== null
              ? (raw.data as Record<string, string>)
              : {};
          raw.data = {
            ...existingData,
            ...Object.fromEntries(
              Object.entries(stringData).map(([key, value]) => [key, encodeBase64(value)]),
            ),
          };
          delete raw.stringData;
        }
      }

      const clusterScoped =
        kind === "Namespace" ||
        kind === "Node" ||
        kind === "PersistentVolume" ||
        kind === "StorageClass" ||
        kind === "ClusterRole" ||
        kind === "ClusterRoleBinding" ||
        kind === "GatewayClass";
      const metadataObj = raw.metadata as Record<string, unknown>;
      if (!clusterScoped && typeof metadataObj.namespace !== "string") {
        metadataObj.namespace = command.namespace;
      }

      ctx.seedObject(raw);
      created.push(`${kind.toLowerCase()}/${name} configured`);
    }
  }

  return {
    ok: created.length > 0,
    output:
      created.length > 0 ? created.join("\n") : `error: no supported resources found in ${source}`,
  };
}

export function readManifestSource(ctx: EngineContext, source: string): string | undefined {
  if (ctx.files[source] !== undefined) {
    return ctx.files[source];
  }
  const rendered = renderKustomize(ctx, source);
  if (rendered !== undefined) {
    return rendered;
  }
  const prefix = `${source.replace(/\/$/, "")}/`;
  const nested = Object.entries(ctx.files)
    .filter(([name]) => name.startsWith(prefix))
    .sort(([left], [right]) => left.localeCompare(right));
  if (nested.length === 0) {
    return undefined;
  }
  return nested.map(([, content]) => content).join("\n---\n");
}

export function executeHelm(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "helm" }>,
): CommandResult {
  if (command.action === "install" || command.action === "upgrade") {
    const existing = ctx.store.get<KubeHelmRelease>(
      "HelmRelease",
      command.name ?? "",
      command.namespace,
    );
    if (command.action === "install" && existing !== undefined) {
      return { ok: false, output: "Error: release already exists" };
    }
    const revision = (existing?.history.at(-1)?.revision ?? 0) + 1;
    const chartName = (command.chart ?? "chart").split("/").pop() ?? "chart";
    const release: KubeHelmRelease = {
      apiVersion: "helm.sh/v3",
      kind: "HelmRelease",
      metadata: {
        name: command.name ?? chartName,
        namespace: command.namespace,
        labels: {},
        uid: ctx.nextUid("release"),
        resourceVersion: 0,
        creationTick: ctx.clock.tick,
      },
      chartName,
      chartVersion: "0.1.0",
      status: "deployed",
      history: [
        ...(existing?.history ?? []).map((entry) => ({ ...entry, status: "superseded" })),
        {
          revision,
          status: "deployed",
          chart: `${chartName}-0.1.0`,
          description: `${command.action} complete`,
        },
      ],
    };
    if (command.chart !== undefined && readManifestSource(ctx, command.chart) !== undefined) {
      const applied = executeApply(ctx, {
        verb: "apply",
        file: command.chart,
        namespace: command.namespace,
      });
      if (!applied.ok) {
        return applied;
      }
    }
    ctx.store.upsert(release);
    return { ok: true, output: `release "${release.metadata.name}" deployed` };
  }

  const releases = ctx.store
    .list<KubeHelmRelease>("HelmRelease", command.namespace)
    .filter((release) => command.name === undefined || release.metadata.name === command.name);

  if (command.action === "list") {
    const rows = releases
      .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
      .map((release) => [
        release.metadata.name,
        String(release.history.at(-1)?.revision ?? 1),
        release.status,
        `${release.chartName}-${release.chartVersion}`,
        release.appVersion ?? "",
      ]);
    return {
      ok: true,
      output:
        rows.length === 0
          ? "NAME	REVISION	STATUS	CHART	APP VERSION"
          : formatTable(["NAME", "REVISION", "STATUS", "CHART", "APP VERSION"], rows),
    };
  }

  const release = releases[0];
  if (release === undefined) {
    return {
      ok: false,
      output: `Error: release: not found`,
    };
  }

  if (command.action === "history") {
    return {
      ok: true,
      output: formatTable(
        ["REVISION", "STATUS", "CHART", "DESCRIPTION"],
        release.history.map((entry) => [
          String(entry.revision),
          entry.status,
          entry.chart,
          entry.description,
        ]),
      ),
    };
  }

  if (command.action === "rollback") {
    const target = release.history.find((entry) => entry.revision === command.revision);
    if (target === undefined) {
      return { ok: false, output: `Error: revision ${command.revision ?? 0} not found` };
    }
    const revision = Math.max(...release.history.map((entry) => entry.revision)) + 1;
    ctx.store.upsert({
      ...release,
      status: "deployed",
      history: [
        ...release.history.map((entry) => ({ ...entry, status: "superseded" })),
        {
          revision,
          status: "deployed",
          chart: target.chart,
          description: `rollback to ${target.revision}`,
        },
      ],
    });
    return { ok: true, output: `rollback to revision ${target.revision}` };
  }

  return {
    ok: true,
    output: [
      `NAME: ${release.metadata.name}`,
      `NAMESPACE: ${release.metadata.namespace}`,
      `STATUS: ${release.status}`,
      `CHART: ${release.chartName}-${release.chartVersion}`,
      `APP VERSION: ${release.appVersion ?? ""}`,
      `REVISION: ${release.history.at(-1)?.revision ?? 1}`,
    ].join("\n"),
  };
}

export function executeArgocd(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "argocd" }>,
): CommandResult {
  const applications = ctx.store
    .list<KubeApplication>("Application")
    .filter(
      (application) => command.name === undefined || application.metadata.name === command.name,
    );

  if (command.action === "list") {
    const rows = applications
      .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name))
      .map((application) => [
        application.metadata.name,
        application.syncStatus,
        application.healthStatus,
        `${application.source.repoURL}/${application.source.path}`,
      ]);
    return {
      ok: true,
      output: formatTable(["NAME", "SYNC STATUS", "HEALTH", "SOURCE"], rows),
    };
  }

  if (command.action === "sync") {
    const application = applications[0];
    if (application === undefined) {
      return { ok: false, output: "Application not found" };
    }
    const source = readManifestSource(ctx, application.source.path);
    if (source !== undefined) {
      const applied = executeApply(ctx, {
        verb: "apply",
        file: application.source.path,
        namespace: application.destination.namespace,
      });
      if (!applied.ok) {
        return applied;
      }
    }
    ctx.store.upsert({
      ...application,
      syncStatus: "Synced",
      healthStatus: "Healthy",
      ...(source === undefined ? {} : { lastAppliedHash: hashString(source).toString(36) }),
    });
    return { ok: true, output: `Sync successful for ${application.metadata.name}` };
  }

  const application = applications[0];
  if (application === undefined) {
    return { ok: false, output: "Application not found" };
  }

  return {
    ok: true,
    output: [
      `Name: ${application.metadata.name}`,
      `Sync Status: ${application.syncStatus}`,
      `Health: ${application.healthStatus}`,
      `Repo: ${application.source.repoURL}`,
      `Path: ${application.source.path}`,
      `Revision: ${application.source.revision ?? "HEAD"}`,
      `Destination: ${application.destination.namespace}`,
    ].join("\n"),
  };
}

export function executeKustomize(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "kustomize" }>,
): CommandResult {
  const output = renderKustomize(ctx, command.path);
  if (output === undefined) {
    return { ok: false, output: `error: unable to read kustomization directory ${command.path}` };
  }
  return { ok: true, output };
}

function renderKustomize(ctx: EngineContext, source: string): string | undefined {
  const dir = source.replace(/\/+$/, "");
  const kustomizationPath = [`${dir}/kustomization.yaml`, `${dir}/kustomization.yml`].find(
    (path) => ctx.files[path] !== undefined,
  );
  if (kustomizationPath === undefined) {
    return ctx.files[source] ?? ctx.files[dir];
  }
  let parsed: Record<string, unknown> | undefined;
  try {
    const kustomizationDoc = parseAllDocuments(ctx.files[kustomizationPath] ?? "")[0];
    if (kustomizationDoc !== undefined && kustomizationDoc.errors.length > 0) {
      return undefined;
    }
    parsed = kustomizationDoc?.toJS() as Record<string, unknown> | undefined;
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null || !Array.isArray(parsed.resources)) {
    return ctx.files[kustomizationPath];
  }
  const documents: Array<Record<string, unknown>> = [];
  for (const resource of parsed.resources) {
    if (typeof resource !== "string") {
      continue;
    }
    const content = ctx.files[`${dir}/${resource}`] ?? ctx.files[resource];
    if (content === undefined) {
      continue;
    }
    let parsedDocuments: ReturnType<typeof parseAllDocuments>;
    try {
      parsedDocuments = parseAllDocuments(content);
    } catch {
      return undefined;
    }
    for (const document of parsedDocuments) {
      if (document.errors.length > 0) {
        return undefined;
      }
      let value: unknown;
      try {
        value = document.toJS();
      } catch {
        return undefined;
      }
      if (typeof value === "object" && value !== null) {
        documents.push(value as Record<string, unknown>);
      }
    }
  }
  const patchPaths = [
    ...(Array.isArray(parsed.patchesStrategicMerge) ? parsed.patchesStrategicMerge : []),
    ...(Array.isArray(parsed.patches)
      ? parsed.patches.flatMap((patch) =>
          typeof patch === "object" && patch !== null && "path" in patch
            ? [(patch as { path: unknown }).path]
            : [],
        )
      : []),
  ];
  for (const patchPath of patchPaths) {
    if (typeof patchPath !== "string") {
      continue;
    }
    const content = ctx.files[`${dir}/${patchPath}`] ?? ctx.files[patchPath];
    if (content === undefined) {
      continue;
    }
    let parsedPatches: ReturnType<typeof parseAllDocuments>;
    try {
      parsedPatches = parseAllDocuments(content);
    } catch {
      return undefined;
    }
    for (const document of parsedPatches) {
      if (document.errors.length > 0) {
        return undefined;
      }
      let patchValue: unknown;
      try {
        patchValue = document.toJS();
      } catch {
        return undefined;
      }
      if (typeof patchValue !== "object" || patchValue === null) {
        continue;
      }
      const patch = patchValue as Record<string, unknown>;
      const metadata = patch.metadata as Record<string, unknown> | undefined;
      const index = documents.findIndex((candidate) => {
        const candidateMetadata = candidate.metadata as Record<string, unknown> | undefined;
        return candidate.kind === patch.kind && candidateMetadata?.name === metadata?.name;
      });
      if (index !== -1) {
        documents[index] = mergeManifest(documents[index] ?? {}, patch);
      }
    }
  }
  return documents.map((document) => stringifyYaml(document).trimEnd()).join("\n---\n");
}
