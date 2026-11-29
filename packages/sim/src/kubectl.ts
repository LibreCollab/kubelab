import { normalizeResource, tokenizeStrict } from "./kubectl/lexer";
import {
  parseAuth,
  parseExec,
  parseGet,
  parseLogs,
  parseTarget,
  parseTop,
} from "./kubectl/read-parsers";
import {
  parseArgocd,
  parseCrictl,
  parseEtcdctl,
  parseHelm,
  parseKubeadm,
  parseKustomize,
} from "./kubectl/toolchain-parsers";
import type { ParsedCommand, ParseError } from "./kubectl/types";
import {
  parseApply,
  parseCordon,
  parseCreate,
  parseCreateConfigMap,
  parseCreateIngress,
  parseCreateJob,
  parseCreateSecret,
  parseDrain,
  parseExpose,
  parsePatch,
  parseRollout,
  parseRun,
  parseScale,
  parseSet,
  parseTaint,
} from "./kubectl/write-parsers";

export {
  MAX_REPLICAS,
  type OutputFormat,
  type ParsedCommand,
  type ParseError,
} from "./kubectl/types";

export function parseCommand(input: string): ParsedCommand | ParseError {
  const tokens = tokenizeStrict(input);
  if ("error" in tokens) {
    return tokens;
  }
  if (tokens[0] === "helm") {
    return parseHelm(tokens);
  }
  if (tokens[0] === "argocd") {
    return parseArgocd(tokens);
  }
  if (tokens[0] === "etcdctl" || (tokens[0] === "ETCDCTL_API=3" && tokens[1] === "etcdctl")) {
    return parseEtcdctl(tokens);
  }
  if (tokens[0] === "kubeadm") {
    return parseKubeadm(tokens);
  }
  if (tokens[0] === "crictl") {
    return parseCrictl(tokens);
  }
  return parseKubectl(input);
}

export function parseKubectl(input: string): ParsedCommand | ParseError {
  const tokens = tokenizeStrict(input);
  if ("error" in tokens) {
    return tokens;
  }

  if (tokens.length === 0) {
    return { verb: "help" };
  }

  const binary = tokens[0];
  if (binary !== "kubectl" && binary !== "k") {
    return { error: `unknown command "${binary ?? ""}" - try "kubectl help"` };
  }

  const verb = tokens[1];
  if (verb === undefined || verb === "help" || verb === "--help" || verb === "-h") {
    return { verb: "help" };
  }

  switch (verb) {
    case "get":
      return parseGet(tokens);
    case "run":
      return parseRun(tokens);
    case "create": {
      let resource: string | undefined;
      for (let index = 2; index < tokens.length; index += 1) {
        const token = tokens[index];
        if (token === undefined) {
          continue;
        }
        if (
          token === "-n" ||
          token === "--namespace" ||
          token === "--from-literal" ||
          token === "--rule" ||
          token === "--class" ||
          token === "--image" ||
          token === "--replicas" ||
          token === "--from" ||
          token === "--dry-run" ||
          token === "-o" ||
          token === "--output"
        ) {
          index += 1;
          continue;
        }
        if (token.startsWith("-")) {
          continue;
        }
        resource = token;
        break;
      }
      if (resource !== undefined) {
        const normalized = normalizeResource(resource);
        if (normalized === "ingresses") {
          return parseCreateIngress(tokens);
        }
        if (normalized === "configmaps") {
          return parseCreateConfigMap(tokens);
        }
        if (normalized === "secrets") {
          return parseCreateSecret(tokens);
        }
        if (normalized === "jobs") {
          return parseCreateJob(tokens);
        }
      }
      return parseCreate(tokens);
    }
    case "top":
      return parseTop(tokens);
    case "exec":
      return parseExec(tokens);
    case "logs":
      return parseLogs(tokens);
    case "auth":
      return parseAuth(tokens);
    case "kustomize":
      return parseKustomize(tokens);
    case "apply":
      return parseApply(tokens);
    case "expose":
      return parseExpose(tokens);
    case "scale":
      return parseScale(tokens);
    case "set":
      return parseSet(tokens);
    case "rollout":
      return parseRollout(tokens);
    case "patch":
      return parsePatch(tokens);
    case "cordon":
    case "uncordon":
      return parseCordon(tokens, verb);
    case "drain":
      return parseDrain(tokens);
    case "taint":
      return parseTaint(tokens);
    case "delete":
    case "describe":
    case "edit":
      return parseTarget(tokens, verb);
    default:
      return { error: `unknown command "${verb}" for "kubectl" - try "kubectl help"` };
  }
}
