import { describe, expect, it } from "vitest";

import {
  type KubeDeployment,
  type KubeService,
  type KubeWidget,
  type Pod,
  SimEngine,
} from "./index";

function createEngine(): SimEngine {
  const engine = new SimEngine({ intervalMs: 1000 });
  engine.seed({ nodes: [{ name: "node-1" }] });
  return engine;
}

describe("engine toolchain and apply", () => {
  it("renders Kustomize patches, applies Helm charts, syncs Argo, and reconciles Widgets", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      files: {
        "base/deployment.yaml": `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 1
  template:
    labels:
      app: web
    containers:
      - name: web
        image: nginx
`,
        "base/kustomization.yaml": `resources:
  - deployment.yaml
patchesStrategicMerge:
  - patch.yaml
`,
        "base/patch.yaml": `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 3
`,
        "charts/web.yaml": `apiVersion: apps/v1
kind: Deployment
metadata:
  name: chart-web
spec:
  replicas: 1
  template:
    labels:
      app: chart-web
    containers:
      - name: web
        image: nginx
`,
      },
      objects: [
        {
          kind: "Application",
          metadata: { name: "web" },
          source: { repoURL: "https://example.com/repo", path: "charts/web.yaml" },
          destination: { namespace: "default" },
          syncStatus: "OutOfSync",
          healthStatus: "Degraded",
        },
        {
          kind: "Widget",
          metadata: { name: "demo" },
          spec: { size: 2, color: "green" },
          status: { phase: "Ready" },
        },
      ],
    });

    expect(engine.execute("kubectl kustomize base").output).toContain("replicas: 3");
    expect(engine.execute("helm install web charts/web.yaml").ok).toBe(true);
    expect(engine.execute("kubectl get deployment chart-web").ok).toBe(true);
    expect(engine.execute("argocd app sync web").ok).toBe(true);
    engine.step();
    engine.step();
    expect(engine.execute("kubectl get deployment chart-web").output).toContain("1/1");
    expect(engine.execute("kubectl get configmap demo-config").ok).toBe(true);
    const widget = engine.store.get<KubeWidget>("Widget", "demo");
    expect(widget).toBeDefined();
    if (widget !== undefined) {
      engine.store.upsert({ ...widget, spec: { ...widget.spec, color: "blue" } });
      engine.step();
      expect(engine.execute("kubectl get configmap demo-config -o yaml").output).toContain(
        "color: blue",
      );
    }
  });

  it("applies comma-separated files and directory manifests", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      files: {
        "a.yaml": `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 1
  template:
    labels:
      app: web
    containers:
      - name: nginx
        image: nginx
`,
        "manifests/b.yaml": `apiVersion: v1
kind: ConfigMap
metadata:
  name: settings
data:
  mode: prod
`,
        "manifests/c.yaml": `apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector:
    app: web
  ports:
    - port: 80
      targetPort: 80
`,
      },
    });

    expect(engine.execute("kubectl apply -f a.yaml,manifests").ok).toBe(true);
    expect(engine.store.get<KubeDeployment>("Deployment", "web")).toBeDefined();
    expect(engine.execute("kubectl get configmap settings").ok).toBe(true);
    expect(engine.execute("kubectl get service web").ok).toBe(true);
  });

  it("applies manifests from seeded files and Kustomize paths", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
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
      - name: nginx
        image: nginx
`,
        "overlays/prod": `apiVersion: apps/v1
kind: Deployment
metadata:
  name: prod-web
spec:
  replicas: 1
  template:
    labels:
      app: prod-web
    containers:
      - name: nginx
        image: nginx:1.27
`,
      },
    });

    expect(engine.execute("kubectl apply -f deployment.yaml").ok).toBe(true);
    expect(engine.store.get<KubeDeployment>("Deployment", "web")?.spec.replicas).toBe(2);
    engine.step();
    expect(engine.store.list<Pod>("Pod", "default")).toHaveLength(2);

    expect(engine.execute("kubectl apply -k overlays/prod").ok).toBe(true);
    expect(engine.store.get<KubeDeployment>("Deployment", "prod-web")?.spec.replicas).toBe(1);
    expect(engine.execute("kubectl describe deployment prod-web").output).toContain("nginx:1.27");
  });

  it("normalizes standard envFrom references on apply", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      files: {
        "deployment.yaml": `apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
spec:
  replicas: 1
  template:
    labels:
      app: api
    containers:
      - name: api
        image: nginx
        envFrom:
          - configMapRef:
              name: app-config
`,
      },
    });

    expect(engine.execute("kubectl apply -f deployment.yaml").ok).toBe(true);
    expect(
      engine.store.get<KubeDeployment>("Deployment", "api")?.spec.template.containers[0]?.envFrom,
    ).toEqual([{ kind: "ConfigMap", name: "app-config" }]);
  });

  it("normalizes standard Deployment pod templates on apply", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      files: {
        "deployment.yaml": `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 1
  template:
    metadata:
      labels:
        app: web
    spec:
      containers:
        - name: web
          image: nginx
`,
      },
    });

    expect(engine.execute("kubectl apply -f deployment.yaml").ok).toBe(true);
    const deployment = engine.store.get<KubeDeployment>("Deployment", "web");
    expect(deployment?.spec.template.labels.app).toBe("web");
    expect(deployment?.spec.template.containers[0]?.image).toBe("nginx");
    engine.step();
    expect(engine.store.list<Pod>("Pod", "default")).toHaveLength(1);
  });

  it("lists, reads, and writes virtual manifest files without mutating scenario input", () => {
    const scenarioFiles = {
      "web.yaml":
        "apiVersion: v1\nkind: Pod\nmetadata:\n  name: web\nspec:\n  containers:\n    - name: web\n      image: nginx\n",
    };
    const engine = new SimEngine();
    engine.seed({ nodes: [{ name: "node-1" }], files: scenarioFiles });

    expect(engine.listFiles()).toEqual(["web.yaml"]);
    expect(engine.readFile("web.yaml")).toContain("image: nginx");

    engine.writeFile(
      "web.yaml",
      "apiVersion: v1\nkind: Pod\nmetadata:\n  name: web\nspec:\n  containers:\n    - name: web\n      image: nginx:1.27\n",
    );
    engine.writeFile(
      "extra.yaml",
      "apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: app-cfg\ndata:\n  mode: sandbox\n",
    );

    expect(engine.listFiles()).toEqual(["extra.yaml", "web.yaml"]);
    expect(scenarioFiles["web.yaml"]).toContain("image: nginx\n");
    expect("extra.yaml" in scenarioFiles).toBe(false);

    expect(engine.execute("kubectl apply -f web.yaml").ok).toBe(true);
    expect(engine.execute("kubectl apply -f extra.yaml").ok).toBe(true);
    expect(engine.store.get<Pod>("Pod", "web")?.spec.containers[0]?.image).toBe("nginx:1.27");
  });

  it("supersedes prior Helm revisions on rollback and rejects malformed Kustomize YAML", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      files: {
        "charts/v1.yaml":
          "apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: app\ndata:\n  ver: v1\n",
        "charts/v2.yaml":
          "apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: app\ndata:\n  ver: v2\n",
        "broken/kustomization.yaml": "resources:\n  - [unclosed\n",
      },
    });

    expect(engine.execute("helm install rel charts/v1.yaml").ok).toBe(true);
    expect(engine.execute("helm upgrade rel charts/v2.yaml").ok).toBe(true);
    expect(engine.execute("helm rollback rel 1").ok).toBe(true);

    const history = engine.execute("helm history rel").output;
    expect(history).toMatch(/2\s+superseded/);
    expect(history).toMatch(/3\s+deployed/);

    const badKustomize = engine.execute("kubectl kustomize broken");
    expect(badKustomize.ok).toBe(false);
  });

  it("preserves Service clusterIP and merges Secret stringData on re-apply", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      files: {
        "svc.yaml":
          "apiVersion: v1\nkind: Service\nmetadata:\n  name: api\nspec:\n  selector:\n    app: api\n  ports:\n    - port: 80\n      targetPort: 80\n",
        "sec.yaml":
          "apiVersion: v1\nkind: Secret\nmetadata:\n  name: creds\ndata:\n  existing: YWxwaGE=\nstringData:\n  added: beta\n",
      },
    });

    expect(engine.execute("kubectl apply -f svc.yaml").ok).toBe(true);
    const firstIp = engine.store.get<KubeService>("Service", "api")?.spec.clusterIP;
    expect(firstIp).toBeDefined();
    expect(engine.execute("kubectl apply -f svc.yaml").ok).toBe(true);
    expect(engine.store.get<KubeService>("Service", "api")?.spec.clusterIP).toBe(firstIp);

    expect(engine.execute("kubectl apply -f sec.yaml").ok).toBe(true);
    const secYaml = engine.execute("kubectl get secret creds -o yaml").output;
    expect(secYaml).toContain("existing: YWxwaGE=");
    expect(secYaml).toContain("added: YmV0YQ==");
  });
});
