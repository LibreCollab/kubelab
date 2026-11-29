import { describe, expect, it } from "vitest";

import {
  type KubeCronJob,
  type KubeDaemonSet,
  type KubeDeployment,
  type KubeHorizontalPodAutoscaler,
  type KubeJob,
  type KubePodDisruptionBudget,
  type KubeStatefulSet,
  type Pod,
  parseKubectl,
  SimEngine,
} from "./index";

function createEngine(): SimEngine {
  const engine = new SimEngine({ intervalMs: 1000 });
  engine.seed({ nodes: [{ name: "node-1" }] });
  return engine;
}

describe("kubectl parser", () => {
  it("parses run with flags", () => {
    const parsed = parseKubectl("kubectl run web --image=nginx --labels=app=web,tier=frontend");

    expect("error" in parsed).toBe(false);
    if ("error" in parsed) {
      return;
    }

    expect(parsed.verb).toBe("run");
    if (parsed.verb === "run") {
      expect(parsed.name).toBe("web");
      expect(parsed.image).toBe("nginx");
      expect(parsed.labels).toEqual({ app: "web", tier: "frontend" });
    }
  });

  it("rejects an unknown verb", () => {
    const parsed = parseKubectl("kubectl frobnicate");
    expect("error" in parsed).toBe(true);
  });

  it("parses get label selectors", () => {
    const parsed = parseKubectl("kubectl get pods -l app=web");
    expect("error" in parsed).toBe(false);
    if (!("error" in parsed) && parsed.verb === "get") {
      expect(parsed.selector).toEqual({ app: "web" });
    }
  });

  it("rejects unsupported output formats", () => {
    expect("error" in parseKubectl("kubectl get pods -o json")).toBe(true);
  });

  it("parses top for pods and nodes", () => {
    const pods = parseKubectl("kubectl top pods -A");
    expect("error" in pods).toBe(false);
    if (!("error" in pods) && pods.verb === "top") {
      expect(pods).toMatchObject({ resource: "pods", allNamespaces: true });
    }

    const nodes = parseKubectl("kubectl top nodes node-1");
    expect("error" in nodes).toBe(false);
    if (!("error" in nodes) && nodes.verb === "top") {
      expect(nodes).toMatchObject({ resource: "nodes", name: "node-1" });
    }
  });

  it("parses --output=wide", () => {
    const parsed = parseKubectl("kubectl get pods --output=wide");
    expect("error" in parsed).toBe(false);
    if (!("error" in parsed) && parsed.verb === "get") {
      expect(parsed.output).toBe("wide");
    }
  });

  it("parses --show-labels", () => {
    const parsed = parseKubectl("kubectl get pods --show-labels");
    expect("error" in parsed).toBe(false);
    if (!("error" in parsed) && parsed.verb === "get") {
      expect(parsed.showLabels).toBe(true);
    }
  });

  it("rejects malformed labels and selectors", () => {
    expect("error" in parseKubectl("kubectl run web --image=nginx --labels=app")).toBe(true);
    expect("error" in parseKubectl("kubectl get pods -l app")).toBe(true);
  });

  it("rejects unknown flags and extra arguments", () => {
    expect("error" in parseKubectl("kubectl run web --image=nginx --labls=app=web")).toBe(true);
    expect("error" in parseKubectl("kubectl run web api --image=nginx")).toBe(true);
  });

  it("parses workload commands", () => {
    const created = parseKubectl("kubectl create deployment web --image=nginx --replicas=3");
    expect("error" in created).toBe(false);
    if (!("error" in created) && created.verb === "create") {
      expect(created).toMatchObject({ name: "web", image: "nginx", replicas: 3 });
    }

    const exposed = parseKubectl("kubectl expose deployment/web --port=80 --type=NodePort");
    expect("error" in exposed).toBe(false);
    if (!("error" in exposed) && exposed.verb === "expose") {
      expect(exposed).toMatchObject({
        serviceName: "web",
        port: 80,
        serviceType: "NodePort",
      });
    }

    const scaled = parseKubectl("kubectl scale deployment/web --replicas=5");
    expect("error" in scaled).toBe(false);
    if (!("error" in scaled) && scaled.verb === "scale") {
      expect(scaled).toMatchObject({ name: "web", replicas: 5 });
    }

    const image = parseKubectl("kubectl set image deployment/web nginx=nginx:1.27");
    expect("error" in image).toBe(false);
    if (!("error" in image) && image.verb === "set") {
      expect(image).toMatchObject({ name: "web", container: "nginx", image: "nginx:1.27" });
    }

    const rollout = parseKubectl("kubectl rollout undo deployment/web");
    expect("error" in rollout).toBe(false);
    if (!("error" in rollout) && rollout.verb === "rollout") {
      expect(rollout).toMatchObject({ action: "undo", name: "web" });
    }
  });

  it("parses exec and Ingress commands", () => {
    const exec = parseKubectl("kubectl exec client -n demo -- nslookup web");
    expect("error" in exec).toBe(false);
    if (!("error" in exec) && exec.verb === "exec") {
      expect(exec).toMatchObject({
        name: "client",
        namespace: "demo",
        command: "nslookup",
        args: ["web"],
      });
    }

    const ingress = parseKubectl(
      "kubectl create ingress web --rule=shop.example.com/=web:80 -n demo --class=nginx",
    );
    expect("error" in ingress).toBe(false);
    if (!("error" in ingress) && ingress.verb === "create") {
      expect(ingress.resource).toBe("ingresses");
      if (ingress.resource === "ingresses") {
        expect(ingress.rule).toEqual({
          host: "shop.example.com",
          path: "/",
          serviceName: "web",
          servicePort: 80,
        });
        expect(ingress.ingressClassName).toBe("nginx");
      }
    }

    expect(
      "error" in parseKubectl("kubectl create ingress web --rule=shop.example.com=web:80"),
    ).toBe(true);
    expect("error" in parseKubectl("kubectl create ingress web --rule=shop.example.com/=80")).toBe(
      true,
    );
    expect("error" in parseKubectl("kubectl exec client nslookup web")).toBe(true);
    expect(
      "error" in
        parseKubectl(
          "kubectl create ingress web --rule=a.example.com/=web:80 --rule=b.example.com/=web:80",
        ),
    ).toBe(true);
  });

  it("parses ConfigMap, Secret, and set env commands", () => {
    const configMap = parseKubectl(
      "kubectl create configmap app-config --from-literal=APP_MODE=production --from-literal=LOG_LEVEL=debug",
    );
    expect("error" in configMap).toBe(false);
    if (!("error" in configMap) && configMap.verb === "create") {
      expect(configMap.resource).toBe("configmaps");
      if (configMap.resource === "configmaps") {
        expect(configMap.data).toEqual({ APP_MODE: "production", LOG_LEVEL: "debug" });
      }
    }

    const secret = parseKubectl(
      "kubectl create secret generic db-secret --from-literal=DB_PASSWORD=s3cr3t",
    );
    expect("error" in secret).toBe(false);
    if (!("error" in secret) && secret.verb === "create") {
      expect(secret.resource).toBe("secrets");
      if (secret.resource === "secrets") {
        expect(secret.name).toBe("db-secret");
        expect(secret.data).toEqual({ DB_PASSWORD: "s3cr3t" });
      }
    }

    const env = parseKubectl("kubectl set env deployment/web --from=configmap/app-config");
    expect("error" in env).toBe(false);
    if (!("error" in env) && env.verb === "set") {
      expect(env).toMatchObject({
        action: "env",
        name: "web",
        fromKind: "ConfigMap",
        fromName: "app-config",
      });
    }

    expect("error" in parseKubectl("kubectl create secret db-secret --from-literal=BAD")).toBe(
      true,
    );
    expect("error" in parseKubectl("kubectl set env deployment/web")).toBe(true);
    expect("error" in parseKubectl("kubectl set env deployment/web --from=literal/thing")).toBe(
      true,
    );
  });

  it("rejects partial numbers, empty assignments, and extra arguments", () => {
    expect(
      "error" in parseKubectl("kubectl create deployment web --image=nginx --replicas=3x"),
    ).toBe(true);
    expect("error" in parseKubectl("kubectl scale deployment web --replicas=2x")).toBe(true);
    expect("error" in parseKubectl("kubectl expose deployment web --port=80x")).toBe(true);
    expect("error" in parseKubectl("kubectl expose deployment web extra --port=80")).toBe(true);
    expect("error" in parseKubectl("kubectl set image deployment/web =nginx")).toBe(true);
    expect("error" in parseKubectl("kubectl create deployment web extra --image=nginx")).toBe(true);
    expect("error" in parseKubectl("kubectl scale deployment web extra --replicas=2")).toBe(true);
    expect("error" in parseKubectl("kubectl set image deployment/web nginx=nginx extra")).toBe(
      true,
    );
    expect("error" in parseKubectl("kubectl rollout undo deployment/web extra")).toBe(true);
    expect("error" in parseKubectl("kubectl scale deployment/web/extra --replicas=2")).toBe(true);
  });
});

describe("engine workloads", () => {
  it("schedules and runs a pod over two ticks", () => {
    const engine = createEngine();

    const created = engine.execute("kubectl run web --image=nginx --labels=app=web");
    expect(created.ok).toBe(true);
    expect(engine.execute("kubectl get pods").output).toContain("Pending");

    engine.step();
    expect(engine.execute("kubectl get pods").output).toContain("Pending");

    engine.step();
    const pods = engine.execute("kubectl get pods").output;
    expect(pods).toContain("Running");
    expect(pods).toContain("web");
  });

  it("deletes a pod", () => {
    const engine = createEngine();
    engine.execute("kubectl run web --image=nginx");

    const deleted = engine.execute("kubectl delete pod web");
    expect(deleted.ok).toBe(true);
    expect(engine.execute("kubectl get pods").output).toContain("No resources found");
  });

  it("reports missing pods", () => {
    const engine = createEngine();
    const result = engine.execute("kubectl describe pod missing");
    expect(result.ok).toBe(false);
    expect(result.output).toContain("NotFound");
  });

  it("rejects a duplicate pod name", () => {
    const engine = createEngine();
    engine.execute("kubectl run web --image=nginx");

    const second = engine.execute("kubectl run web --image=nginx");
    expect(second.ok).toBe(false);
    expect(second.output).toContain("AlreadyExists");
  });

  it("filters pods by label selector", () => {
    const engine = createEngine();
    engine.execute("kubectl run web --image=nginx --labels=app=web");
    engine.execute("kubectl run api --image=nginx --labels=app=api");

    const result = engine.execute("kubectl get pods -l app=web");
    expect(result.output).toContain("web");
    expect(result.output).not.toContain("api");
  });

  it("shows labels and keeps a mistyped label visible", () => {
    const engine = createEngine();
    engine.execute("kubectl run web --image=nginx --labels=app=webb");

    const result = engine.execute("kubectl get pods --show-labels");
    expect(result.output).toContain("LABELS");
    expect(result.output).toContain("app=webb");

    const filtered = engine.execute("kubectl get pods -l app=web");
    expect(filtered.output).toContain("No resources found");
  });

  it("records executed commands", () => {
    const engine = createEngine();
    engine.execute("kubectl get pods");
    engine.execute("kubectl run web --image=nginx");

    expect(engine.commands.map((command) => command.verb)).toEqual(["get", "run"]);
  });

  it("creates a deployment and reconciles replicas", () => {
    const engine = createEngine();

    expect(engine.execute("kubectl create deployment web --image=nginx --replicas=2").ok).toBe(
      true,
    );
    expect(engine.execute("kubectl get deployments").output).toContain("0/2");

    engine.step();
    engine.step();

    const deployments = engine.execute("kubectl get deployments");
    expect(deployments.output).toContain("2/2");
    expect(engine.execute("kubectl get pods -l app=web").output.match(/Running/g)).toHaveLength(2);
    expect(engine.execute("kubectl get replicasets").output).toContain("web-");
  });

  it("scales a deployment", () => {
    const engine = createEngine();
    engine.execute("kubectl create deployment web --image=nginx --replicas=2");
    engine.step();
    engine.step();

    expect(engine.execute("kubectl scale deployment/web --replicas=3").ok).toBe(true);
    engine.step();
    engine.step();

    expect(engine.execute("kubectl get deployments").output).toContain("3/3");
  });

  it("rolls out a new image and rolls back", () => {
    const engine = createEngine();
    engine.execute("kubectl create deployment web --image=nginx --replicas=2");
    engine.step();
    engine.step();

    expect(engine.execute("kubectl set image deployment/web nginx=nginx:1.27").ok).toBe(true);
    engine.step();
    engine.step();
    engine.step();
    engine.step();

    expect(engine.execute("kubectl describe deployment web").output).toContain("nginx:1.27");
    expect(engine.execute("kubectl get deployments").output).toContain("2/2");

    expect(engine.execute("kubectl rollout undo deployment/web").ok).toBe(true);
    engine.step();
    engine.step();
    engine.step();
    engine.step();

    expect(engine.execute("kubectl describe deployment web").output).toContain("Image: nginx");
    expect(engine.execute("kubectl get deployments").output).toContain("2/2");

    expect(engine.execute("kubectl rollout undo deployment/web").ok).toBe(true);
    engine.step();
    engine.step();
    engine.step();
    engine.step();
    expect(engine.execute("kubectl describe deployment web").output).toContain("nginx:1.27");
    expect(engine.execute("kubectl get deployments").output).toContain("2/2");
  });

  it("caps replica counts to keep the simulator responsive", () => {
    const engine = createEngine();
    const result = engine.execute("kubectl create deployment web --image=nginx --replicas=101");
    expect(result.ok).toBe(false);
    expect(result.output).toContain("max 100");
  });

  it("does not record failed commands", () => {
    const engine = createEngine();
    const result = engine.execute("kubectl rollout status deployment/missing");
    expect(result.ok).toBe(false);
    expect(engine.commands).toHaveLength(0);
  });

  it("accepts resource/name and API group forms for get", () => {
    const engine = createEngine();
    engine.execute("kubectl create deployment web --image=nginx");

    expect(engine.execute("kubectl get deployment/web").output).toContain("web");
    expect(engine.execute("kubectl get deployments.apps").output).toContain("web");
    expect(engine.execute("kubectl get deploy/web").output).toContain("web");
  });

  it("shows a clean scale-down state before the next tick", () => {
    const engine = createEngine();
    engine.execute("kubectl create deployment web --image=nginx --replicas=3");
    engine.step();
    engine.step();

    engine.execute("kubectl scale deployment/web --replicas=1");
    expect(engine.execute("kubectl get deployments").output).toContain("0/1");
    expect(engine.execute("kubectl rollout status deployment/web").output).toContain(
      "scale down to finish",
    );

    engine.step();
    engine.step();
    expect(engine.execute("kubectl get deployments").output).toContain("1/1");
  });

  it("copies exposed workload labels onto the Service", () => {
    const engine = createEngine();
    engine.execute("kubectl create deployment web --image=nginx");
    engine.execute("kubectl expose deployment web --port=80 --name=api");
    engine.step();
    engine.step();

    expect(engine.execute("kubectl get services -l app=web").output).toContain("api");
  });

  it("deletes a deployment with its ReplicaSets and Pods", () => {
    const engine = createEngine();
    engine.execute("kubectl create deployment web --image=nginx --replicas=2");
    engine.step();
    engine.step();

    expect(engine.execute("kubectl delete deployment/web").ok).toBe(true);
    expect(engine.execute("kubectl get deployments").output).toContain("No resources found");
    expect(engine.execute("kubectl get pods").output).toContain("No resources found");
    expect(engine.execute("kubectl get replicasets").output).toContain("No resources found");
  });

  it("reports exec failures without recording them", () => {
    const engine = createEngine();
    engine.execute("kubectl run client --image=busybox");

    expect(engine.execute("kubectl exec missing -- nslookup web").ok).toBe(false);

    engine.step();
    expect(engine.execute("kubectl exec client -- getent hosts web").ok).toBe(false);

    engine.step();
    expect(engine.execute("kubectl exec client -- nslookup web").output).toContain("NXDOMAIN");
    expect(engine.execute("kubectl exec client -- whoami").ok).toBe(false);
    expect(engine.execute("kubectl exec client -- getent web").ok).toBe(false);
    expect(engine.execute("kubectl exec client -- getent hosts web extra").ok).toBe(false);
    expect(engine.execute("kubectl exec client -- nslookup web extra").ok).toBe(false);
    expect(engine.commands.some((command) => command.verb === "exec")).toBe(false);
  });

  it("wires ConfigMaps and Secrets into Deployment environments", () => {
    const engine = createEngine();
    engine.execute(
      "kubectl create configmap app-config --from-literal=APP_MODE=production --from-literal=LOG_LEVEL=debug",
    );
    engine.execute("kubectl create deployment web --image=nginx --replicas=1");
    expect(engine.execute("kubectl set env deployment/web --from=configmap/app-config").ok).toBe(
      true,
    );
    engine.step();
    engine.step();

    const web = engine.store.list<KubeDeployment>("Deployment")[0];
    expect(web?.spec.template.containers[0]?.env).toEqual([
      {
        name: "APP_MODE",
        value: "production",
        source: { kind: "ConfigMap", name: "app-config" },
      },
      {
        name: "LOG_LEVEL",
        value: "debug",
        source: { kind: "ConfigMap", name: "app-config" },
      },
    ]);
    expect(engine.execute("kubectl describe deployment web").output).toContain(
      "EnvFrom: ConfigMap/app-config",
    );
    expect(engine.execute("kubectl describe deployment web").output).not.toContain(
      "APP_MODE: production",
    );

    const webPod = engine.store
      .list<Pod>("Pod")
      .find((pod) => pod.metadata.labels.deployment === "web");
    expect(webPod).toBeDefined();
    if (webPod !== undefined) {
      expect(
        engine.execute(`kubectl exec ${webPod.metadata.name} -- printenv APP_MODE`).output,
      ).toBe("production");
    }

    engine.execute("kubectl create secret generic db-secret --from-literal=DB_PASSWORD=s3cr3t");
    engine.execute("kubectl create deployment api --image=nginx");
    expect(engine.execute("kubectl set env deployment/api --from=secret/db-secret").ok).toBe(true);
    expect(engine.execute("kubectl get configmaps").output).toContain("app-config");
    expect(engine.execute("kubectl get secrets").output).toContain("db-secret");
    expect(engine.execute("kubectl describe deployment api").output).not.toContain("s3cr3t");
    expect(engine.execute("kubectl describe deployment api").output).toContain(
      "EnvFrom: Secret/db-secret",
    );
    engine.step();
    engine.step();

    const apiPod = engine.store
      .list<Pod>("Pod")
      .find((pod) => pod.metadata.labels.deployment === "api");
    expect(apiPod?.spec.containers[0]?.env).toEqual([
      {
        name: "DB_PASSWORD",
        value: "s3cr3t",
        source: { kind: "Secret", name: "db-secret" },
      },
    ]);

    engine.execute("kubectl create secret generic unicode --from-literal=GREETING=🔐");
    engine.execute("kubectl create deployment unicode --image=nginx");
    expect(engine.execute("kubectl set env deployment/unicode --from=secret/unicode").ok).toBe(
      true,
    );
    engine.step();
    engine.step();
    const unicodePod = engine.store
      .list<Pod>("Pod")
      .find((pod) => pod.metadata.labels.deployment === "unicode");
    expect(unicodePod?.spec.containers[0]?.env?.[0]?.value).toBe("🔐");
  });

  it("lists applied Secrets without a type or data", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [{ name: "node-1" }],
      files: {
        "secret.yaml": `apiVersion: v1
kind: Secret
metadata:
  name: db-secret
`,
      },
    });

    expect(engine.execute("kubectl apply -f secret.yaml").ok).toBe(true);
    const result = engine.execute("kubectl get secrets --show-labels");
    expect(result.ok).toBe(true);
    expect(result.output).toContain("db-secret");
    expect(result.output).toContain("Opaque");
  });

  it("scales from memory metrics and respects tolerance", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Deployment",
          metadata: { name: "cache" },
          spec: {
            replicas: 2,
            template: {
              labels: { app: "cache" },
              containers: [{ name: "cache", image: "redis" }],
            },
          },
          status: { replicas: 2, readyReplicas: 2, updatedReplicas: 2, availableReplicas: 2 },
        },
        {
          kind: "HorizontalPodAutoscaler",
          metadata: { name: "cache" },
          spec: {
            minReplicas: 1,
            maxReplicas: 8,
            scaleTargetRef: { kind: "Deployment", name: "cache" },
            metrics: [
              {
                type: "Resource",
                resource: {
                  name: "memory",
                  target: { type: "Utilization", averageUtilization: 100 },
                },
              },
            ],
          },
          status: { currentReplicas: 2, desiredReplicas: 1, currentMemoryUtilization: 200 },
        },
        {
          kind: "Deployment",
          metadata: { name: "steady" },
          spec: {
            replicas: 3,
            template: {
              labels: { app: "steady" },
              containers: [{ name: "steady", image: "nginx" }],
            },
          },
          status: { replicas: 3, readyReplicas: 3, updatedReplicas: 3, availableReplicas: 3 },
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
                resource: {
                  name: "cpu",
                  target: { type: "Utilization", averageUtilization: 50 },
                },
              },
            ],
          },
          status: { currentReplicas: 3, desiredReplicas: 1, currentCPUUtilization: 52 },
        },
      ],
    });

    engine.step();
    expect(engine.store.get<KubeDeployment>("Deployment", "cache")?.spec.replicas).toBe(4);
    expect(engine.store.get<KubeDeployment>("Deployment", "steady")?.spec.replicas).toBe(3);
    expect(
      engine.store.get<KubeHorizontalPodAutoscaler>("HorizontalPodAutoscaler", "cache")?.status,
    ).toMatchObject({ desiredReplicas: 4, currentMemoryUtilization: 200 });
    expect(engine.execute("kubectl get hpa cache").output).toContain("memory: 200%/100%");
    expect(engine.execute("kubectl get hpa steady").output).toContain("cpu: 52%/50%");
  });

  it("initializes status for an applied HorizontalPodAutoscaler", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Deployment",
          metadata: { name: "web" },
          spec: {
            replicas: 2,
            template: {
              labels: { app: "web" },
              containers: [
                { name: "web", image: "nginx", resources: { requests: { cpu: "100m" } } },
              ],
            },
          },
          status: { replicas: 2, readyReplicas: 2, updatedReplicas: 2, availableReplicas: 2 },
        },
      ],
      files: {
        "hpa.yaml": `apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: web
spec:
  minReplicas: 2
  maxReplicas: 8
  scaleTargetRef:
    kind: Deployment
    name: web
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 60
`,
      },
    });

    expect(engine.execute("kubectl apply -f hpa.yaml").ok).toBe(true);
    engine.step();
    expect(
      engine.store.get<KubeHorizontalPodAutoscaler>("HorizontalPodAutoscaler", "web")?.status,
    ).toBeDefined();
    expect(engine.execute("kubectl get hpa web").ok).toBe(true);
  });

  it("reconciles one DaemonSet Pod per ready node", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [{ name: "node-2" }],
      objects: [
        {
          kind: "DaemonSet",
          metadata: { name: "agent" },
          spec: {
            template: {
              labels: { app: "agent" },
              containers: [{ name: "agent", image: "busybox" }],
            },
          },
          status: { desiredNumberScheduled: 0, currentNumberScheduled: 0, numberReady: 0 },
        },
      ],
    });

    engine.step();
    engine.step();
    expect(
      engine.store
        .list<Pod>("Pod", "default")
        .map((pod) => pod.metadata.name)
        .sort(),
    ).toEqual(["agent-node-1", "agent-node-2"]);
    expect(engine.store.get<KubeDaemonSet>("DaemonSet", "agent")?.status).toEqual({
      desiredNumberScheduled: 2,
      currentNumberScheduled: 2,
      numberReady: 2,
    });
    expect(engine.execute("kubectl get daemonsets").output).toContain("agent");
  });

  it("reconciles stable StatefulSet ordinals and scale down", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "StatefulSet",
          metadata: { name: "db" },
          spec: {
            replicas: 3,
            serviceName: "db",
            template: {
              labels: { app: "db" },
              containers: [{ name: "db", image: "postgres" }],
            },
          },
          status: { replicas: 0, readyReplicas: 0 },
        },
      ],
    });

    engine.step();
    engine.step();
    expect(
      engine.store
        .list<Pod>("Pod", "default")
        .map((pod) => pod.metadata.name)
        .sort(),
    ).toEqual(["db-0", "db-1", "db-2"]);
    expect(engine.store.get<KubeStatefulSet>("StatefulSet", "db")?.status.replicas).toBe(3);

    const statefulSet = engine.store.get<KubeStatefulSet>("StatefulSet", "db");
    expect(statefulSet).toBeDefined();
    if (statefulSet === undefined) {
      return;
    }
    engine.store.upsert({ ...statefulSet, spec: { ...statefulSet.spec, replicas: 1 } });
    engine.step();
    expect(engine.store.list<Pod>("Pod", "default").map((pod) => pod.metadata.name)).toEqual([
      "db-0",
    ]);
  });

  it("completes Jobs and schedules CronJobs", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Job",
          metadata: { name: "migrate" },
          spec: {
            completions: 2,
            parallelism: 2,
            template: {
              labels: { app: "migrate" },
              containers: [{ name: "migrate", image: "busybox" }],
            },
          },
          status: { active: 0, succeeded: 0, failed: 0 },
        },
        {
          kind: "CronJob",
          metadata: { name: "backup" },
          spec: {
            schedule: "@every 2s",
            jobTemplate: {
              spec: {
                completions: 1,
                parallelism: 1,
                template: {
                  labels: { app: "backup" },
                  containers: [{ name: "backup", image: "busybox" }],
                },
              },
            },
          },
          status: {},
        },
      ],
    });

    engine.step();
    engine.step();
    engine.step();
    expect(engine.store.get<KubeJob>("Job", "migrate")?.status.succeeded).toBe(2);
    expect(engine.execute("kubectl get jobs").output).toContain("2/2");
    expect(engine.execute("kubectl get jobs").output).toContain("Complete");

    const cronJobs = engine.store
      .list<KubeJob>("Job", "default")
      .filter((job) => job.metadata.labels.cronjob === "backup");
    expect(cronJobs).toHaveLength(1);
    expect(engine.store.get<KubeCronJob>("CronJob", "backup")?.status.lastScheduleTick).toBe(2);
    expect(engine.execute("kubectl get cronjobs").output).toContain("@every 2s");
  });

  it("waits for init containers before running a Pod", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "app" },
          spec: {
            nodeName: "node-1",
            initContainers: [{ name: "init", image: "busybox" }],
            containers: [{ name: "app", image: "nginx" }],
          },
          status: { phase: "Pending" },
        },
      ],
    });

    engine.step();
    expect(engine.store.get<Pod>("Pod", "app")?.status.phase).toBe("Pending");
    expect(engine.store.get<Pod>("Pod", "app")?.status.message).toContain("Init:0/1");
    engine.step();
    expect(engine.store.get<Pod>("Pod", "app")?.status.phase).toBe("Running");
  });

  it("reports PodDisruptionBudget allowed disruptions", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "web-1", labels: { app: "web" } },
          spec: { nodeName: "node-1", containers: [{ name: "web", image: "nginx" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.41",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Pod",
          metadata: { name: "web-2", labels: { app: "web" } },
          spec: { nodeName: "node-1", containers: [{ name: "web", image: "nginx" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.42",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Pod",
          metadata: { name: "web-3", labels: { app: "web" } },
          spec: { nodeName: "node-1", containers: [{ name: "web", image: "nginx" }] },
          status: { phase: "Succeeded" },
        },
        {
          kind: "PodDisruptionBudget",
          metadata: { name: "web" },
          spec: { minAvailable: 2, selector: { app: "web" } },
          status: { currentHealthy: 0, desiredHealthy: 0, disruptionsAllowed: 0 },
        },
      ],
    });

    engine.step();
    expect(engine.store.get<KubePodDisruptionBudget>("PodDisruptionBudget", "web")?.status).toEqual(
      { currentHealthy: 2, desiredHealthy: 2, disruptionsAllowed: 0 },
    );
    expect(engine.execute("kubectl get pdb").output).toContain("web");
  });

  it("reports rollout status", () => {
    const engine = createEngine();
    engine.execute("kubectl create deployment web --image=nginx");
    engine.step();
    engine.step();

    expect(engine.execute("kubectl rollout status deployment/web").output).toContain(
      "successfully rolled out",
    );
  });

  it("describes ConfigMaps and Secrets", () => {
    const engine = createEngine();
    expect(engine.execute("kubectl create configmap app-cfg --from-literal=mode=prod").ok).toBe(
      true,
    );
    expect(
      engine.execute("kubectl create secret generic app-sec --from-literal=token=s3cr3t").ok,
    ).toBe(true);

    expect(engine.execute("kubectl describe configmap app-cfg").output).toMatch(/Name:\s+app-cfg/);
    expect(engine.execute("kubectl describe secret app-sec").output).toMatch(/Name:\s+app-sec/);
  });

  it("undoes a rollout even before the new ReplicaSet is created on tick", () => {
    const engine = createEngine();
    engine.execute("kubectl create deployment web --image=nginx:1.25");
    engine.step();
    engine.step();

    expect(engine.execute("kubectl set image deployment/web nginx=nginx:bad").ok).toBe(true);
    const undo = engine.execute("kubectl rollout undo deployment/web");
    expect(undo.ok).toBe(true);
    expect(
      engine.store.get<KubeDeployment>("Deployment", "web")?.spec.template.containers[0]?.image,
    ).toBe("nginx:1.25");
  });

  it("resolves envFrom ConfigMap and Secret entries in kubectl exec env/printenv", () => {
    const engine = createEngine();
    engine.execute("kubectl create configmap cfg --from-literal=APP_ENV=staging");
    engine.execute("kubectl create secret generic sec --from-literal=API_KEY=topsecret");
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "app" },
          spec: {
            nodeName: "node-1",
            containers: [
              {
                name: "app",
                image: "nginx",
                envFrom: [
                  { kind: "ConfigMap", name: "cfg" },
                  { kind: "Secret", name: "sec" },
                ],
                env: [{ name: "APP_ENV", value: "override" }],
              },
            ],
          },
          status: { phase: "Running", conditions: [{ type: "Ready", status: "True" }] },
        },
      ],
    });

    const envOut = engine.execute("kubectl exec app -- env");
    expect(envOut.ok).toBe(true);
    expect(envOut.output).toContain("API_KEY=topsecret");
    expect(envOut.output).toContain("APP_ENV=override");
    expect(engine.execute("kubectl exec app -- printenv API_KEY").output).toBe("topsecret");
  });

  it("supports --dry-run=client -o yaml without mutating the store", () => {
    const engine = createEngine();
    const dryPod = engine.execute("kubectl run web --image=nginx --dry-run=client -o yaml");
    expect(dryPod.ok).toBe(true);
    expect(dryPod.output).toContain("kind: Pod");
    expect(dryPod.output).toContain("image: nginx");
    expect(engine.store.get<Pod>("Pod", "web")).toBeUndefined();

    const dryDeploy = engine.execute(
      "kubectl create deployment api --image=nginx --replicas=3 --dry-run=client -o yaml",
    );
    expect(dryDeploy.ok).toBe(true);
    expect(dryDeploy.output).toContain("kind: Deployment");
    expect(dryDeploy.output).toContain("replicas: 3");
    expect(engine.store.get<KubeDeployment>("Deployment", "api")).toBeUndefined();

    const badDryRun = engine.execute("kubectl run web --image=nginx --dry-run=server -o yaml");
    expect(badDryRun.ok).toBe(false);
  });

  it("stages live YAML via kubectl edit and applies JSON and strategic patches", () => {
    const engine = createEngine();
    expect(engine.execute("kubectl create deployment web --image=nginx:1.25 --replicas=2").ok).toBe(
      true,
    );

    const edited = engine.execute("kubectl edit deployment/web");
    expect(edited.ok).toBe(true);
    expect(edited.editTarget?.filename).toBe("deployment-web.yaml");
    expect(engine.readFile("deployment-web.yaml")).toContain("image: nginx:1.25");
    expect(engine.execute("kubectl edit pod/missing").ok).toBe(false);

    const jsonPatched = engine.execute(
      `kubectl patch deployment web --type=json -p '[{"op":"replace","path":"/spec/template/containers/0/image","value":"nginx:1.27"}]'`,
    );
    expect(jsonPatched.ok).toBe(true);
    expect(
      engine.store.get<KubeDeployment>("Deployment", "web")?.spec.template.containers[0]?.image,
    ).toBe("nginx:1.27");

    const mergePatched = engine.execute(
      `kubectl patch deployment/web -p '{"spec":{"replicas":4}}'`,
    );
    expect(mergePatched.ok).toBe(true);
    expect(engine.store.get<KubeDeployment>("Deployment", "web")?.spec.replicas).toBe(4);

    expect(engine.execute("kubectl patch deployment web --type=json -p 'not-json'").ok).toBe(false);
  });

  it("creates a one-off Job from a CronJob via --from=cronjob", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "CronJob",
          metadata: { name: "nightly" },
          spec: {
            schedule: "0 2 * * *",
            jobTemplate: {
              spec: {
                completions: 1,
                parallelism: 1,
                template: {
                  labels: { job: "nightly" },
                  containers: [{ name: "backup", image: "busybox" }],
                },
              },
            },
          },
          status: {},
        },
      ],
    });

    expect(engine.execute("kubectl create job manual-run --from=cronjob/nightly").ok).toBe(true);
    expect(engine.execute("kubectl create job bad --from=cronjob/missing").ok).toBe(false);
    engine.step();
    engine.step();
    engine.step();
    expect(engine.execute("kubectl get job manual-run").output).toContain("1/1");
  });

  it("blocks prototype pollution, identity mutation, and invalid indices in kubectl patch and preserves Node status on edit/apply", () => {
    const engine = createEngine();
    expect(engine.execute("kubectl run web --image=nginx --labels=app=web,old=1").ok).toBe(true);

    // Reject __proto__ pollution and empty array indices
    expect(
      engine.execute(
        `kubectl patch pod web --type=json -p '[{"op":"add","path":"/__proto__/polluted","value":true}]'`,
      ).ok,
    ).toBe(false);
    expect(
      engine.execute(
        `kubectl patch pod web --type=json -p '[{"op":"remove","path":"/spec/containers/"}]'`,
      ).ok,
    ).toBe(false);
    expect(
      engine.execute(
        `kubectl patch pod web --type=json -p '[{"op":"replace","path":"/metadata/name","value":"other"}]'`,
      ).ok,
    ).toBe(false);

    // RFC 7396 null deletion removes label key
    expect(
      engine.execute(`kubectl patch pod web -p '{"metadata":{"labels":{"old":null}}}'`).ok,
    ).toBe(true);
    expect(engine.store.get<Pod>("Pod", "web")?.metadata.labels.old).toBeUndefined();

    // Edit + re-apply a Node without crashing on tick
    const editedNode = engine.execute("kubectl edit node/node-1");
    expect(editedNode.ok).toBe(true);
    expect(engine.execute("kubectl apply -f node-node-1.yaml").ok).toBe(true);
    engine.step();
    expect(engine.execute("kubectl get nodes").output).toContain("Ready");

    // SimEngine.inspect rejects mutating commands
    expect(engine.inspect("kubectl delete pod web").ok).toBe(false);
    expect(engine.store.get<Pod>("Pod", "web")).toBeDefined();
  });

  it("rejects malformed YAML, defaults Deployment replicas, forwards template serviceAccountName/volumes, handles escaped quotes, and filters get -l", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      files: {
        "broken.yaml": "apiVersion: v1\nkind: Pod\nmetadata:\n  name: [unclosed\n",
        "deploy.yaml": `apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
spec:
  selector:
    matchLabels:
      app: api
  template:
    metadata:
      labels:
        app: api
    spec:
      serviceAccountName: api-sa
      volumes:
        - name: cfg
          configMap:
            name: app-cfg
      containers:
        - name: api
          image: nginx
`,
      },
    });

    // Rejects malformed YAML instead of silently applying
    const badYaml = engine.execute("kubectl apply -f broken.yaml");
    expect(badYaml.ok).toBe(false);
    expect(badYaml.output).toContain("failed to parse broken.yaml");

    // Defaults Deployment spec.replicas to 1 and forwards serviceAccountName + volumes
    expect(engine.execute("kubectl apply -f deploy.yaml").ok).toBe(true);
    engine.step();
    engine.step();
    const pods = engine.store.list<Pod>("Pod", "default");
    expect(pods).toHaveLength(1);
    expect(pods[0]?.spec.serviceAccountName).toBe("api-sa");
    expect(pods[0]?.spec.volumes?.[0]?.name).toBe("cfg");

    // Escaped quotes inside double-quoted JSON patch + unclosed quote error
    expect(engine.execute('kubectl patch deploy api -p "{\\"spec\\":{\\"replicas\\":2}}"').ok).toBe(
      true,
    );
    expect(engine.execute('kubectl get pods -l "app=api').ok).toBe(false);

    // Label selector filtering on namespaces and empty cluster-scoped message
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Namespace",
          metadata: { name: "prod-ns", labels: { env: "prod" } },
          status: { phase: "Active" },
        },
        {
          kind: "Namespace",
          metadata: { name: "dev-ns", labels: { env: "dev" } },
          status: { phase: "Active" },
        },
      ],
    });
    const matchingNs = engine.execute("kubectl get namespaces -l env=prod");
    expect(matchingNs.output).toContain("prod-ns");
    expect(matchingNs.output).not.toContain("dev-ns");
    expect(engine.execute("kubectl get namespaces -l env=missing").output).toBe(
      "No resources found.",
    );
  });

  it("handles followLogs recording, endpoints -o yaml, patch labels guard, seeded defaults, empty kustomization, and empty = flags", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      files: {
        "empty-k/kustomization.yaml": "# comments only\n",
        "bad-items.yaml": "apiVersion: v1\nkind: List\nitems: not-an-array\n",
      },
      objects: [
        {
          kind: "Namespace",
          metadata: { name: "team-a", namespace: "default" },
        },
        {
          kind: "Deployment",
          metadata: { name: "no-status" },
          spec: {
            template: {
              labels: { app: "no-status" },
              containers: [{ name: "web", image: "nginx" }],
            },
          },
        },
        {
          kind: "Pod",
          metadata: { name: "logger", labels: { app: "logger" } },
          spec: { nodeName: "node-1", containers: [{ name: "app", image: "nginx" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.99",
            conditions: [{ type: "Ready", status: "True" }],
          },
          logs: ["boot ok"],
        },
        {
          kind: "Service",
          metadata: { name: "logger" },
          spec: {
            type: "ClusterIP",
            selector: { app: "logger" },
            ports: [{ port: 80, targetPort: 80 }],
          },
        },
        {
          kind: "Role",
          metadata: { name: "empty-role" },
        },
        {
          kind: "RoleBinding",
          metadata: { name: "empty-binding" },
          roleRef: { kind: "Role", name: "empty-role" },
        },
      ],
    });

    // Cluster-scoped Namespace ignores metadata.namespace and Deployment has default status before tick
    expect(engine.execute("kubectl get namespace team-a").ok).toBe(true);
    expect(engine.execute("kubectl get deployments").output).toContain("no-status");

    // followLogs records command for checkpoints
    const streamed: string[] = [];
    const stop = engine.followLogs("kubectl logs -f logger", (line) => streamed.push(line));
    expect(stop).toBeDefined();
    stop?.();
    expect(streamed).toEqual(["boot ok"]);
    expect(engine.commands.some((cmd) => cmd.verb === "logs" && cmd.name === "logger")).toBe(true);

    // get endpoints -o yaml and unknown resource -o yaml
    const epYaml = engine.execute("kubectl get endpoints logger -o yaml");
    expect(epYaml.ok).toBe(true);
    expect(epYaml.output).toContain("kind: Endpoints");
    expect(epYaml.output).toContain("10.244.0.99");
    expect(engine.execute("kubectl get nonexistent -o yaml").ok).toBe(false);

    // patch removing metadata.labels normalizes to {} and rejects non-object labels
    expect(engine.execute(`kubectl patch pod logger -p '{"metadata":{"labels":null}}'`).ok).toBe(
      true,
    );
    expect(engine.store.get<Pod>("Pod", "logger")?.metadata.labels).toEqual({});
    expect(engine.execute(`kubectl patch pod logger -p '{"metadata":{"labels":"bad"}}'`).ok).toBe(
      false,
    );

    // Empty kustomization and non-array items do not throw
    expect(engine.execute("kubectl apply -k empty-k").ok).toBe(false);
    expect(engine.execute("kubectl apply -f bad-items.yaml").ok).toBe(false);

    // Empty = flag values are rejected
    expect(engine.execute("kubectl logs -n= logger").ok).toBe(false);
    expect(engine.execute("kubectl apply -f=").ok).toBe(false);

    // auth can-i tolerates RBAC objects without subjects/rules
    expect(engine.execute("kubectl auth can-i get pods --as=alice").output).toBe("no");
  });
});
