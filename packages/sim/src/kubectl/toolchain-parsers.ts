import { flagArgument, parseLiteral, parsePositiveInteger, unknownFlag } from "./lexer";
import type { ParsedCommand, ParseError } from "./types";

export function parseHelm(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  const values: Record<string, string> = {};
  const positional: string[] = [];

  for (let index = 1; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === undefined) {
      continue;
    }
    if (token === "-n" || token === "--namespace") {
      const value = flagArgument(tokens, index);
      if (value === undefined) {
        return { error: `flag needs an argument: ${token}` };
      }
      namespace = value;
      index += 1;
      continue;
    }
    if (token.startsWith("-n=") || token.startsWith("--namespace=")) {
      const value = token.slice(token.indexOf("=") + 1);
      if (value.length === 0) {
        return { error: `flag needs an argument: ${token.slice(0, token.indexOf("="))}` };
      }
      namespace = value;
      continue;
    }
    if (token === "--set" || token.startsWith("--set=")) {
      const value = token === "--set" ? flagArgument(tokens, index) : token.slice("--set=".length);
      if (value === undefined) {
        return { error: "flag needs an argument: --set" };
      }
      const literal = parseLiteral(value);
      if ("error" in literal) {
        return literal;
      }
      values[literal.name] = literal.value;
      if (token === "--set") {
        index += 1;
      }
      continue;
    }
    if (token.startsWith("-")) {
      return unknownFlag(token);
    }
    positional.push(token);
  }

  const action = positional[0];
  if (
    action !== "list" &&
    action !== "status" &&
    action !== "history" &&
    action !== "install" &&
    action !== "upgrade" &&
    action !== "rollback"
  ) {
    return { error: "helm supports: list, status, history, install, upgrade, rollback" };
  }
  if (action === "list") {
    if (positional.length > 1) {
      return { error: "helm list accepts no name" };
    }
    return { verb: "helm", action, namespace };
  }
  if (action === "status" || action === "history") {
    if (positional[1] === undefined) {
      return { error: `helm ${action} requires a release name` };
    }
    if (positional.length > 2) {
      return { error: `helm ${action} accepts one release name` };
    }
    return { verb: "helm", action, name: positional[1], namespace };
  }
  if (action === "rollback") {
    const name = positional[1];
    const revision = parsePositiveInteger(positional[2]);
    if (name === undefined || revision === undefined || positional.length > 3) {
      return { error: "helm rollback requires <name> <revision>" };
    }
    return { verb: "helm", action, name, revision, namespace };
  }
  const name = positional[1];
  const chart = positional[2];
  if (name === undefined || chart === undefined) {
    return { error: `helm ${action} requires <name> <chart>` };
  }
  if (positional.length > 3) {
    return { error: `helm ${action} accepts one chart` };
  }
  return {
    verb: "helm",
    action,
    name,
    chart,
    ...(Object.keys(values).length === 0 ? {} : { values }),
    namespace,
  };
}

export function parseArgocd(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  const positional: string[] = [];

  for (let index = 1; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === undefined) {
      continue;
    }
    if (token === "-n" || token === "--namespace") {
      const value = flagArgument(tokens, index);
      if (value === undefined) {
        return { error: `flag needs an argument: ${token}` };
      }
      namespace = value;
      index += 1;
      continue;
    }
    if (token.startsWith("-n=") || token.startsWith("--namespace=")) {
      const value = token.slice(token.indexOf("=") + 1);
      if (value.length === 0) {
        return { error: `flag needs an argument: ${token.slice(0, token.indexOf("="))}` };
      }
      namespace = value;
      continue;
    }
    if (token.startsWith("-")) {
      return unknownFlag(token);
    }
    positional.push(token);
  }

  if (positional[0] !== "app") {
    return { error: "argocd supports: app list, app get <name>" };
  }
  const action = positional[1];
  if (action !== "list" && action !== "get" && action !== "sync") {
    return { error: "argocd app supports: list, get, sync" };
  }
  if (action === "list" && positional.length !== 2) {
    return { error: "argocd app list accepts no name" };
  }
  if (action === "get" || action === "sync") {
    if (positional[2] === undefined) {
      return { error: `argocd app ${action} requires a name` };
    }
    if (positional.length > 3) {
      return { error: `argocd app ${action} accepts one name` };
    }
  }

  return {
    verb: "argocd",
    action,
    ...(action === "list" ? {} : { name: positional[2] }),
    namespace,
  };
}

export function parseKustomize(tokens: string[]): ParsedCommand | ParseError {
  const path = tokens[2];
  if (path === undefined || tokens.length > 3 || path.startsWith("-")) {
    return { error: "kustomize requires exactly one directory" };
  }
  return { verb: "kustomize", path };
}

const ETCD_VALUE_FLAGS = new Set([
  "--endpoints",
  "--cacert",
  "--cert",
  "--key",
  "--write-out",
  "-w",
]);

export function parseEtcdctl(tokens: string[]): ParsedCommand | ParseError {
  const startIndex = tokens[0] === "ETCDCTL_API=3" ? 2 : 1;
  let dataDir: string | undefined;
  const positional: string[] = [];

  for (let index = startIndex; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === undefined) {
      continue;
    }
    if (token === "--data-dir") {
      const value = flagArgument(tokens, index);
      if (value === undefined) {
        return { error: "flag needs an argument: --data-dir" };
      }
      dataDir = value;
      index += 1;
      continue;
    }
    if (token.startsWith("--data-dir=")) {
      const value = token.slice("--data-dir=".length);
      if (value.length === 0) {
        return { error: "flag needs an argument: --data-dir" };
      }
      dataDir = value;
      continue;
    }
    if (ETCD_VALUE_FLAGS.has(token)) {
      const value = flagArgument(tokens, index);
      if (value === undefined) {
        return { error: `flag needs an argument: ${token}` };
      }
      index += 1;
      continue;
    }
    const eqIndex = token.indexOf("=");
    if (eqIndex !== -1 && ETCD_VALUE_FLAGS.has(token.slice(0, eqIndex))) {
      if (token.slice(eqIndex + 1).length === 0) {
        return { error: `flag needs an argument: ${token.slice(0, eqIndex)}` };
      }
      continue;
    }
    if (token.startsWith("-")) {
      return unknownFlag(token);
    }
    positional.push(token);
  }

  if (positional[0] !== "snapshot") {
    return {
      error:
        "etcdctl supports: snapshot save <file>, snapshot status <file>, snapshot restore <file> --data-dir=<dir>",
    };
  }
  const sub = positional[1];
  const file = positional[2];
  if ((sub !== "save" && sub !== "status" && sub !== "restore") || file === undefined) {
    return {
      error: "etcdctl snapshot requires: save|status|restore <file>",
    };
  }
  if (positional.length > 3) {
    return { error: `etcdctl snapshot ${sub} accepts one snapshot path` };
  }
  if (sub === "restore" && dataDir === undefined) {
    return { error: "etcdctl snapshot restore requires --data-dir=<dir>" };
  }

  return {
    verb: "etcdctl",
    action:
      sub === "save" ? "snapshot-save" : sub === "status" ? "snapshot-status" : "snapshot-restore",
    file,
    ...(dataDir === undefined ? {} : { dataDir }),
  };
}

export function parseKubeadm(tokens: string[]): ParsedCommand | ParseError {
  const positional: string[] = [];
  for (let index = 1; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === undefined) {
      continue;
    }
    if (token === "-y" || token === "--yes" || token === "--short") {
      continue;
    }
    if (token === "-o" || token === "--output") {
      const value = flagArgument(tokens, index);
      if (value === undefined) {
        return { error: `flag needs an argument: ${token}` };
      }
      index += 1;
      continue;
    }
    if (token.startsWith("-o=") || token.startsWith("--output=")) {
      const value = token.slice(token.indexOf("=") + 1);
      if (value.length === 0) {
        return { error: `flag needs an argument: ${token.slice(0, token.indexOf("="))}` };
      }
      continue;
    }
    if (token.startsWith("-")) {
      return unknownFlag(token);
    }
    positional.push(token);
  }

  if (positional[0] === "version" && positional.length === 1) {
    return { verb: "kubeadm", action: "version" };
  }
  if (positional[0] === "upgrade") {
    if (positional[1] === "plan" && positional.length === 2) {
      return { verb: "kubeadm", action: "upgrade-plan" };
    }
    if (positional[1] === "node" && positional.length === 2) {
      return { verb: "kubeadm", action: "upgrade-node" };
    }
    if (positional[1] === "apply" && positional.length === 3 && positional[2] !== undefined) {
      return { verb: "kubeadm", action: "upgrade-apply", version: positional[2] };
    }
    return {
      error: "kubeadm upgrade supports: plan, apply <version>, node",
    };
  }

  return {
    error: "kubeadm supports: version, upgrade plan, upgrade apply <version>, upgrade node",
  };
}

export function parseCrictl(tokens: string[]): ParsedCommand | ParseError {
  let all = false;
  const positional: string[] = [];

  for (let index = 1; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === undefined) {
      continue;
    }
    if (token === "-a" || token === "--all") {
      all = true;
      continue;
    }
    if (token.startsWith("-")) {
      return unknownFlag(token);
    }
    positional.push(token);
  }

  const action = positional[0];
  if (action === "ps" && positional.length === 1) {
    return { verb: "crictl", action: "ps", ...(all ? { all: true } : {}) };
  }
  if (
    (action === "logs" || action === "inspect") &&
    positional.length === 2 &&
    positional[1] !== undefined &&
    positional[1].length > 0
  ) {
    return { verb: "crictl", action, target: positional[1] };
  }

  return { error: "crictl supports: ps [-a], logs <container-id>, inspect <container-id>" };
}
