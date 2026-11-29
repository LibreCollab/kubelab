import type { IngressRule } from "../types";

export type OutputFormat = "table" | "wide" | "yaml" | "jsonpath" | "custom-columns";

export type ParsedCommand =
  | {
      verb: "get";
      resource: string;
      resources?: string[];
      name?: string;
      namespace: string;
      allNamespaces: boolean;
      selector: Record<string, string>;
      showLabels: boolean;
      output: OutputFormat;
      jsonPath?: string;
      customColumns?: string;
    }
  | {
      verb: "run";
      name: string;
      image: string;
      labels: Record<string, string>;
      dryRun?: "client";
      output?: "yaml";
      namespace: string;
    }
  | {
      verb: "create";
      resource: "deployments";
      name: string;
      image: string;
      replicas: number;
      dryRun?: "client";
      output?: "yaml";
      namespace: string;
    }
  | {
      verb: "create";
      resource: "jobs";
      name: string;
      fromCronJob: string;
      dryRun?: "client";
      output?: "yaml";
      namespace: string;
    }
  | {
      verb: "create";
      resource: "ingresses";
      name: string;
      rule: IngressRule;
      ingressClassName?: string;
      dryRun?: "client";
      output?: "yaml";
      namespace: string;
    }
  | {
      verb: "create";
      resource: "configmaps";
      name: string;
      data: Record<string, string>;
      dryRun?: "client";
      output?: "yaml";
      namespace: string;
    }
  | {
      verb: "create";
      resource: "secrets";
      name: string;
      data: Record<string, string>;
      dryRun?: "client";
      output?: "yaml";
      namespace: string;
    }
  | {
      verb: "expose";
      resource: "deployments" | "pods";
      name: string;
      serviceName: string;
      port: number;
      targetPort: number;
      serviceType: "ClusterIP" | "NodePort" | "LoadBalancer";
      namespace: string;
    }
  | { verb: "scale"; resource: "deployments"; name: string; replicas: number; namespace: string }
  | {
      verb: "set";
      action: "image";
      resource: "deployments";
      name: string;
      container: string;
      image: string;
      namespace: string;
    }
  | {
      verb: "set";
      action: "env";
      resource: "deployments";
      name: string;
      fromKind: "ConfigMap" | "Secret";
      fromName: string;
      namespace: string;
    }
  | {
      verb: "rollout";
      action: "status" | "undo";
      resource: "deployments";
      name: string;
      namespace: string;
    }
  | {
      verb: "top";
      resource: "pods" | "nodes";
      name?: string;
      namespace: string;
      allNamespaces: boolean;
    }
  | {
      verb: "exec";
      name: string;
      command: string;
      args: string[];
      namespace: string;
    }
  | {
      verb: "logs";
      name: string;
      container?: string;
      namespace: string;
      follow: boolean;
    }
  | {
      verb: "auth";
      action: "can-i";
      subjectVerb: string;
      subjectResource: string;
      as?: string;
      asGroups?: string[];
      namespace: string;
    }
  | {
      verb: "helm";
      action: "list" | "status" | "history" | "install" | "upgrade" | "rollback";
      name?: string;
      chart?: string;
      values?: Record<string, string>;
      revision?: number;
      namespace: string;
    }
  | {
      verb: "argocd";
      action: "list" | "get" | "sync";
      name?: string;
      namespace: string;
    }
  | { verb: "kustomize"; path: string }
  | {
      verb: "apply";
      file?: string;
      path?: string;
      namespace: string;
    }
  | { verb: "delete"; resource: string; name: string; namespace: string }
  | { verb: "describe"; resource: string; name: string; namespace: string }
  | { verb: "edit"; resource: string; name: string; namespace: string }
  | {
      verb: "patch";
      resource: string;
      name: string;
      patch: string;
      patchType: "strategic" | "merge" | "json";
      namespace: string;
    }
  | { verb: "cordon"; node: string }
  | { verb: "uncordon"; node: string }
  | {
      verb: "drain";
      node: string;
      ignoreDaemonSets: boolean;
      deleteEmptyDirData: boolean;
      force: boolean;
    }
  | {
      verb: "taint";
      node: string;
      key: string;
      value?: string;
      effect: "NoSchedule" | "PreferNoSchedule" | "NoExecute";
      remove: boolean;
    }
  | {
      verb: "etcdctl";
      action: "snapshot-save" | "snapshot-status" | "snapshot-restore";
      file: string;
      dataDir?: string;
    }
  | {
      verb: "kubeadm";
      action: "version" | "upgrade-plan" | "upgrade-apply" | "upgrade-node";
      version?: string;
    }
  | {
      verb: "crictl";
      action: "ps" | "logs" | "inspect";
      target?: string;
      resolvedTarget?: string;
      all?: boolean;
    }
  | { verb: "help" };

export interface ParseError {
  error: string;
}

export const MAX_REPLICAS = 100;
