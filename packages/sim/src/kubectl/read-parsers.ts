import {
  flagArgument,
  normalizeResource,
  parseLabels,
  parseOutput,
  splitTarget,
  unknownFlag,
} from "./lexer";
import type { OutputFormat, ParsedCommand, ParseError } from "./types";

export function parseGet(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  let allNamespaces = false;
  let output: OutputFormat = "table";
  let selector: Record<string, string> = {};
  let showLabels = false;
  const positional: string[] = [];

  for (let index = 2; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === undefined) {
      continue;
    }

    if (token === "-A" || token === "--all-namespaces") {
      allNamespaces = true;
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

    if (token === "-l" || token === "--selector") {
      const value = flagArgument(tokens, index);
      if (value === undefined) {
        return { error: `flag needs an argument: ${token}` };
      }
      const labels = parseLabels(value);
      if (labels === undefined) {
        return { error: `invalid label selector: "${value}"` };
      }
      selector = { ...selector, ...labels };
      index += 1;
      continue;
    }

    if (token.startsWith("--selector=") || token.startsWith("-l=")) {
      const value = token.slice(token.indexOf("=") + 1);
      const labels = parseLabels(value);
      if (labels === undefined) {
        return { error: `invalid label selector: "${value}"` };
      }
      selector = { ...selector, ...labels };
      continue;
    }

    if (token === "-o" || token === "--output") {
      const value = flagArgument(tokens, index);
      if (value === undefined) {
        return { error: `flag needs an argument: ${token}` };
      }
      const format = parseOutput(value);
      if (format === undefined) {
        return { error: `unsupported output format "${value}" (use table, wide, or yaml)` };
      }
      output = format;
      index += 1;
      continue;
    }

    if (token.startsWith("--output=") || token.startsWith("-o=")) {
      const value = token.slice(token.indexOf("=") + 1);
      const format = parseOutput(value);
      if (format === undefined) {
        return { error: `unsupported output format "${value}" (use table, wide, or yaml)` };
      }
      output = format;
      continue;
    }

    if (token === "--show-labels") {
      showLabels = true;
      continue;
    }

    if (token.startsWith("-")) {
      return unknownFlag(token);
    }

    positional.push(token);
  }

  const resourceToken = positional[0];
  if (resourceToken === undefined) {
    return { error: "you must specify the type of resource to get" };
  }

  let resource = resourceToken;
  let name = positional[1];

  if (resourceToken.includes("/")) {
    if (positional.length > 1) {
      return { error: "accepts at most a resource/name target" };
    }
    const parts = resourceToken.split("/");
    if (parts.length !== 2) {
      return { error: "invalid resource/name target" };
    }
    resource = parts[0] ?? "";
    name = parts[1] ?? "";
  } else if (positional.length > 2) {
    return { error: "accepts at most 2 arguments: resource and name" };
  }

  if (resource.length === 0 || name === "") {
    return { error: "invalid resource/name target" };
  }

  return {
    verb: "get",
    resource: normalizeResource(resource),
    ...(name === undefined ? {} : { name }),
    namespace,
    allNamespaces,
    selector,
    showLabels,
    output,
  };
}

export function parseTop(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  let allNamespaces = false;
  const positional: string[] = [];

  for (let index = 2; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === undefined) {
      continue;
    }
    if (token === "-A" || token === "--all-namespaces") {
      allNamespaces = true;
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

  const resource = normalizeResource(positional[0] ?? "");
  if (resource !== "pods" && resource !== "nodes") {
    return { error: "top supports pods and nodes" };
  }
  if (positional.length > 2) {
    return { error: "accepts at most a resource and optional name" };
  }

  return {
    verb: "top",
    resource,
    ...(positional[1] === undefined ? {} : { name: positional[1] }),
    namespace,
    allNamespaces,
  };
}

export function parseExec(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  let name: string | undefined;

  for (let index = 2; index < tokens.length; index += 1) {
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

    if (token === "--") {
      const executable = tokens[index + 1];
      if (name === undefined) {
        return { error: "exec requires a Pod name: kubectl exec <pod> -- <command>" };
      }
      if (executable === undefined) {
        return { error: "exec requires a command after --" };
      }
      return {
        verb: "exec",
        name,
        command: executable,
        args: tokens.slice(index + 2),
        namespace,
      };
    }

    if (token.startsWith("-")) {
      return unknownFlag(token);
    }

    if (name !== undefined) {
      return { error: "exec accepts one Pod name" };
    }
    name = token;
  }

  if (name === undefined) {
    return { error: "exec requires a Pod name: kubectl exec <pod> -- <command>" };
  }

  return { error: "exec requires a command after --" };
}

export function parseLogs(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  let container: string | undefined;
  let follow = false;
  const positional: string[] = [];

  for (let index = 2; index < tokens.length; index += 1) {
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

    if (token === "-c" || token === "--container") {
      const value = flagArgument(tokens, index);
      if (value === undefined) {
        return { error: `flag needs an argument: ${token}` };
      }
      container = value;
      index += 1;
      continue;
    }

    if (token.startsWith("--container=") || token.startsWith("-c=")) {
      const value = token.slice(token.indexOf("=") + 1);
      if (value.length === 0) {
        return { error: `flag needs an argument: ${token.slice(0, token.indexOf("="))}` };
      }
      container = value;
      continue;
    }

    if (token === "-f" || token === "--follow") {
      follow = true;
      continue;
    }

    if (token.startsWith("-")) {
      return unknownFlag(token);
    }

    positional.push(token);
  }

  const name = positional[0];
  if (name === undefined || positional.length > 1) {
    return { error: "logs requires exactly one Pod name" };
  }

  return {
    verb: "logs",
    name,
    ...(container === undefined ? {} : { container }),
    namespace,
    follow,
  };
}

export function parseAuth(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  let as: string | undefined;
  const asGroups: string[] = [];
  const positional: string[] = [];

  for (let index = 2; index < tokens.length; index += 1) {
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

    if (token === "--as" || token.startsWith("--as=")) {
      const value = token === "--as" ? flagArgument(tokens, index) : token.slice("--as=".length);
      if (value === undefined || value.length === 0) {
        return { error: "flag needs an argument: --as" };
      }
      as = value;
      if (token === "--as") {
        index += 1;
      }
      continue;
    }

    if (token === "--as-group" || token.startsWith("--as-group=")) {
      const value =
        token === "--as-group" ? flagArgument(tokens, index) : token.slice("--as-group=".length);
      if (value === undefined || value.length === 0) {
        return { error: "flag needs an argument: --as-group" };
      }
      asGroups.push(value);
      if (token === "--as-group") {
        index += 1;
      }
      continue;
    }

    if (token.startsWith("-")) {
      return unknownFlag(token);
    }

    positional.push(token);
  }

  if (positional[0] !== "can-i" || positional.length !== 3) {
    return { error: "only `kubectl auth can-i <verb> <resource>` is simulated" };
  }

  return {
    verb: "auth",
    action: "can-i",
    subjectVerb: positional[1] ?? "",
    subjectResource: normalizeResource(positional[2] ?? ""),
    ...(as === undefined ? {} : { as }),
    ...(asGroups.length === 0 ? {} : { asGroups }),
    namespace,
  };
}

export function parseTarget(
  tokens: string[],
  verb: "delete" | "describe" | "edit",
): ParsedCommand | ParseError {
  let namespace = "default";
  const positional: string[] = [];

  for (let index = 2; index < tokens.length; index += 1) {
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

  const targetArguments = positional[0]?.includes("/") ? 1 : 2;
  if (positional.length > targetArguments) {
    return { error: `${verb} accepts a resource and name` };
  }
  const target = splitTarget(positional);
  if ("error" in target) {
    return target;
  }

  if (verb === "delete") {
    return {
      verb: "delete",
      resource: normalizeResource(target.resource),
      name: target.name,
      namespace,
    };
  }
  if (verb === "edit") {
    return {
      verb: "edit",
      resource: normalizeResource(target.resource),
      name: target.name,
      namespace,
    };
  }
  return {
    verb: "describe",
    resource: normalizeResource(target.resource),
    name: target.name,
    namespace,
  };
}
