import type { IngressRule } from "../types";
import {
  flagArgument,
  normalizeResource,
  parseLabels,
  parseLiteral,
  parsePositiveInteger,
  parseReplicaCount,
  splitTarget,
  unknownFlag,
} from "./lexer";
import { MAX_REPLICAS, type ParsedCommand, type ParseError } from "./types";

interface DryRunOutputFlags {
  dryRun?: "client";
  output?: "yaml";
}

function consumeDryRunOrOutput(
  tokens: string[],
  index: number,
  state: DryRunOutputFlags,
): { matched: true; advance: number } | { matched: false } | ParseError {
  const token = tokens[index];
  if (token === undefined) {
    return { matched: false };
  }
  if (token === "--dry-run" || token.startsWith("--dry-run=")) {
    const value =
      token === "--dry-run" ? flagArgument(tokens, index) : token.slice("--dry-run=".length);
    if (value === undefined || value.length === 0) {
      return { error: "flag needs an argument: --dry-run" };
    }
    if (value !== "client") {
      return {
        error: `unsupported --dry-run value "${value}" (only --dry-run=client is simulated)`,
      };
    }
    state.dryRun = "client";
    return { matched: true, advance: token === "--dry-run" ? 1 : 0 };
  }
  if (
    token === "-o" ||
    token === "--output" ||
    token.startsWith("-o=") ||
    token.startsWith("--output=")
  ) {
    const value =
      token === "-o" || token === "--output"
        ? flagArgument(tokens, index)
        : token.slice(token.indexOf("=") + 1);
    if (value === undefined || value.length === 0) {
      return { error: `flag needs an argument: ${token.split("=")[0] ?? "-o"}` };
    }
    if (value !== "yaml") {
      return { error: `unsupported output format "${value}" (use yaml)` };
    }
    state.output = "yaml";
    return { matched: true, advance: token === "-o" || token === "--output" ? 1 : 0 };
  }
  return { matched: false };
}

export function parseRun(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  let name: string | undefined;
  let image: string | undefined;
  const labels: Record<string, string> = {};
  const flags: DryRunOutputFlags = {};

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

    if (token === "--image") {
      const value = flagArgument(tokens, index);
      if (value === undefined) {
        return { error: `flag needs an argument: ${token}` };
      }
      image = value;
      index += 1;
      continue;
    }

    if (token.startsWith("--image=")) {
      image = token.slice("--image=".length);
      continue;
    }

    if (token === "--labels" || token === "-l") {
      const value = flagArgument(tokens, index);
      if (value === undefined) {
        return { error: `flag needs an argument: ${token}` };
      }
      const parsed = parseLabels(value);
      if (parsed === undefined) {
        return { error: `invalid labels: "${value}"` };
      }
      Object.assign(labels, parsed);
      index += 1;
      continue;
    }

    if (token.startsWith("--labels=") || token.startsWith("-l=")) {
      const value = token.slice(token.indexOf("=") + 1);
      const parsed = parseLabels(value);
      if (parsed === undefined) {
        return { error: `invalid labels: "${value}"` };
      }
      Object.assign(labels, parsed);
      continue;
    }

    const extra = consumeDryRunOrOutput(tokens, index, flags);
    if ("error" in extra) {
      return extra;
    }
    if (extra.matched) {
      index += extra.advance;
      continue;
    }

    if (token.startsWith("-")) {
      return unknownFlag(token);
    }

    if (name !== undefined) {
      return { error: `unexpected argument: ${token}` };
    }
    name = token;
  }

  if (name === undefined) {
    return { error: "run requires a name: kubectl run <name> --image=<image>" };
  }

  if (image === undefined || image.length === 0) {
    return { error: "run requires --image=<image>" };
  }

  return {
    verb: "run",
    name,
    image,
    labels,
    ...(flags.dryRun === undefined ? {} : { dryRun: flags.dryRun }),
    ...(flags.output === undefined ? {} : { output: flags.output }),
    namespace,
  };
}

export function parseApply(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  let file: string | undefined;
  let path: string | undefined;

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
    if (token === "-f" || token === "--filename") {
      const value = flagArgument(tokens, index);
      if (value === undefined) {
        return { error: `flag needs an argument: ${token}` };
      }
      file = value;
      index += 1;
      continue;
    }
    if (token.startsWith("--filename=") || token.startsWith("-f=")) {
      const value = token.slice(token.indexOf("=") + 1);
      if (value.length === 0) {
        return { error: `flag needs an argument: ${token.slice(0, token.indexOf("="))}` };
      }
      file = value;
      continue;
    }
    if (token === "-k" || token === "--kustomize") {
      const value = flagArgument(tokens, index);
      if (value === undefined) {
        return { error: `flag needs an argument: ${token}` };
      }
      path = value;
      index += 1;
      continue;
    }
    if (token.startsWith("--kustomize=") || token.startsWith("-k=")) {
      const value = token.slice(token.indexOf("=") + 1);
      if (value.length === 0) {
        return { error: `flag needs an argument: ${token.slice(0, token.indexOf("="))}` };
      }
      path = value;
      continue;
    }
    return unknownFlag(token);
  }

  if ((file === undefined) === (path === undefined)) {
    return { error: "apply requires exactly one of -f <file> or -k <dir>" };
  }

  return {
    verb: "apply",
    ...(file === undefined ? {} : { file }),
    ...(path === undefined ? {} : { path }),
    namespace,
  };
}

export function parseCreate(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  let image: string | undefined;
  let replicas = 1;
  const flags: DryRunOutputFlags = {};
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

    if (token === "--image" || token.startsWith("--image=")) {
      const value =
        token === "--image" ? flagArgument(tokens, index) : token.slice("--image=".length);
      if (value === undefined) {
        return { error: "flag needs an argument: --image" };
      }
      image = value;
      if (token === "--image") {
        index += 1;
      }
      continue;
    }

    if (token === "--replicas" || token.startsWith("--replicas=")) {
      const value =
        token === "--replicas" ? flagArgument(tokens, index) : token.slice("--replicas=".length);
      const parsed = parseReplicaCount(value);
      if (parsed === undefined) {
        return { error: `invalid --replicas value (max ${MAX_REPLICAS})` };
      }
      replicas = parsed;
      if (token === "--replicas") {
        index += 1;
      }
      continue;
    }

    const extra = consumeDryRunOrOutput(tokens, index, flags);
    if ("error" in extra) {
      return extra;
    }
    if (extra.matched) {
      index += extra.advance;
      continue;
    }

    if (token.startsWith("-")) {
      return unknownFlag(token);
    }

    positional.push(token);
  }

  const resource = positional[0];
  const name = positional[1];
  if (resource === undefined || name === undefined) {
    return {
      error: "create deployment requires <name>: kubectl create deployment <name> --image=<image>",
    };
  }
  if (positional.length > 2) {
    return { error: "create deployment accepts exactly a Deployment name" };
  }
  if (normalizeResource(resource) !== "deployments") {
    return { error: `creating ${resource} is not simulated yet` };
  }
  if (image === undefined || image.length === 0) {
    return { error: "create deployment requires --image=<image>" };
  }

  return {
    verb: "create",
    resource: "deployments",
    name,
    image,
    replicas,
    ...(flags.dryRun === undefined ? {} : { dryRun: flags.dryRun }),
    ...(flags.output === undefined ? {} : { output: flags.output }),
    namespace,
  };
}

export function parseCreateConfigMap(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  const data: Record<string, string> = {};
  const flags: DryRunOutputFlags = {};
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

    if (token === "--from-literal" || token.startsWith("--from-literal=")) {
      const value =
        token === "--from-literal"
          ? flagArgument(tokens, index)
          : token.slice("--from-literal=".length);
      if (value === undefined) {
        return { error: "flag needs an argument: --from-literal" };
      }
      const literal = parseLiteral(value);
      if ("error" in literal) {
        return literal;
      }
      data[literal.name] = literal.value;
      if (token === "--from-literal") {
        index += 1;
      }
      continue;
    }

    const extra = consumeDryRunOrOutput(tokens, index, flags);
    if ("error" in extra) {
      return extra;
    }
    if (extra.matched) {
      index += extra.advance;
      continue;
    }

    if (token.startsWith("-")) {
      return unknownFlag(token);
    }

    positional.push(token);
  }

  const resource = positional[0];
  const name = positional[1];
  if (resource === undefined || name === undefined) {
    return { error: "create configmap requires <name> --from-literal=KEY=VALUE" };
  }
  if (positional.length > 2) {
    return { error: "create configmap accepts exactly a ConfigMap name" };
  }
  if (Object.keys(data).length === 0) {
    return { error: "create configmap requires at least one --from-literal" };
  }

  return {
    verb: "create",
    resource: "configmaps",
    name,
    data,
    ...(flags.dryRun === undefined ? {} : { dryRun: flags.dryRun }),
    ...(flags.output === undefined ? {} : { output: flags.output }),
    namespace,
  };
}

export function parseCreateSecret(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  const data: Record<string, string> = {};
  const flags: DryRunOutputFlags = {};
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

    if (token === "--from-literal" || token.startsWith("--from-literal=")) {
      const value =
        token === "--from-literal"
          ? flagArgument(tokens, index)
          : token.slice("--from-literal=".length);
      if (value === undefined) {
        return { error: "flag needs an argument: --from-literal" };
      }
      const literal = parseLiteral(value);
      if ("error" in literal) {
        return literal;
      }
      data[literal.name] = literal.value;
      if (token === "--from-literal") {
        index += 1;
      }
      continue;
    }

    const extra = consumeDryRunOrOutput(tokens, index, flags);
    if ("error" in extra) {
      return extra;
    }
    if (extra.matched) {
      index += extra.advance;
      continue;
    }

    if (token.startsWith("-")) {
      return unknownFlag(token);
    }

    positional.push(token);
  }

  const resource = positional[0];
  if (resource === undefined) {
    return { error: "create secret requires generic <name> --from-literal=KEY=VALUE" };
  }
  const generic = positional[1] === "generic";
  const name = generic ? positional[2] : undefined;
  if (!generic || name === undefined) {
    return { error: "create secret requires generic <name> --from-literal=KEY=VALUE" };
  }
  if (positional.length > 3) {
    return { error: "create secret accepts exactly a Secret name" };
  }
  if (Object.keys(data).length === 0) {
    return { error: "create secret requires at least one --from-literal" };
  }

  return {
    verb: "create",
    resource: "secrets",
    name,
    data,
    ...(flags.dryRun === undefined ? {} : { dryRun: flags.dryRun }),
    ...(flags.output === undefined ? {} : { output: flags.output }),
    namespace,
  };
}

function parseIngressRule(raw: string): IngressRule | ParseError {
  const equals = raw.lastIndexOf("=");
  if (equals <= 0 || equals === raw.length - 1) {
    return { error: "invalid --rule value: use host/path=service:port" };
  }

  const hostPath = raw.slice(0, equals);
  const backend = raw.slice(equals + 1);
  const slash = hostPath.indexOf("/");
  if (slash <= 0) {
    return { error: "invalid --rule value: use host/path=service:port" };
  }

  const host = hostPath.slice(0, slash);
  const path = hostPath.slice(slash) || "/";
  const colon = backend.lastIndexOf(":");
  if (colon <= 0 || colon === backend.length - 1) {
    return { error: "invalid --rule backend: use service:port" };
  }

  const serviceName = backend.slice(0, colon);
  const servicePort = parsePositiveInteger(backend.slice(colon + 1));
  if (
    host.length === 0 ||
    path.length === 0 ||
    serviceName.length === 0 ||
    servicePort === undefined
  ) {
    return { error: "invalid --rule value: use host/path=service:port" };
  }

  return { host, path, serviceName, servicePort };
}

export function parseCreateIngress(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  let ingressClassName: string | undefined;
  let rule: IngressRule | undefined;
  const flags: DryRunOutputFlags = {};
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

    const flagValue = (flag: string): string | undefined => {
      if (token === flag) {
        return flagArgument(tokens, index);
      }
      if (token.startsWith(`${flag}=`)) {
        return token.slice(flag.length + 1);
      }
      return undefined;
    };

    if (token === "--rule" || token.startsWith("--rule=")) {
      const value = flagValue("--rule");
      if (value === undefined) {
        return { error: "flag needs an argument: --rule" };
      }
      if (rule !== undefined) {
        return { error: "only one --rule is simulated" };
      }
      const parsed = parseIngressRule(value);
      if ("error" in parsed) {
        return parsed;
      }
      rule = parsed;
      if (token === "--rule") {
        index += 1;
      }
      continue;
    }

    if (token === "--class" || token.startsWith("--class=")) {
      const value = flagValue("--class");
      if (value === undefined || value.length === 0) {
        return { error: "flag needs an argument: --class" };
      }
      ingressClassName = value;
      if (token === "--class") {
        index += 1;
      }
      continue;
    }

    const extra = consumeDryRunOrOutput(tokens, index, flags);
    if ("error" in extra) {
      return extra;
    }
    if (extra.matched) {
      index += extra.advance;
      continue;
    }

    if (token.startsWith("-")) {
      return unknownFlag(token);
    }

    positional.push(token);
  }

  const resource = positional[0];
  const name = positional[1];
  if (resource === undefined || name === undefined) {
    return { error: "create ingress requires <name> --rule=host/path=service:port" };
  }
  if (positional.length > 2) {
    return { error: "create ingress accepts exactly an Ingress name" };
  }
  if (rule === undefined) {
    return { error: "create ingress requires --rule=host/path=service:port" };
  }

  return {
    verb: "create",
    resource: "ingresses",
    name,
    rule,
    ...(ingressClassName === undefined ? {} : { ingressClassName }),
    ...(flags.dryRun === undefined ? {} : { dryRun: flags.dryRun }),
    ...(flags.output === undefined ? {} : { output: flags.output }),
    namespace,
  };
}

export function parseCreateJob(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  let fromCronJob: string | undefined;
  const flags: DryRunOutputFlags = {};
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
    if (token === "--from" || token.startsWith("--from=")) {
      const value =
        token === "--from" ? flagArgument(tokens, index) : token.slice("--from=".length);
      if (
        value === undefined ||
        !value.startsWith("cronjob/") ||
        value.length <= "cronjob/".length
      ) {
        return { error: "create job requires --from=cronjob/<name>" };
      }
      fromCronJob = value.slice("cronjob/".length);
      if (token === "--from") {
        index += 1;
      }
      continue;
    }
    const extra = consumeDryRunOrOutput(tokens, index, flags);
    if ("error" in extra) {
      return extra;
    }
    if (extra.matched) {
      index += extra.advance;
      continue;
    }
    if (token.startsWith("-")) {
      return unknownFlag(token);
    }
    positional.push(token);
  }

  const name = positional[1];
  if (name === undefined || positional.length > 2) {
    return { error: "create job requires <name> --from=cronjob/<cronjob>" };
  }
  if (fromCronJob === undefined) {
    return { error: "create job requires --from=cronjob/<cronjob>" };
  }

  return {
    verb: "create",
    resource: "jobs",
    name,
    fromCronJob,
    ...(flags.dryRun === undefined ? {} : { dryRun: flags.dryRun }),
    ...(flags.output === undefined ? {} : { output: flags.output }),
    namespace,
  };
}

export function parseExpose(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  let port = 80;
  let targetPort: number | undefined;
  let serviceType: "ClusterIP" | "NodePort" | "LoadBalancer" = "ClusterIP";
  let serviceName: string | undefined;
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

    const flagValue = (name: string): string | undefined => {
      if (token === name) {
        return flagArgument(tokens, index);
      }
      if (token.startsWith(`${name}=`)) {
        return token.slice(name.length + 1);
      }
      return undefined;
    };

    if (token === "--port" || token.startsWith("--port=")) {
      const parsed = parsePositiveInteger(flagValue("--port"));
      if (parsed === undefined) {
        return { error: "invalid --port value" };
      }
      port = parsed;
      if (token === "--port") {
        index += 1;
      }
      continue;
    }

    if (token === "--target-port" || token.startsWith("--target-port=")) {
      const parsed = parsePositiveInteger(flagValue("--target-port"));
      if (parsed === undefined) {
        return { error: "invalid --target-port value" };
      }
      targetPort = parsed;
      if (token === "--target-port") {
        index += 1;
      }
      continue;
    }

    if (token === "--type" || token.startsWith("--type=")) {
      const value = flagValue("--type");
      if (value !== "ClusterIP" && value !== "NodePort" && value !== "LoadBalancer") {
        return { error: "invalid --type value" };
      }
      serviceType = value;
      if (token === "--type") {
        index += 1;
      }
      continue;
    }

    if (token === "--name" || token.startsWith("--name=")) {
      const value = flagValue("--name");
      if (value === undefined || value.length === 0) {
        return { error: "flag needs an argument: --name" };
      }
      serviceName = value;
      if (token === "--name") {
        index += 1;
      }
      continue;
    }

    if (token.startsWith("-")) {
      return unknownFlag(token);
    }

    positional.push(token);
  }

  const targetArguments = positional[0]?.includes("/") ? 1 : 2;
  if (positional.length > targetArguments) {
    return { error: "expose accepts a resource and name" };
  }
  const target = splitTarget(positional);
  if ("error" in target) {
    return target;
  }
  const normalized = normalizeResource(target.resource);
  if (normalized !== "deployments" && normalized !== "pods") {
    return { error: `exposing ${target.resource} is not simulated yet` };
  }

  return {
    verb: "expose",
    resource: normalized as "deployments" | "pods",
    name: target.name,
    serviceName: serviceName ?? target.name,
    port,
    targetPort: targetPort ?? port,
    serviceType,
    namespace,
  };
}

export function parseScale(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  let replicas: number | undefined;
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

    if (token === "--replicas" || token.startsWith("--replicas=")) {
      const value =
        token === "--replicas" ? flagArgument(tokens, index) : token.slice("--replicas=".length);
      const parsed = parseReplicaCount(value);
      if (parsed === undefined) {
        return { error: `invalid --replicas value (max ${MAX_REPLICAS})` };
      }
      replicas = parsed;
      if (token === "--replicas") {
        index += 1;
      }
      continue;
    }

    if (token.startsWith("-")) {
      return unknownFlag(token);
    }

    positional.push(token);
  }

  const targetArguments = positional[0]?.includes("/") ? 1 : 2;
  if (positional.length > targetArguments) {
    return { error: "scale accepts a Deployment and optional name" };
  }
  const target = splitTarget(positional);
  if ("error" in target) {
    return target;
  }
  if (normalizeResource(target.resource) !== "deployments") {
    return { error: `scaling ${target.resource} is not simulated yet` };
  }
  if (replicas === undefined) {
    return { error: "scale requires --replicas=<n>" };
  }

  return { verb: "scale", resource: "deployments", name: target.name, replicas, namespace };
}

export function parseSet(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  let from: string | undefined;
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

    if (token === "--from" || token.startsWith("--from=")) {
      const value =
        token === "--from" ? flagArgument(tokens, index) : token.slice("--from=".length);
      if (value === undefined) {
        return { error: "flag needs an argument: --from" };
      }
      from = value;
      if (token === "--from") {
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
  if (action !== "image" && action !== "env") {
    return { error: "only `kubectl set image` and `kubectl set env` are simulated" };
  }

  const rest = positional.slice(1);
  const slashTarget = rest[0]?.includes("/") ?? false;
  const target = splitTarget(rest);
  if ("error" in target) {
    return target;
  }
  if (normalizeResource(target.resource) !== "deployments") {
    return { error: `only Deployment ${action} updates are simulated` };
  }

  if (action === "env") {
    if (rest.length > (slashTarget ? 1 : 2)) {
      return { error: "set env accepts a Deployment and no assignment" };
    }
    if (from === undefined) {
      return { error: "set env requires --from=configmap/<name> or --from=secret/<name>" };
    }
    const slash = from.indexOf("/");
    if (slash <= 0 || slash === from.length - 1) {
      return { error: "invalid --from value: use configmap/<name> or secret/<name>" };
    }
    const kind = from.slice(0, slash);
    const fromName = from.slice(slash + 1);
    if (kind !== "configmap" && kind !== "secret") {
      return { error: "invalid --from kind: use configmap or secret" };
    }
    if (rest.length !== (slashTarget ? 1 : 2)) {
      return { error: "set env accepts a Deployment and no assignment" };
    }
    return {
      verb: "set",
      action: "env",
      resource: "deployments",
      name: target.name,
      fromKind: kind === "configmap" ? "ConfigMap" : "Secret",
      fromName,
      namespace,
    };
  }

  if (from !== undefined) {
    return { error: "--from is only supported with kubectl set env" };
  }

  if (rest.length > (slashTarget ? 2 : 3)) {
    return { error: "set image accepts one <container>=<image> assignment" };
  }
  const assignment = slashTarget ? rest[1] : rest[2];
  if (assignment === undefined) {
    return { error: "set image requires <container>=<image>" };
  }
  const equals = assignment.indexOf("=");
  if (equals <= 0 || equals === assignment.length - 1) {
    return { error: "set image requires <container>=<image>" };
  }
  const container = assignment.slice(0, equals);
  const image = assignment.slice(equals + 1);

  return {
    verb: "set",
    action: "image",
    resource: "deployments",
    name: target.name,
    container,
    image,
    namespace,
  };
}

export function parseRollout(tokens: string[]): ParsedCommand | ParseError {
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

  const action = positional[0];
  if (action !== "status" && action !== "undo") {
    return { error: "rollout supports: status, undo" };
  }
  const targetPositional = positional.slice(1);
  const targetArguments = targetPositional[0]?.includes("/") ? 1 : 2;
  if (targetPositional.length > targetArguments) {
    return { error: "rollout accepts a Deployment and optional name" };
  }
  const target = splitTarget(targetPositional);
  if ("error" in target) {
    return target;
  }
  if (normalizeResource(target.resource) !== "deployments") {
    return { error: "only Deployment rollouts are simulated" };
  }

  return {
    verb: "rollout",
    action,
    resource: "deployments",
    name: target.name,
    namespace,
  };
}

export function parsePatch(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  let patch: string | undefined;
  let patchType: "strategic" | "merge" | "json" = "strategic";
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
    if (
      token === "-p" ||
      token === "--patch" ||
      token.startsWith("-p=") ||
      token.startsWith("--patch=")
    ) {
      const value =
        token === "-p" || token === "--patch"
          ? tokens[index + 1]
          : token.slice(token.indexOf("=") + 1);
      if (value === undefined || value.length === 0) {
        return { error: "flag needs an argument: --patch" };
      }
      patch = value;
      if (token === "-p" || token === "--patch") {
        index += 1;
      }
      continue;
    }
    if (token === "--type" || token.startsWith("--type=")) {
      const value =
        token === "--type" ? flagArgument(tokens, index) : token.slice("--type=".length);
      if (value !== "strategic" && value !== "merge" && value !== "json") {
        return { error: `unsupported --type "${value ?? ""}" (use strategic, merge, or json)` };
      }
      patchType = value;
      if (token === "--type") {
        index += 1;
      }
      continue;
    }
    if (token.startsWith("-")) {
      return unknownFlag(token);
    }
    positional.push(token);
  }

  const targetArguments = positional[0]?.includes("/") ? 1 : 2;
  if (positional.length > targetArguments) {
    return { error: "patch accepts a resource and name" };
  }
  const target = splitTarget(positional);
  if ("error" in target) {
    return target;
  }
  if (patch === undefined) {
    return { error: "patch requires -p/--patch <payload>" };
  }

  return {
    verb: "patch",
    resource: normalizeResource(target.resource),
    name: target.name,
    patch,
    patchType,
    namespace,
  };
}

export function parseCordon(
  tokens: string[],
  verb: "cordon" | "uncordon",
): ParsedCommand | ParseError {
  const positional: string[] = [];
  for (let index = 2; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === undefined) {
      continue;
    }
    if (token.startsWith("-")) {
      return unknownFlag(token);
    }
    positional.push(token);
  }
  if (positional.length !== 1 || positional[0] === undefined) {
    return { error: `${verb} requires a Node name: kubectl ${verb} <node>` };
  }
  return { verb, node: positional[0] };
}

export function parseDrain(tokens: string[]): ParsedCommand | ParseError {
  let ignoreDaemonSets = false;
  let deleteEmptyDirData = false;
  let force = false;
  const positional: string[] = [];

  for (let index = 2; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === undefined) {
      continue;
    }
    if (token === "--ignore-daemonsets") {
      ignoreDaemonSets = true;
      continue;
    }
    if (token === "--delete-emptydir-data" || token === "--delete-local-data") {
      deleteEmptyDirData = true;
      continue;
    }
    if (token === "--force") {
      force = true;
      continue;
    }
    if (token === "--grace-period" || token === "--timeout") {
      const value = flagArgument(tokens, index);
      if (value === undefined) {
        return { error: `flag needs an argument: ${token}` };
      }
      index += 1;
      continue;
    }
    if (token.startsWith("--grace-period=") || token.startsWith("--timeout=")) {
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

  if (positional.length !== 1 || positional[0] === undefined) {
    return { error: "drain requires a Node name: kubectl drain <node> --ignore-daemonsets" };
  }

  return {
    verb: "drain",
    node: positional[0],
    ignoreDaemonSets,
    deleteEmptyDirData,
    force,
  };
}

export function parseTaint(tokens: string[]): ParsedCommand | ParseError {
  const positional: string[] = [];
  for (let index = 2; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === undefined) {
      continue;
    }
    if (token.startsWith("-")) {
      return unknownFlag(token);
    }
    positional.push(token);
  }

  if (positional.length !== 3) {
    return { error: "taint requires: kubectl taint nodes <node> <key>[=<value>]:<effect>[-]" };
  }
  const [resourceToken, node, spec] = positional;
  if (resourceToken === undefined || normalizeResource(resourceToken) !== "nodes") {
    return { error: "taint only supports nodes: kubectl taint nodes <node> <taint>" };
  }
  if (node === undefined || spec === undefined) {
    return { error: "taint requires a Node name and taint specification" };
  }

  const remove = spec.endsWith("-");
  const body = remove ? spec.slice(0, -1) : spec;
  const colon = body.lastIndexOf(":");
  if (colon <= 0) {
    return { error: `invalid taint specification "${spec}" (expected key=value:Effect)` };
  }
  const keyVal = body.slice(0, colon);
  const effect = body.slice(colon + 1);
  if (effect !== "NoSchedule" && effect !== "PreferNoSchedule" && effect !== "NoExecute") {
    return {
      error: `invalid taint effect "${effect}" (use NoSchedule, PreferNoSchedule, or NoExecute)`,
    };
  }
  const eq = keyVal.indexOf("=");
  const key = eq === -1 ? keyVal : keyVal.slice(0, eq);
  const value = eq === -1 ? undefined : keyVal.slice(eq + 1);
  if (key.length === 0) {
    return { error: `invalid taint key in "${spec}"` };
  }

  return {
    verb: "taint",
    node,
    key,
    ...(value === undefined ? {} : { value }),
    effect,
    remove,
  };
}
