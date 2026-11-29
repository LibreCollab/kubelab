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

export function parseRun(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  let name: string | undefined;
  let image: string | undefined;
  const labels: Record<string, string> = {};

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

  return { verb: "run", name, image, labels, namespace };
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
      file = token.slice(token.indexOf("=") + 1);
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
      path = token.slice(token.indexOf("=") + 1);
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
  const positional: string[] = [];

  for (let index = 2; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === undefined) {
      continue;
    }

    if (token === "-n" || token === "--namespace") {
      const value = tokens[index + 1];
      if (value === undefined) {
        return { error: `flag needs an argument: ${token}` };
      }
      namespace = value;
      index += 1;
      continue;
    }

    if (token.startsWith("-n=") || token.startsWith("--namespace=")) {
      namespace = token.slice(token.indexOf("=") + 1);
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

  return { verb: "create", resource: "deployments", name, image, replicas, namespace };
}

export function parseCreateConfigMap(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  const data: Record<string, string> = {};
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
      namespace = token.slice(token.indexOf("=") + 1);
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

  return { verb: "create", resource: "configmaps", name, data, namespace };
}

export function parseCreateSecret(tokens: string[]): ParsedCommand | ParseError {
  let namespace = "default";
  const data: Record<string, string> = {};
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
      namespace = token.slice(token.indexOf("=") + 1);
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

  return { verb: "create", resource: "secrets", name, data, namespace };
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
      namespace = token.slice(token.indexOf("=") + 1);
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
      const value = tokens[index + 1];
      if (value === undefined) {
        return { error: `flag needs an argument: ${token}` };
      }
      namespace = value;
      index += 1;
      continue;
    }

    if (token.startsWith("-n=") || token.startsWith("--namespace=")) {
      namespace = token.slice(token.indexOf("=") + 1);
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
      const value = tokens[index + 1];
      if (value === undefined) {
        return { error: `flag needs an argument: ${token}` };
      }
      namespace = value;
      index += 1;
      continue;
    }

    if (token.startsWith("-n=") || token.startsWith("--namespace=")) {
      namespace = token.slice(token.indexOf("=") + 1);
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
      namespace = token.slice(token.indexOf("=") + 1);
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
      const value = tokens[index + 1];
      if (value === undefined) {
        return { error: `flag needs an argument: ${token}` };
      }
      namespace = value;
      index += 1;
      continue;
    }

    if (token.startsWith("-n=") || token.startsWith("--namespace=")) {
      namespace = token.slice(token.indexOf("=") + 1);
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
