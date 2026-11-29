import { Button } from "@kubelab/ui";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import styles from "./kubectl-cheatsheet.module.scss";

interface CheatEntry {
  category: string;
  label: string;
  command: string;
}

const ENTRIES: CheatEntry[] = [
  {
    category: "Inspect",
    label: "List Pods with labels",
    command: "kubectl get pods --show-labels",
  },
  {
    category: "Inspect",
    label: "List Pods across namespaces",
    command: "kubectl get pods -A -o wide",
  },
  { category: "Inspect", label: "Describe a Pod", command: "kubectl describe pod <name>" },
  { category: "Inspect", label: "View Pod logs", command: "kubectl logs <pod> -c <container>" },
  {
    category: "Create",
    label: "Dry-run Pod YAML",
    command: "kubectl run web --image=nginx --dry-run=client -o yaml",
  },
  {
    category: "Create",
    label: "Dry-run Deployment YAML",
    command: "kubectl create deployment app --image=nginx --replicas=3 --dry-run=client -o yaml",
  },
  {
    category: "Create",
    label: "Trigger Job from CronJob",
    command: "kubectl create job manual --from=cronjob/<name>",
  },
  {
    category: "Create",
    label: "Stage live YAML in editor",
    command: "kubectl edit deployment/<name>",
  },
  {
    category: "Rollouts",
    label: "Update Deployment image",
    command: "kubectl set image deployment/<name> <container>=<image>",
  },
  {
    category: "Rollouts",
    label: "Check rollout status",
    command: "kubectl rollout status deployment/<name>",
  },
  {
    category: "Rollouts",
    label: "Rollback Deployment",
    command: "kubectl rollout undo deployment/<name>",
  },
  {
    category: "Patch",
    label: "JSON Patch container image",
    command: `kubectl patch deployment <name> --type=json -p '[{"op":"replace","path":"/spec/template/containers/0/image","value":"nginx:1.27"}]'`,
  },
  {
    category: "Network",
    label: "Test DNS from Pod",
    command: "kubectl exec <pod> -- nslookup <service>",
  },
  {
    category: "Network",
    label: "Curl Service from Pod",
    command: "kubectl exec <pod> -- curl http://<service>",
  },
  {
    category: "Network",
    label: "Inspect Gateways & HTTPRoutes",
    command: "kubectl get gateways,httproutes",
  },
  {
    category: "RBAC",
    label: "Check ServiceAccount access",
    command: "kubectl auth can-i get pods --as=system:serviceaccount:<ns>:<sa>",
  },
  {
    category: "RBAC",
    label: "Check Group access",
    command: "kubectl auth can-i get pods --as=<user> --as-group=<group>",
  },
  {
    category: "Query",
    label: "Get multiple resource types",
    command: "kubectl get deploy,svc,pods",
  },
  {
    category: "Query",
    label: "Extract names with JSONPath",
    command: "kubectl get pods -o jsonpath='{.items[*].metadata.name}'",
  },
  {
    category: "Query",
    label: "Custom columns table",
    command: "kubectl get pods -o custom-columns=NAME:.metadata.name,NODE:.spec.nodeName",
  },
  {
    category: "Admin",
    label: "Drain a worker node",
    command: "kubectl drain <node> --ignore-daemonsets",
  },
  {
    category: "Admin",
    label: "Taint a node",
    command: "kubectl taint nodes <node> dedicated=gpu:NoSchedule",
  },
  {
    category: "Admin",
    label: "Backup etcd snapshot",
    command: "etcdctl snapshot save /tmp/etcd.db",
  },
  {
    category: "Admin",
    label: "Upgrade control plane",
    command: "kubeadm upgrade plan",
  },
  {
    category: "Runtime",
    label: "List containers via crictl",
    command: "crictl ps",
  },
];

export function KubectlCheatsheet() {
  const filterId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (trimmed.length === 0) {
      return ENTRIES;
    }
    return ENTRIES.filter(
      (entry) =>
        entry.category.toLowerCase().includes(trimmed) ||
        entry.label.toLowerCase().includes(trimmed) ||
        entry.command.toLowerCase().includes(trimmed),
    );
  }, [query]);

  const copyCommand = async (command: string) => {
    if (navigator.clipboard === undefined) {
      return;
    }
    try {
      await navigator.clipboard.writeText(command);
      setCopied(command);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied((current) => (current === command ? null : current));
        copyTimerRef.current = null;
      }, 1500);
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  };

  return (
    <div className={styles.drawer} data-testid="kubectl-cheatsheet">
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        data-testid="kubectl-cheatsheet-toggle"
        onClick={() => setOpen((value) => !value)}
      >
        <span>kubectl cheatsheet</span>
        <span className={styles.toggleMeta}>
          {ENTRIES.length} commands · {open ? "Hide" : "Show"}
        </span>
      </button>

      {open ? (
        <div className={styles.body}>
          <label htmlFor={filterId} className="sr-only">
            Filter kubectl commands
          </label>
          <input
            id={filterId}
            type="search"
            className={styles.filter}
            placeholder="Filter by verb, resource, or topic (e.g. rollout, dry-run, rbac)"
            aria-label="Filter kubectl commands"
            data-testid="kubectl-cheatsheet-filter"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {filtered.length === 0 ? (
            <p className={styles.empty}>No commands match "{query}".</p>
          ) : (
            <ul className={styles.list}>
              {filtered.map((entry) => (
                <li key={entry.command} className={styles.item}>
                  <div className={styles.meta}>
                    <span className={styles.category}>{entry.category}</span>
                    <span className={styles.label}>{entry.label}</span>
                  </div>
                  <div className={styles.commandRow}>
                    <code className={styles.code}>{entry.command}</code>
                    <Button
                      size="sm"
                      variant="secondary"
                      type="button"
                      onClick={() => void copyCommand(entry.command)}
                    >
                      {copied === entry.command ? "Copied" : "Copy"}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
