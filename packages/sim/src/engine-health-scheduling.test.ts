import { describe, expect, it } from "vitest";

import {
  type KubeDeployment,
  type KubeHorizontalPodAutoscaler,
  type Pod,
  SimEngine,
} from "./index";

function createEngine(): SimEngine {
  const engine = new SimEngine({ intervalMs: 1000 });
  engine.seed({ nodes: [{ name: "node-1" }] });
  return engine;
}

describe("engine health and scheduling", () => {
  it("shows taints and hides unready Pods from Service endpoints", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [
        {
          name: "node-2",
          labels: { disk: "hdd" },
          taints: [{ key: "dedicated", value: "db", effect: "NoSchedule" }],
        },
      ],
      objects: [
        {
          kind: "Service",
          metadata: { name: "web" },
          spec: {
            type: "ClusterIP",
            selector: { app: "web" },
            ports: [{ port: 80, targetPort: 8080 }],
            clusterIP: "10.96.0.50",
          },
        },
        {
          kind: "Pod",
          metadata: { name: "web", labels: { app: "web" } },
          spec: { nodeName: "node-2", containers: [{ name: "web", image: "nginx" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.11",
            conditions: [{ type: "Ready", status: "False", reason: "ContainersNotReady" }],
          },
        },
      ],
    });

    expect(engine.execute("kubectl describe node node-2").output).toContain(
      "dedicated=db:NoSchedule",
    );
    expect(engine.execute("kubectl get pod web").output).toContain("0/1");
    expect(engine.execute("kubectl get endpoints web").output).toContain("<none>");
  });

  it("honors node selectors and taints when scheduling", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [
        {
          name: "node-2",
          labels: { disk: "hdd" },
          taints: [{ key: "dedicated", value: "db", effect: "NoSchedule" }],
        },
      ],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "bad", labels: { app: "bad" } },
          spec: {
            nodeSelector: { disk: "hdd" },
            containers: [{ name: "bad", image: "nginx" }],
          },
          status: { phase: "Pending" },
        },
        {
          kind: "Pod",
          metadata: { name: "good", labels: { app: "good" } },
          spec: {
            nodeSelector: { disk: "hdd" },
            tolerations: [
              { key: "dedicated", operator: "Equal", value: "db", effect: "NoSchedule" },
            ],
            containers: [{ name: "good", image: "nginx" }],
          },
          status: { phase: "Pending" },
        },
      ],
    });

    engine.step();
    engine.step();

    expect(engine.store.get<Pod>("Pod", "bad")?.spec.nodeName).toBeUndefined();
    expect(engine.store.get<Pod>("Pod", "bad")?.status.message).toContain("none match");
    expect(engine.store.get<Pod>("Pod", "good")?.spec.nodeName).toBe("node-2");
    expect(engine.store.get<Pod>("Pod", "good")?.status.phase).toBe("Running");
  });

  it("validates log containers and unsupported follow mode", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "web" },
          spec: {
            nodeName: "node-1",
            containers: [
              { name: "web", image: "nginx" },
              { name: "sidecar", image: "busybox" },
            ],
          },
          status: { phase: "Running" },
          logs: ["hello"],
        },
      ],
    });

    expect(engine.execute("kubectl logs web").ok).toBe(false);
    expect(engine.execute("kubectl logs web -c missing").ok).toBe(false);
    expect(engine.execute("kubectl logs web -c web").output).toBe("hello");
    expect(engine.execute("kubectl logs web -c web --follow").output).toBe("hello");
  });

  it("evaluates readiness probes without restarting and restores endpoints", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Service",
          metadata: { name: "web" },
          spec: {
            type: "ClusterIP",
            selector: { app: "web" },
            ports: [{ port: 80, targetPort: 8080 }],
            clusterIP: "10.96.0.70",
          },
        },
        {
          kind: "Pod",
          metadata: { name: "web", labels: { app: "web" } },
          spec: {
            nodeName: "node-1",
            containers: [
              {
                name: "web",
                image: "nginx",
                readinessProbe: {
                  httpGet: { path: "/healthz", port: 8080 },
                  periodSeconds: 1,
                  failureThreshold: 1,
                },
                simulator: { probeStatus: { readiness: 500 } },
              },
            ],
          },
          status: {
            phase: "Running",
            podIP: "10.244.0.70",
            conditions: [{ type: "Ready", status: "True" }],
            containerStatuses: [{ name: "web", ready: true, restartCount: 0, state: "running" }],
          },
        },
      ],
    });

    engine.step();
    const pod = engine.store.get<Pod>("Pod", "web");
    expect(pod?.status.conditions?.find((condition) => condition.type === "Ready")?.status).toBe(
      "False",
    );
    expect(pod?.status.containerStatuses?.[0]?.restartCount).toBe(0);
    expect(engine.execute("kubectl get endpoints web").output).toContain("<none>");
    expect(engine.execute("kubectl get events").output).toContain("Readiness probe failed");

    const current = engine.store.get<Pod>("Pod", "web");
    expect(current).toBeDefined();
    if (current === undefined) {
      return;
    }
    engine.store.upsert({
      ...current,
      spec: {
        ...current.spec,
        containers: current.spec.containers.map((container) => ({
          ...container,
          simulator: { probeStatus: { readiness: 200 } },
        })),
      },
    });

    engine.step();
    expect(
      engine.store
        .get<Pod>("Pod", "web")
        ?.status.conditions?.find((condition) => condition.type === "Ready")?.status,
    ).toBe("True");
    expect(engine.execute("kubectl get endpoints web").output).toContain("10.244.0.70");
  });

  it("restarts failed liveness containers and enters CrashLoopBackOff", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "worker", labels: { app: "worker" } },
          spec: {
            nodeName: "node-1",
            containers: [
              {
                name: "worker",
                image: "busybox",
                livenessProbe: {
                  exec: { command: ["false"] },
                  periodSeconds: 1,
                  failureThreshold: 1,
                },
              },
            ],
          },
          status: {
            phase: "Running",
            podIP: "10.244.0.71",
            conditions: [{ type: "Ready", status: "True" }],
            containerStatuses: [{ name: "worker", ready: true, restartCount: 0, state: "running" }],
          },
        },
      ],
    });

    engine.step();
    engine.step();
    engine.step();

    const pod = engine.store.get<Pod>("Pod", "worker");
    expect(pod?.status.reason).toBe("CrashLoopBackOff");
    expect(pod?.status.containerStatuses?.[0]?.restartCount).toBe(3);
    expect(pod?.status.conditions?.find((condition) => condition.type === "Ready")?.status).toBe(
      "False",
    );

    const listed = engine.execute("kubectl get pods");
    expect(listed.output).toContain("CrashLoopBackOff");
    expect(listed.output).toContain("3");
    expect(engine.execute("kubectl get events").output).toContain("Liveness probe failed");
    expect(engine.execute("kubectl get events").output).toContain("Back-off");
    expect(engine.execute("kubectl describe pod worker").output).toContain("Restart Count: 3");
  });

  it("renders resources as YAML and reports top usage", () => {
    const engine = createEngine();
    engine.execute("kubectl create deployment web --image=nginx");
    engine.step();
    engine.step();

    const yaml = engine.execute("kubectl get deployment web -o yaml");
    expect(yaml.ok).toBe(true);
    expect(yaml.output).toContain("kind: Deployment");
    expect(yaml.output).toContain("image: nginx");

    const pods = engine.execute("kubectl top pods");
    expect(pods.ok).toBe(true);
    expect(pods.output).toContain("CPU(cores)");
    expect(pods.output).toContain("web-");

    const nodes = engine.execute("kubectl top nodes");
    expect(nodes.output).toContain("node-1");
    expect(nodes.output).toContain("CPU%");
  });

  it("scales an HPA from Pod CPU usage and stabilizes demand", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [{ name: "node-1" }],
      files: {
        "deployment.yaml": `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 2
  template:
    labels:
      app: web
    containers:
      - name: web
        image: nginx
        resources:
          requests:
            cpu: 100m
`,
      },
    });
    engine.execute("kubectl apply -f deployment.yaml");
    engine.step();
    engine.step();

    for (const pod of engine.store.list<Pod>("Pod", "default")) {
      engine.store.upsert({
        ...pod,
        status: { ...pod.status, usage: { cpuMillicores: 80, memoryBytes: 64 * 1024 * 1024 } },
      });
    }

    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "HorizontalPodAutoscaler",
          metadata: { name: "web" },
          spec: {
            minReplicas: 1,
            maxReplicas: 8,
            scaleTargetRef: { kind: "Deployment", name: "web" },
            metrics: [
              {
                type: "Resource",
                resource: {
                  name: "cpu",
                  target: { type: "Utilization", averageUtilization: 50 },
                },
              },
            ],
          },
          status: { currentReplicas: 2, desiredReplicas: 1 },
        },
      ],
    });

    engine.step();
    expect(engine.store.get<KubeDeployment>("Deployment", "web")?.spec.replicas).toBe(4);
    expect(
      engine.store.get<KubeHorizontalPodAutoscaler>("HorizontalPodAutoscaler", "web")?.status,
    ).toMatchObject({ currentReplicas: 2, desiredReplicas: 4, currentCPUUtilization: 80 });

    engine.step();
    expect(engine.store.get<KubeDeployment>("Deployment", "web")?.spec.replicas).toBe(4);
    expect(
      engine.store.get<KubeHorizontalPodAutoscaler>("HorizontalPodAutoscaler", "web")?.status,
    ).toMatchObject({ currentReplicas: 4, desiredReplicas: 4, currentCPUUtilization: 40 });
  });

  it("clamps HPA metric scaling to configured bounds", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Deployment",
          metadata: { name: "web" },
          spec: {
            replicas: 4,
            template: { labels: { app: "web" }, containers: [{ name: "web", image: "nginx" }] },
          },
          status: { replicas: 4, readyReplicas: 4, updatedReplicas: 4, availableReplicas: 4 },
        },
        {
          kind: "HorizontalPodAutoscaler",
          metadata: { name: "web" },
          spec: {
            minReplicas: 2,
            maxReplicas: 6,
            scaleTargetRef: { kind: "Deployment", name: "web" },
            metrics: [
              {
                type: "Resource",
                resource: {
                  name: "cpu",
                  target: { type: "Utilization", averageUtilization: 50 },
                },
              },
            ],
          },
          status: { currentReplicas: 4, desiredReplicas: 1, currentCPUUtilization: 500 },
        },
      ],
    });

    engine.step();
    expect(engine.store.get<KubeDeployment>("Deployment", "web")?.spec.replicas).toBe(6);
    expect(engine.execute("kubectl get hpa web").output).toContain("500%/50%");
  });

  it("uses authored Pod usage in top output", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "web", labels: { app: "web" } },
          spec: { nodeName: "node-1", containers: [{ name: "web", image: "nginx" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.10",
            conditions: [{ type: "Ready", status: "True" }],
            usage: { cpuMillicores: 73, memoryBytes: 128 * 1024 * 1024 },
          },
        },
      ],
    });

    const top = engine.execute("kubectl top pods");
    expect(top.output).toContain("73m");
    expect(top.output).toContain("128Mi");
  });

  it("honors required node affinity and Pod anti-affinity", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [{ name: "node-2", labels: { zone: "b" } }],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "zoned" },
          spec: {
            nodeName: undefined,
            affinity: {
              nodeAffinity: {
                requiredDuringSchedulingIgnoredDuringExecution: {
                  nodeSelectorTerms: [
                    { matchExpressions: [{ key: "zone", operator: "In", values: ["b"] }] },
                  ],
                },
              },
            },
            containers: [{ name: "zoned", image: "nginx" }],
          },
          status: { phase: "Pending" },
        },
        {
          kind: "Deployment",
          metadata: { name: "spread" },
          spec: {
            replicas: 2,
            template: {
              labels: { app: "spread" },
              affinity: {
                podAntiAffinity: {
                  requiredDuringSchedulingIgnoredDuringExecution: [
                    { labelSelector: { app: "spread" }, topologyKey: "kubernetes.io/hostname" },
                  ],
                },
              },
              containers: [{ name: "spread", image: "nginx" }],
            },
          },
          status: { replicas: 0, readyReplicas: 0, updatedReplicas: 0, availableReplicas: 0 },
        },
      ],
    });

    engine.step();
    expect(engine.store.get<Pod>("Pod", "zoned")?.spec.nodeName).toBe("node-2");
    engine.step();
    const nodes = engine.store
      .list<Pod>("Pod", "default")
      .filter((pod) => pod.metadata.labels.app === "spread")
      .map((pod) => pod.spec.nodeName);
    expect(new Set(nodes).size).toBe(2);
  });

  it("streams appended logs until follow is stopped", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "web" },
          spec: { nodeName: "node-1", containers: [{ name: "web", image: "nginx" }] },
          status: { phase: "Running", podIP: "10.244.0.50" },
          logs: ["one"],
        },
      ],
    });
    const lines: string[] = [];
    const stop = engine.followLogs("kubectl logs web -f", (line) => lines.push(line));
    expect(stop).toBeDefined();
    expect(lines).toEqual(["one"]);

    const pod = engine.store.get<Pod>("Pod", "web");
    expect(pod).toBeDefined();
    if (pod === undefined) {
      return;
    }
    engine.store.upsert({ ...pod, logs: ["one", "two"] });
    engine.step();
    expect(lines).toEqual(["one", "two"]);

    stop?.();
    engine.store.upsert({ ...pod, logs: ["one", "two", "three"] });
    engine.step();
    expect(lines).toEqual(["one", "two"]);
    expect(engine.followLogs("kubectl logs missing -f", () => undefined)).toBeUndefined();
  });

  it("expires old events and reconciles external HPA metrics", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Event",
          metadata: { name: "old" },
          type: "Warning",
          reason: "Old",
          message: "old event",
          involvedObject: { kind: "Pod", name: "web", namespace: "default" },
        },
        {
          kind: "Deployment",
          metadata: { name: "web" },
          spec: {
            replicas: 2,
            template: { labels: { app: "web" }, containers: [{ name: "web", image: "nginx" }] },
          },
          status: { replicas: 2, readyReplicas: 2, updatedReplicas: 2, availableReplicas: 2 },
        },
        {
          kind: "HorizontalPodAutoscaler",
          metadata: { name: "web" },
          spec: {
            minReplicas: 1,
            maxReplicas: 8,
            scaleTargetRef: { kind: "Deployment", name: "web" },
            metrics: [
              {
                type: "External",
                metric: { name: "queue" },
                target: { type: "AverageValue", averageValue: "10" },
              },
            ],
          },
          status: { currentReplicas: 2, desiredReplicas: 1, currentExternalMetric: 20 },
        },
      ],
    });
    const old = engine.store.get("Event", "old");
    expect(old).toBeDefined();
    if (old !== undefined) {
      engine.store.upsert({ ...old, metadata: { ...old.metadata, creationTick: -400 } });
    }
    expect(engine.execute("kubectl get events").output).not.toContain("old event");
    engine.step();
    expect(engine.store.get<KubeDeployment>("Deployment", "web")?.spec.replicas).toBe(4);
    expect(engine.execute("kubectl get hpa web").output).toContain("external: 20/10");
  });

  it("gates readiness on startup probes and delays scale-down", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "api" },
          spec: {
            nodeName: "node-1",
            containers: [
              {
                name: "api",
                image: "api",
                startupProbe: { grpc: { port: 9000 }, periodSeconds: 1, failureThreshold: 1 },
                simulator: { probeStatus: { startup: 500 } },
              },
            ],
          },
          status: {
            phase: "Running",
            podIP: "10.244.0.90",
            conditions: [{ type: "Ready", status: "False" }],
            containerStatuses: [{ name: "api", ready: false, restartCount: 0, state: "running" }],
          },
        },
        {
          kind: "Deployment",
          metadata: { name: "steady" },
          spec: {
            replicas: 4,
            template: {
              labels: { app: "steady" },
              containers: [{ name: "steady", image: "nginx" }],
            },
          },
          status: { replicas: 4, readyReplicas: 4, updatedReplicas: 4, availableReplicas: 4 },
        },
        {
          kind: "HorizontalPodAutoscaler",
          metadata: { name: "steady" },
          spec: {
            minReplicas: 1,
            maxReplicas: 8,
            scaleTargetRef: { kind: "Deployment", name: "steady" },
            metrics: [
              {
                type: "Resource",
                resource: { name: "cpu", target: { type: "Utilization", averageUtilization: 50 } },
              },
            ],
            behavior: { scaleDown: { stabilizationWindowSeconds: 60 } },
          },
          status: { currentReplicas: 4, desiredReplicas: 1, currentCPUUtilization: 20 },
        },
      ],
    });

    engine.step();
    expect(engine.store.get<Pod>("Pod", "api")?.status.containerStatuses?.[0]?.reason).toBe(
      "StartupProbeFailed",
    );
    expect(engine.store.get<KubeDeployment>("Deployment", "steady")?.spec.replicas).toBe(4);

    const pod = engine.store.get<Pod>("Pod", "api");
    expect(pod).toBeDefined();
    if (pod === undefined) {
      return;
    }
    engine.store.upsert({
      ...pod,
      spec: {
        ...pod.spec,
        containers: pod.spec.containers.map((container) => ({
          ...container,
          simulator: { probeStatus: { startup: 200 } },
        })),
      },
    });
    engine.step();
    expect(engine.store.get<Pod>("Pod", "api")?.status.containerStatuses?.[0]?.ready).toBe(true);
  });

  it("accumulates probe failures across ticks when failureThreshold is 3", () => {
    const engine = new SimEngine();
    engine.seed({
      nodes: [{ name: "node-1" }],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "flaky", labels: { app: "flaky" } },
          spec: {
            nodeName: "node-1",
            containers: [
              {
                name: "flaky",
                image: "nginx",
                readinessProbe: {
                  httpGet: { path: "/ready", port: 80 },
                  periodSeconds: 1,
                  failureThreshold: 3,
                },
                simulator: { probeStatus: { readiness: 500 } },
              },
            ],
          },
          status: {
            phase: "Running",
            conditions: [{ type: "Ready", status: "True" }],
            containerStatuses: [{ name: "flaky", ready: true, restartCount: 0, state: "running" }],
          },
        },
      ],
    });

    engine.step();
    engine.step();
    expect(engine.store.get<Pod>("Pod", "flaky")?.status.containerStatuses?.[0]?.ready).toBe(true);
    engine.step();
    expect(engine.store.get<Pod>("Pod", "flaky")?.status.containerStatuses?.[0]?.ready).toBe(false);
  });

  it("spreads topologySpreadConstraints pods into 0-pod zones", () => {
    const engine = new SimEngine();
    engine.seed({
      nodes: [
        { name: "node-a", labels: { zone: "a" } },
        { name: "node-b", labels: { zone: "b" } },
      ],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "web-1", labels: { app: "web" } },
          spec: {
            nodeName: "node-a",
            containers: [{ name: "web", image: "nginx" }],
          },
          status: {
            phase: "Running",
            conditions: [{ type: "Ready", status: "True" }],
            containerStatuses: [{ name: "flaky", ready: true, restartCount: 0, state: "running" }],
          },
        },
        {
          kind: "Pod",
          metadata: { name: "web-2", labels: { app: "web" } },
          spec: {
            topologySpreadConstraints: [
              {
                maxSkew: 1,
                topologyKey: "zone",
                whenUnsatisfiable: "DoNotSchedule",
                labelSelector: { app: "web" },
              },
            ],
            containers: [{ name: "web", image: "nginx" }],
          },
          status: { phase: "Pending" },
        },
      ],
    });

    engine.step();
    expect(engine.store.get<Pod>("Pod", "web-2")?.spec.nodeName).toBe("node-b");
  });

  it("admits up to ResourceQuota pod limit instead of deadlocking multi-replica rollouts", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "ResourceQuota",
          metadata: { name: "pod-cap" },
          spec: { hard: { pods: "2" } },
        },
      ],
    });

    expect(engine.execute("kubectl create deployment web --image=nginx --replicas=3").ok).toBe(
      true,
    );
    engine.step();
    engine.step();

    const scheduled = engine.store
      .list<Pod>("Pod", "default")
      .filter((pod) => pod.spec.nodeName !== undefined);
    expect(scheduled).toHaveLength(2);
  });

  it("matches unlabeled nodes on NotIn affinity and filters kubectl get nodes -l", () => {
    const engine = new SimEngine();
    engine.seed({
      nodes: [
        { name: "node-a", labels: { zone: "a" } },
        { name: "node-unlabeled", labels: {} },
      ],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "not-in-a" },
          spec: {
            affinity: {
              nodeAffinity: {
                requiredDuringSchedulingIgnoredDuringExecution: {
                  nodeSelectorTerms: [
                    { matchExpressions: [{ key: "zone", operator: "NotIn", values: ["a"] }] },
                  ],
                },
              },
            },
            containers: [{ name: "web", image: "nginx" }],
          },
          status: { phase: "Pending" },
        },
      ],
    });

    engine.step();
    expect(engine.store.get<Pod>("Pod", "not-in-a")?.spec.nodeName).toBe("node-unlabeled");

    const filtered = engine.execute("kubectl get nodes -l zone=a");
    expect(filtered.ok).toBe(true);
    expect(filtered.output).toContain("node-a");
    expect(filtered.output).not.toContain("node-unlabeled");
  });

  it("applies LimitRange default limits and enforces PodSecurity restricted on initContainers", () => {
    const engine = new SimEngine();
    engine.seed({
      nodes: [{ name: "node-1" }],
      objects: [
        {
          kind: "LimitRange",
          metadata: { name: "defaults", namespace: "default" },
          spec: {
            limits: [
              {
                type: "Container",
                default: { cpu: "500m", memory: "256Mi" },
                defaultRequest: { cpu: "100m", memory: "64Mi" },
              },
            ],
          },
        },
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
          metadata: { name: "bad-init", namespace: "restricted" },
          spec: {
            securityContext: {
              runAsNonRoot: true,
              seccompProfile: { type: "RuntimeDefault" },
            },
            initContainers: [{ name: "init", image: "busybox" }],
            containers: [
              {
                name: "app",
                image: "nginx",
                securityContext: {
                  allowPrivilegeEscalation: false,
                  capabilities: { drop: ["ALL"] },
                },
              },
            ],
          },
          status: { phase: "Pending" },
        },
      ],
    });

    expect(engine.execute("kubectl run limited --image=nginx").ok).toBe(true);
    engine.step();
    const limited = engine.store.get<Pod>("Pod", "limited");
    expect(limited?.spec.containers[0]?.resources?.limits).toEqual({
      cpu: "500m",
      memory: "256Mi",
    });
    expect(limited?.spec.containers[0]?.resources?.requests).toEqual({
      cpu: "100m",
      memory: "64Mi",
    });

    // initContainer missing allowPrivilegeEscalation: false is rejected by restricted PSA
    const badInit = engine.store.get<Pod>("Pod", "bad-init", "restricted");
    expect(badInit?.spec.nodeName).toBeUndefined();
    expect(badInit?.status.phase).toBe("Pending");
  });
});
