import { describe, expect, it } from "vitest";
import { SimEngine } from "./engine";
import type { KubeNode, Pod } from "./types";

function createAdminEngine(): SimEngine {
  const engine = new SimEngine();
  engine.seed({
    nodes: [
      {
        name: "control-plane",
        cpu: "4",
        memory: "8Gi",
        labels: { "node-role.kubernetes.io/control-plane": "" },
      },
      { name: "worker-1", cpu: "4", memory: "8Gi" },
      { name: "worker-2", cpu: "4", memory: "8Gi" },
    ],
  });
  return engine;
}

describe("cluster-admin CLI parity and drills", () => {
  it("supports comma-separated get, get all, jsonpath, and custom-columns", () => {
    const engine = createAdminEngine();
    expect(engine.execute("kubectl create deployment web --image=nginx --replicas=2").ok).toBe(
      true,
    );
    expect(engine.execute("kubectl expose deployment web --port=80").ok).toBe(true);
    engine.step();
    engine.step();

    const multi = engine.execute("kubectl get deploy,svc,pods");
    expect(multi.ok).toBe(true);
    expect(multi.output).toContain("deployment.apps/web");
    expect(multi.output).toContain("service/web");
    expect(multi.output).toContain("pod/web-");

    const all = engine.execute("kubectl get all");
    expect(all.ok).toBe(true);
    expect(all.output).toContain("deployment.apps/web");
    expect(all.output).toContain("replicaset.apps/web-");

    const jpList = engine.execute("kubectl get svc -o jsonpath='{.items[*].metadata.name}'");
    expect(jpList.ok).toBe(true);
    expect(jpList.output).toBe("web");

    const jpRange = engine.execute(
      `kubectl get pods -o jsonpath='{range .items[*]}{.metadata.name}{"\\t"}{.status.phase}{"\\n"}{end}'`,
    );
    expect(jpRange.ok).toBe(true);
    expect(jpRange.output).toContain("\tRunning\n");

    const cols = engine.execute(
      "kubectl get svc -o custom-columns=NAME:.metadata.name,TYPE:.spec.type",
    );
    expect(cols.ok).toBe(true);
    expect(cols.output).toContain("NAME");
    expect(cols.output).toContain("ClusterIP");

    expect(engine.execute("kubectl get pods -o jsonpath=").ok).toBe(false);
    expect(engine.execute("kubectl get pods -o custom-columns=BAD").ok).toBe(false);
  });

  it("supports cordon, uncordon, drain with PDB and DaemonSet checks, and taint add/remove", () => {
    const engine = createAdminEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "app-1", labels: { app: "app" } },
          spec: { nodeName: "worker-1", containers: [{ name: "app", image: "nginx" }] },
          status: { phase: "Running", conditions: [{ type: "Ready", status: "True" }] },
        },
        {
          kind: "Pod",
          metadata: { name: "ds-1", labels: { daemonset: "agent" } },
          spec: { nodeName: "worker-1", containers: [{ name: "agent", image: "busybox" }] },
          status: { phase: "Running", conditions: [{ type: "Ready", status: "True" }] },
        },
      ],
    });

    expect(engine.execute("kubectl cordon worker-2").ok).toBe(true);
    expect(engine.execute("kubectl get nodes").output).toContain("Ready,SchedulingDisabled");

    // Drain fails without --ignore-daemonsets when DaemonSet pods exist
    const blocked = engine.execute("kubectl drain worker-1");
    expect(blocked.ok).toBe(false);
    expect(blocked.output).toContain("--ignore-daemonsets");

    // Drain succeeds with --ignore-daemonsets and emits pod.deleted for evicted non-DS pod
    const deletedEvents: string[] = [];
    engine.events.on((event) => {
      if (event.type === "pod.deleted") {
        deletedEvents.push(event.pod.metadata.name);
      }
    });
    const drained = engine.execute("kubectl drain worker-1 --ignore-daemonsets");
    expect(drained.ok).toBe(true);
    expect(deletedEvents).toContain("app-1");
    expect(engine.store.get<Pod>("Pod", "app-1")).toBeUndefined();
    expect(engine.store.get<Pod>("Pod", "ds-1")).toBeDefined();

    // Uncordon restores scheduling
    expect(engine.execute("kubectl uncordon worker-1").ok).toBe(true);
    expect(engine.store.get<KubeNode>("Node", "worker-1", "")?.spec?.unschedulable).toBe(false);

    // Taint add and remove
    expect(engine.execute("kubectl taint nodes worker-2 env=prod:NoSchedule").ok).toBe(true);
    expect(engine.store.get<KubeNode>("Node", "worker-2", "")?.spec?.taints).toEqual([
      { key: "env", value: "prod", effect: "NoSchedule" },
    ]);
    expect(engine.execute("kubectl taint nodes worker-2 env=prod:NoSchedule-").ok).toBe(true);
    expect(engine.store.get<KubeNode>("Node", "worker-2", "")?.spec?.taints).toEqual([]);
  });

  it("simulates etcdctl snapshot save/status/restore, kubeadm upgrades, and crictl inspection", () => {
    const engine = createAdminEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "payment", labels: { app: "payment" } },
          spec: { nodeName: "worker-1", containers: [{ name: "payment", image: "nginx:1.27" }] },
          status: { phase: "Running", conditions: [{ type: "Ready", status: "True" }] },
          logs: ["started payment service"],
        },
      ],
    });

    // etcdctl
    expect(engine.execute("etcdctl snapshot status /tmp/missing.db").ok).toBe(false);
    expect(
      engine.execute(
        "ETCDCTL_API=3 etcdctl --endpoints=https://127.0.0.1:2379 snapshot save /tmp/etcd.db",
      ).ok,
    ).toBe(true);
    const status = engine.execute("etcdctl snapshot status /tmp/etcd.db");
    expect(status.ok).toBe(true);
    expect(status.output).toContain("REVISION");
    const restore = engine.execute(
      "etcdctl snapshot restore /tmp/etcd.db --data-dir=/var/lib/etcd-restored",
    );
    expect(restore.ok).toBe(true);
    expect(engine.readFile("/var/lib/etcd-restored/member/snap/db")).toBeDefined();

    // kubeadm
    expect(engine.execute("kubeadm version").output).toContain("v1.30.4");
    expect(engine.execute("kubeadm upgrade plan").output).toContain("v1.31.2");
    expect(engine.execute("kubeadm upgrade apply v1.31.2 -y").ok).toBe(true);
    expect(engine.execute("kubeadm upgrade node").ok).toBe(true);
    const nodesTable = engine.execute("kubectl get nodes").output;
    expect(nodesTable).toContain("v1.31.2");
    expect(nodesTable).not.toContain("v1.30.4");

    // crictl
    const ps = engine.execute("crictl ps");
    expect(ps.ok).toBe(true);
    expect(ps.output).toContain("payment");
    expect(engine.execute("crictl logs payment").output).toContain("started payment service");
    expect(engine.execute("crictl inspect payment").output).toContain(
      '"io.kubernetes.pod.name": "payment"',
    );
    expect(engine.execute("crictl logs missing").ok).toBe(false);
  });

  it("handles nested jsonpath ranges/brackets/quotes, multi-pod PDB drain budget, taint value removal, describeNode, crictl empty target, and inspect allowlist", () => {
    const engine = createAdminEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "app-1", labels: { app: "app" } },
          spec: { nodeName: "worker-1", containers: [{ name: "app", image: "nginx:1.27" }] },
          status: { phase: "Running", conditions: [{ type: "Ready", status: "True" }] },
        },
        {
          kind: "Pod",
          metadata: { name: "app-2", labels: { app: "app" } },
          spec: { nodeName: "worker-1", containers: [{ name: "app", image: "busybox" }] },
          status: { phase: "Running", conditions: [{ type: "Ready", status: "True" }] },
        },
        {
          kind: "PodDisruptionBudget",
          metadata: { name: "app-pdb" },
          spec: { minAvailable: 1, selector: { app: "app" } },
          status: { currentHealthy: 2, desiredHealthy: 1, disruptionsAllowed: 1 },
        },
      ],
    });

    const nested = engine.execute(
      `kubectl get pods -o jsonpath='{range .items[*]}{.metadata.name}{"}"}{range .spec.containers[*]}{.image}{end}{"\\n"}{end}'`,
    );
    expect(nested.ok).toBe(true);
    expect(nested.output).toContain("app-1}nginx:1.27\n");
    expect(nested.output).toContain("app-2}busybox\n");

    const filtered = engine.execute(
      `kubectl get pods -o jsonpath='{.items[?(@.spec.containers[0].image=="nginx:1.27")].metadata.name}'`,
    );
    expect(filtered.ok).toBe(true);
    expect(filtered.output).toBe("app-1");

    expect(engine.execute("kubectl get all app-1").ok).toBe(false);
    const emptyJp = engine.execute("kubectl get svc,ing -o jsonpath='{.items[*].metadata.name}'");
    expect(emptyJp.ok).toBe(true);
    expect(emptyJp.output).toBe("");

    const pdbBlocked = engine.execute("kubectl drain worker-1 --ignore-daemonsets");
    expect(pdbBlocked.ok).toBe(false);
    expect(pdbBlocked.output).toContain("disruption budget");
    expect(engine.store.get<Pod>("Pod", "app-1")).toBeDefined();
    expect(engine.store.get<Pod>("Pod", "app-2")).toBeDefined();

    const desc = engine.execute("kubectl describe node worker-1").output;
    expect(desc).toContain("Unschedulable:      true");
    expect(desc).toContain("Kubelet Version:    v1.30.4");

    expect(engine.execute("kubectl taint nodes worker-2 env=prod:NoSchedule").ok).toBe(true);
    expect(engine.execute("kubectl taint nodes worker-2 env=wrong:NoSchedule-").ok).toBe(false);
    expect(engine.execute("kubectl taint nodes worker-2 env=prod:NoSchedule-").ok).toBe(true);

    expect(engine.execute('crictl logs ""').ok).toBe(false);
    expect(engine.execute("kubeadm version --output=short").ok).toBe(true);
    expect(engine.inspect("crictl ps").ok).toBe(true);
    expect(engine.inspect("kubeadm version").ok).toBe(true);
    expect(engine.inspect("kubeadm upgrade plan").ok).toBe(true);

    // get all,cm expands "all"; {range .items} without [*]; braced custom-columns
    expect(engine.execute("kubectl create configmap cfg --from-literal=k=v").ok).toBe(true);
    const allAndCm = engine.execute("kubectl get all,cm");
    expect(allAndCm.ok).toBe(true);
    expect(allAndCm.output).toContain("pod/app-1");
    expect(allAndCm.output).toContain("configmap/cfg");

    const rangeNoStar = engine.execute(
      `kubectl get pods -o jsonpath='{range .items}{.metadata.name}{"\\n"}{end}'`,
    );
    expect(rangeNoStar.ok).toBe(true);
    expect(rangeNoStar.output).toContain("app-1\n");

    const bracedCols = engine.execute(
      "kubectl get pods -o custom-columns=NAME:{.metadata.name},NODE:{.spec.nodeName}",
    );
    expect(bracedCols.ok).toBe(true);
    expect(bracedCols.output).toContain("app-1");
    expect(bracedCols.output).toContain("worker-1");
  });
});
