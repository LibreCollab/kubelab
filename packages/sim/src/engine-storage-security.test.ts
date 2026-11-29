import { describe, expect, it } from "vitest";

import {
  type KubeDeployment,
  type KubePersistentVolume,
  type KubePersistentVolumeClaim,
  type Pod,
  SimEngine,
} from "./index";

function createEngine(): SimEngine {
  const engine = new SimEngine({ intervalMs: 1000 });
  engine.seed({ nodes: [{ name: "node-1" }] });
  return engine;
}

describe("engine storage and security", () => {
  it("seeds storage, events, logs, and RBAC resources", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "StorageClass",
          metadata: { name: "fast" },
          provisioner: "kubernetes.io/no-provisioner",
          reclaimPolicy: "Retain",
          volumeBindingMode: "WaitForFirstConsumer",
        },
        {
          kind: "PersistentVolumeClaim",
          metadata: { name: "data" },
          spec: {
            accessModes: ["ReadWriteOnce"],
            resources: { requests: { storage: "5Gi" } },
            storageClassName: "fast",
            volumeName: "data-pv",
          },
          status: { phase: "Bound", capacity: "5Gi" },
        },
        {
          kind: "Pod",
          metadata: { name: "web", labels: { app: "web" } },
          spec: { nodeName: "node-1", containers: [{ name: "web", image: "nginx" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.10",
            conditions: [{ type: "Ready", status: "True" }],
          },
          logs: ["hello", "ready"],
        },
        {
          kind: "Event",
          metadata: { name: "web-started" },
          type: "Normal",
          reason: "Started",
          message: "Started container web",
          involvedObject: { kind: "Pod", name: "web" },
        },
        {
          kind: "ServiceAccount",
          metadata: { name: "deploy-bot" },
        },
        {
          kind: "Role",
          metadata: { name: "pod-reader" },
          rules: [{ apiGroups: [""], resources: ["pods"], verbs: ["get"] }],
        },
        {
          kind: "RoleBinding",
          metadata: { name: "read-pods" },
          roleRef: { kind: "Role", name: "pod-reader" },
          subjects: [{ kind: "ServiceAccount", name: "deploy-bot", namespace: "default" }],
        },
      ],
    });

    expect(engine.execute("kubectl get storageclass fast").output).toContain("fast");
    expect(engine.execute("kubectl get pvc data").output).toContain("Bound");
    expect(engine.execute("kubectl get pod web").output).toContain("1/1");
    expect(engine.execute("kubectl logs web").output).toContain("ready");
    expect(engine.execute("kubectl get events").output).toContain("Started container web");
    expect(
      engine.execute("kubectl auth can-i get pods --as=system:serviceaccount:default:deploy-bot")
        .output,
    ).toBe("yes");
  });

  it("denies RBAC requests for the wrong subject", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        { kind: "ServiceAccount", metadata: { name: "deploy-bot" } },
        {
          kind: "Role",
          metadata: { name: "pod-reader" },
          rules: [{ apiGroups: [""], resources: ["pods"], verbs: ["get"] }],
        },
        {
          kind: "RoleBinding",
          metadata: { name: "read-pods" },
          roleRef: { kind: "Role", name: "pod-reader" },
          subjects: [{ kind: "ServiceAccount", name: "deploy-bot" }],
        },
      ],
    });

    expect(
      engine.execute("kubectl auth can-i get pods --as=system:serviceaccount:default:deploy-bot")
        .output,
    ).toBe("yes");
    expect(
      engine.execute("kubectl auth can-i delete pods --as=system:serviceaccount:default:deploy-bot")
        .output,
    ).toBe("yes".replace("yes", "no"));
    expect(
      engine.execute("kubectl auth can-i get pods --as=system:serviceaccount:default:other").output,
    ).toBe("no");
  });

  it("reconciles HPAs and dynamically provisions PVCs", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Deployment",
          metadata: { name: "web" },
          spec: {
            replicas: 3,
            template: { labels: { app: "web" }, containers: [{ name: "web", image: "nginx" }] },
          },
          status: { replicas: 3, readyReplicas: 3, updatedReplicas: 3, availableReplicas: 3 },
        },
        {
          kind: "HorizontalPodAutoscaler",
          metadata: { name: "web" },
          spec: {
            minReplicas: 2,
            maxReplicas: 8,
            scaleTargetRef: { kind: "Deployment", name: "web" },
          },
          status: { currentReplicas: 3, desiredReplicas: 5 },
        },
        {
          kind: "StorageClass",
          metadata: { name: "fast" },
          provisioner: "ebs.csi.aws.com",
          reclaimPolicy: "Delete",
          volumeBindingMode: "Immediate",
        },
        {
          kind: "PersistentVolumeClaim",
          metadata: { name: "data" },
          spec: {
            accessModes: ["ReadWriteOnce"],
            resources: { requests: { storage: "2Gi" } },
            storageClassName: "fast",
          },
          status: { phase: "Pending" },
        },
      ],
    });

    engine.step();
    expect(engine.store.get<KubeDeployment>("Deployment", "web")?.spec.replicas).toBe(5);
    expect(
      engine.store.get<KubePersistentVolumeClaim>("PersistentVolumeClaim", "data")?.status.phase,
    ).toBe("Bound");
    expect(engine.execute("kubectl get pvc data").output).toContain("Bound");
  });

  it("applies LimitRange defaults and enforces pod quotas", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "LimitRange",
          metadata: { name: "defaults" },
          spec: {
            limits: [
              {
                type: "Container",
                defaultRequest: { cpu: "100m", memory: "64Mi" },
              },
            ],
          },
        },
        {
          kind: "Pod",
          metadata: { name: "existing", labels: { app: "existing" } },
          spec: { nodeName: "node-1", containers: [{ name: "app", image: "nginx" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.40",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "ResourceQuota",
          metadata: { name: "small" },
          spec: { hard: { pods: "1", "requests.cpu": "1" } },
          status: {},
        },
        {
          kind: "Pod",
          metadata: { name: "blocked" },
          spec: { containers: [{ name: "app", image: "nginx" }] },
          status: { phase: "Pending" },
        },
      ],
    });

    engine.step();
    const blocked = engine.store.get<Pod>("Pod", "blocked");
    expect(blocked?.status.message).toContain("exceeded quota");
    expect(engine.execute("kubectl get resourcequota small").output).toContain("pods=2");
    const existing = engine.store.get<Pod>("Pod", "existing");
    expect(existing?.spec.containers[0]?.resources?.requests).toBeUndefined();
  });

  it("enforces restricted Pod Security", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Namespace",
          metadata: {
            name: "restricted",
            labels: { "pod-security.kubernetes.io/enforce": "restricted" },
          },
          status: { phase: "Active" },
        },
        {
          kind: "Pod",
          metadata: { name: "unsafe" },
          spec: { containers: [{ name: "app", image: "nginx" }] },
          status: { phase: "Pending" },
        },
      ],
    });
    engine.execute("kubectl run safe --image=nginx -n restricted");
    engine.step();
    expect(engine.execute("kubectl get pod safe -n restricted").output).toContain("Pending");
    expect(engine.execute("kubectl describe pod safe -n restricted").output).toContain(
      "PodSecurity",
    );
  });

  it("handles PVC reclaim policies and delayed binding", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "StorageClass",
          metadata: { name: "wait" },
          provisioner: "ebs.csi.aws.com",
          reclaimPolicy: "Retain",
          volumeBindingMode: "WaitForFirstConsumer",
        },
        {
          kind: "PersistentVolumeClaim",
          metadata: { name: "data" },
          spec: {
            accessModes: ["ReadWriteOnce"],
            resources: { requests: { storage: "2Gi" } },
            storageClassName: "wait",
          },
          status: { phase: "Pending" },
        },
      ],
    });

    engine.step();
    expect(
      engine.store.get<KubePersistentVolumeClaim>("PersistentVolumeClaim", "data")?.status.phase,
    ).toBe("Pending");

    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "consumer" },
          spec: {
            nodeName: "node-1",
            containers: [{ name: "app", image: "busybox" }],
            volumes: [{ name: "data", persistentVolumeClaim: { claimName: "data" } }],
          },
          status: { phase: "Pending" },
        },
      ],
    });
    engine.step();
    expect(
      engine.store.get<KubePersistentVolumeClaim>("PersistentVolumeClaim", "data")?.status.phase,
    ).toBe("Bound");

    expect(engine.execute("kubectl delete pvc data").ok).toBe(true);
    const volumes = engine.store.list<KubePersistentVolume>("PersistentVolume");
    expect(volumes).toHaveLength(1);
    expect(volumes[0]?.status.phase).toBe("Released");
  });

  it("supports cluster-scoped RBAC", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "ClusterRole",
          metadata: { name: "pod-reader" },
          rules: [{ apiGroups: [""], resources: ["pods"], verbs: ["get", "list"] }],
        },
        {
          kind: "ClusterRoleBinding",
          metadata: { name: "read-pods" },
          roleRef: { kind: "ClusterRole", name: "pod-reader" },
          subjects: [{ kind: "ServiceAccount", name: "deploy-bot", namespace: "default" }],
        },
      ],
    });

    expect(engine.execute("kubectl get clusterroles").output).toContain("pod-reader");
    expect(engine.execute("kubectl get clusterrolebindings").output).toContain("read-pods");
    expect(
      engine.execute("kubectl auth can-i list pods --as=system:serviceaccount:default:deploy-bot")
        .output,
    ).toBe("yes");
    expect(
      engine.execute("kubectl auth can-i delete pods --as=system:serviceaccount:default:deploy-bot")
        .output,
    ).toBe("no");
  });

  it("evaluates kubectl auth can-i against the target namespace and honors apply -n", () => {
    const engine = new SimEngine();
    engine.seed({
      nodes: [{ name: "node-1" }],
      files: {
        "rbac.yaml": `apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: pod-reader
rules:
  - apiGroups: [""]
    resources: ["pods"]
    verbs: ["get"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: pod-reader
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: Role
  name: pod-reader
subjects:
  - kind: ServiceAccount
    name: bot
    namespace: ci
`,
      },
    });

    expect(engine.execute("kubectl apply -f rbac.yaml -n prod").ok).toBe(true);
    expect(
      engine.execute("kubectl auth can-i get pods -n prod --as=system:serviceaccount:ci:bot")
        .output,
    ).toBe("yes");
    expect(
      engine.execute("kubectl auth can-i get pods -n dev --as=system:serviceaccount:ci:bot").output,
    ).toBe("no");
  });

  it("evaluates --as-group bindings in kubectl auth can-i", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Role",
          metadata: { name: "pod-viewer" },
          rules: [{ apiGroups: [""], resources: ["pods"], verbs: ["get", "list"] }],
        },
        {
          kind: "RoleBinding",
          metadata: { name: "devs-view" },
          roleRef: { kind: "Role", name: "pod-viewer" },
          subjects: [{ kind: "Group", name: "devs" }],
        },
      ],
    });

    expect(engine.execute("kubectl auth can-i get pods --as=alice --as-group=devs").output).toBe(
      "yes",
    );
    expect(engine.execute("kubectl auth can-i delete pods --as=alice --as-group=devs").output).toBe(
      "no",
    );
    expect(engine.execute("kubectl auth can-i get pods --as=alice").output).toBe("no");
  });
});
