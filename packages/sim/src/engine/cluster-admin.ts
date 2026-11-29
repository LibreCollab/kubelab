import type { ParsedCommand } from "../kubectl";
import type { CommandResult, KubeNode, Pod } from "../types";
import type { EngineContext } from "./context";
import { formatTable, hashString } from "./helpers";

interface SnapshotRecord {
  version: "etcd-snapshot-v1";
  tick: number;
  revision: number;
  totalKeys: number;
  hash: string;
}

export function executeEtcdctl(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "etcdctl" }>,
): CommandResult {
  if (command.action === "snapshot-save") {
    const objectCount = ctx.store.size();
    const revision = Math.max(1, ctx.clock.tick + objectCount * 10);
    const totalKeys = 128 + objectCount * 4;
    const hash = hashString(`${command.file}:${revision}:${totalKeys}`)
      .toString(16)
      .padStart(8, "0");
    const record: SnapshotRecord = {
      version: "etcd-snapshot-v1",
      tick: ctx.clock.tick,
      revision,
      totalKeys,
      hash,
    };
    ctx.files[command.file] = JSON.stringify(record, null, 2);
    return {
      ok: true,
      output: `Snapshot saved at ${command.file} (simulated etcdctl snapshot)`,
    };
  }

  const raw = ctx.files[command.file];
  if (raw === undefined) {
    return {
      ok: false,
      output: `Error: snapshot file "${command.file}" not found`,
    };
  }

  let snapshot: SnapshotRecord;
  try {
    const parsed = JSON.parse(raw) as Partial<SnapshotRecord>;
    if (
      parsed.version !== "etcd-snapshot-v1" ||
      typeof parsed.revision !== "number" ||
      typeof parsed.totalKeys !== "number" ||
      typeof parsed.hash !== "string"
    ) {
      throw new Error("invalid");
    }
    snapshot = parsed as SnapshotRecord;
  } catch {
    return {
      ok: false,
      output: `Error: "${command.file}" is not a valid etcd snapshot`,
    };
  }

  if (command.action === "snapshot-status") {
    return {
      ok: true,
      output: formatTable(
        ["HASH", "REVISION", "TOTAL KEYS", "TOTAL SIZE"],
        [[snapshot.hash, String(snapshot.revision), String(snapshot.totalKeys), "2.4 MB"]],
      ),
    };
  }

  const dataDir = command.dataDir ?? "/var/lib/etcd-restored";
  ctx.files[`${dataDir.replace(/\/+$/, "")}/member/snap/db`] = raw;
  return {
    ok: true,
    output: [
      `Restoring snapshot ${command.file} (revision ${snapshot.revision}, hash ${snapshot.hash})`,
      `Created simulated etcd data directory at ${dataDir}`,
    ].join("\n"),
  };
}

function controlPlaneNode(ctx: EngineContext): KubeNode | undefined {
  const nodes = ctx.store.list<KubeNode>("Node");
  return (
    nodes.find(
      (node) => node.metadata.labels["node-role.kubernetes.io/control-plane"] !== undefined,
    ) ?? nodes[0]
  );
}

export function executeKubeadm(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "kubeadm" }>,
): CommandResult {
  const cp = controlPlaneNode(ctx);
  const currentVersion = cp?.spec?.version ?? "v1.30.4";

  if (command.action === "version") {
    return {
      ok: true,
      output: `kubeadm version: &version.Info{GitVersion:"${currentVersion}", Platform:"browser/sim"}`,
    };
  }

  if (command.action === "upgrade-plan") {
    const nextVersion = currentVersion === "v1.30.4" ? "v1.31.2" : "v1.32.0";
    return {
      ok: true,
      output: [
        `[upgrade/config] Checking cluster configuration (simulated kubeadm)...`,
        `COMPONENT                 CURRENT   TARGET`,
        `kube-apiserver            ${currentVersion}   ${nextVersion}`,
        `kube-controller-manager   ${currentVersion}   ${nextVersion}`,
        `kube-scheduler            ${currentVersion}   ${nextVersion}`,
        `kube-proxy                ${currentVersion}   ${nextVersion}`,
        ``,
        `You can now apply the upgrade by executing the following command:`,
        `  kubeadm upgrade apply ${nextVersion}`,
      ].join("\n"),
    };
  }

  if (command.action === "upgrade-apply") {
    const target = command.version ?? "v1.31.2";
    if (!/^v\d+\.\d+\.\d+$/.test(target)) {
      return {
        ok: false,
        output: `error: invalid Kubernetes version "${target}" (expected vX.Y.Z, e.g. v1.31.2)`,
      };
    }
    if (cp !== undefined) {
      ctx.store.upsert({
        ...cp,
        spec: { ...cp.spec, version: target },
      });
    }
    return {
      ok: true,
      output: `[upgrade/successful] SUCCESS! Your control plane was upgraded to "${target}" (simulated kubeadm).`,
    };
  }

  // upgrade-node upgrades worker nodes to match control-plane version.
  const targetVersion = cp?.spec?.version ?? "v1.31.2";
  const nodes = ctx.store.list<KubeNode>("Node");
  for (const node of nodes) {
    if (node.metadata.name !== cp?.metadata.name) {
      ctx.store.upsert({
        ...node,
        spec: { ...node.spec, version: targetVersion },
      });
    }
  }
  return {
    ok: true,
    output: `[upgrade] The configuration for this node was successfully updated to ${targetVersion} (simulated kubeadm).`,
  };
}

interface SimulatedContainer {
  id: string;
  image: string;
  name: string;
  state: string;
  pod: Pod;
}

function listSimulatedContainers(ctx: EngineContext): SimulatedContainer[] {
  const pods = ctx.store
    .list<Pod>("Pod")
    .filter((pod) => pod.spec.nodeName !== undefined)
    .sort((left, right) => left.metadata.name.localeCompare(right.metadata.name));

  const containers: SimulatedContainer[] = [];
  for (const pod of pods) {
    for (const container of pod.spec.containers) {
      const id = hashString(`${pod.metadata.namespace}/${pod.metadata.name}:${container.name}`)
        .toString(16)
        .padStart(8, "0")
        .slice(0, 12);
      const state =
        pod.status.phase === "Running"
          ? "Running"
          : pod.status.phase === "Succeeded" || pod.status.phase === "Failed"
            ? "Exited"
            : "Created";
      containers.push({
        id,
        image: container.image,
        name: container.name,
        state,
        pod,
      });
    }
  }
  return containers;
}

export function executeCrictl(
  ctx: EngineContext,
  command: Extract<ParsedCommand, { verb: "crictl" }>,
): CommandResult {
  const containers = listSimulatedContainers(ctx);

  if (command.action === "ps") {
    const visible = command.all
      ? containers
      : containers.filter((container) => container.state === "Running");
    if (visible.length === 0) {
      return { ok: true, output: "CONTAINER   IMAGE   CREATED   STATE   NAME   POD" };
    }
    return {
      ok: true,
      output: formatTable(
        ["CONTAINER", "IMAGE", "CREATED", "STATE", "NAME", "POD"],
        visible.map((container) => [
          container.id,
          container.image,
          `${Math.max(0, ctx.clock.tick - container.pod.metadata.creationTick)}s ago`,
          container.state,
          container.name,
          container.pod.metadata.name,
        ]),
      ),
    };
  }

  const target = command.target ?? "";
  if (target.length === 0) {
    return {
      ok: false,
      output: 'FATA[0000] container "" not found',
    };
  }
  const match =
    containers.find((container) => container.id === target) ??
    containers.find(
      (container) => container.name === target || container.pod.metadata.name === target,
    ) ??
    containers.find((container) => container.id.startsWith(target));
  if (match === undefined) {
    return {
      ok: false,
      output: `FATA[0000] container "${target}" not found`,
    };
  }
  command.resolvedTarget = match.pod.metadata.name;

  if (command.action === "logs") {
    return {
      ok: true,
      output: (match.pod.logs ?? ["(no logs)"]).join("\n"),
    };
  }

  return {
    ok: true,
    output: JSON.stringify(
      {
        status: {
          id: match.id,
          metadata: { name: match.name },
          state: `CONTAINER_${match.state.toUpperCase()}`,
          image: { image: match.image },
          labels: {
            "io.kubernetes.pod.name": match.pod.metadata.name,
            "io.kubernetes.pod.namespace": match.pod.metadata.namespace,
            "io.kubernetes.container.name": match.name,
          },
        },
        info: {
          sandboxID: match.pod.metadata.uid,
          nodeName: match.pod.spec.nodeName,
        },
      },
      null,
      2,
    ),
  };
}
