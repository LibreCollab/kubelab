import { MAX_REPLICAS, type OutputFormat, type ParseError } from "./types";

const OUTPUT_FORMATS = ["table", "wide", "yaml"] as const;

export function parseOutput(value: string): OutputFormat | undefined {
  return (OUTPUT_FORMATS as readonly string[]).includes(value)
    ? (value as OutputFormat)
    : undefined;
}

export function tokenize(input: string): string[] {
  const result = tokenizeStrict(input);
  return "error" in result ? [] : result;
}

export function tokenizeStrict(input: string): string[] | ParseError {
  const tokens: string[] = [];
  let current = "";
  let quote: string | null = null;
  let hasToken = false;
  const trimmed = input.trim();

  for (let index = 0; index < trimmed.length; index += 1) {
    const char = trimmed[index];
    if (char === undefined) {
      continue;
    }

    if (quote !== null) {
      if (quote === '"' && char === "\\" && index + 1 < trimmed.length) {
        const next = trimmed[index + 1];
        if (next === '"' || next === "\\") {
          current += next;
          index += 1;
          hasToken = true;
          continue;
        }
      }
      if (char === quote) {
        quote = null;
      } else {
        current += char;
      }
      hasToken = true;
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      hasToken = true;
      continue;
    }

    if (/\s/.test(char)) {
      if (hasToken) {
        tokens.push(current);
        current = "";
        hasToken = false;
      }
      continue;
    }

    current += char;
    hasToken = true;
  }

  if (quote !== null) {
    return { error: "unclosed quote in command" };
  }

  if (hasToken) {
    tokens.push(current);
  }

  return tokens;
}

export function parseLabels(raw: string): Record<string, string> | undefined {
  const labels: Record<string, string> = {};

  for (const pair of raw.split(",")) {
    const parts = pair.split("=");
    if (parts.length !== 2) {
      return undefined;
    }

    const [key, value] = parts;
    if (key === undefined || key.length === 0 || value === undefined) {
      return undefined;
    }

    labels[key] = value;
  }

  return labels;
}

export function normalizeResource(resource: string): string {
  const base = resource.split(".")[0] ?? resource;

  switch (base) {
    case "po":
    case "pod":
      return "pods";
    case "no":
    case "node":
      return "nodes";
    case "svc":
    case "service":
      return "services";
    case "deploy":
    case "deployment":
      return "deployments";
    case "rs":
    case "replicaset":
      return "replicasets";
    case "ds":
    case "daemonset":
      return "daemonsets";
    case "sts":
    case "statefulset":
      return "statefulsets";
    case "job":
      return "jobs";
    case "cronjob":
    case "cj":
      return "cronjobs";
    case "ep":
    case "endpoint":
      return "endpoints";
    case "ing":
    case "ingress":
      return "ingresses";
    case "gc":
    case "gatewayclass":
    case "gatewayclasses":
      return "gatewayclasses";
    case "gtw":
    case "gateway":
    case "gateways":
      return "gateways";
    case "httproute":
    case "httproutes":
      return "httproutes";
    case "cm":
    case "configmap":
      return "configmaps";
    case "secret":
      return "secrets";
    case "pv":
    case "persistentvolume":
      return "persistentvolumes";
    case "pvc":
    case "persistentvolumeclaim":
      return "persistentvolumeclaims";
    case "sc":
    case "storageclass":
      return "storageclasses";
    case "netpol":
    case "networkpolicy":
      return "networkpolicies";
    case "resourcequota":
    case "quota":
      return "resourcequotas";
    case "limitrange":
    case "limits":
      return "limitranges";
    case "poddisruptionbudget":
    case "pdb":
      return "poddisruptionbudgets";
    case "sa":
    case "serviceaccount":
      return "serviceaccounts";
    case "role":
      return "roles";
    case "rolebinding":
      return "rolebindings";
    case "clusterrole":
      return "clusterroles";
    case "clusterrolebinding":
      return "clusterrolebindings";
    case "ns":
    case "namespace":
      return "namespaces";
    case "hpa":
    case "horizontalpodautoscaler":
      return "horizontalpodautoscalers";
    case "ev":
    case "event":
      return "events";
    case "widget":
      return "widgets";
    default:
      return base;
  }
}

export function unknownFlag(token: string): ParseError {
  return { error: `unknown flag: ${token.split("=")[0]}` };
}

export function parseLiteral(raw: string): { name: string; value: string } | ParseError {
  const equals = raw.indexOf("=");
  if (equals <= 0) {
    return { error: `invalid literal "${raw}": use KEY=VALUE` };
  }
  return {
    name: raw.slice(0, equals),
    value: raw.slice(equals + 1),
  };
}

export function flagArgument(tokens: string[], index: number): string | undefined {
  const value = tokens[index + 1];
  return value === undefined || value.startsWith("-") ? undefined : value;
}

export function parseNonNegativeInteger(value: string | undefined): number | undefined {
  if (value === undefined || !/^\d+$/.test(value)) {
    return undefined;
  }

  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

export function parsePositiveInteger(value: string | undefined): number | undefined {
  const parsed = parseNonNegativeInteger(value);
  return parsed !== undefined && parsed > 0 ? parsed : undefined;
}

export function parseReplicaCount(value: string | undefined): number | undefined {
  const parsed = parseNonNegativeInteger(value);
  return parsed !== undefined && parsed <= MAX_REPLICAS ? parsed : undefined;
}

export function splitTarget(positional: string[]): { resource: string; name: string } | ParseError {
  const first = positional[0];
  if (first === undefined) {
    return { error: "requires a resource and name" };
  }

  if (first.includes("/")) {
    const parts = first.split("/");
    if (parts.length !== 2) {
      return { error: "invalid resource/name target" };
    }
    const [resource, name] = parts;
    if (
      resource === undefined ||
      resource.length === 0 ||
      name === undefined ||
      name.length === 0
    ) {
      return { error: "invalid resource/name target" };
    }
    return { resource, name };
  }

  const name = positional[1];
  if (name === undefined) {
    return { error: "requires a resource and name" };
  }
  return { resource: first, name };
}
