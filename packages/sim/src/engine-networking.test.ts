import { describe, expect, it } from "vitest";

import { type KubeNetworkPolicy, type Pod, SimEngine } from "./index";

function createEngine(): SimEngine {
  const engine = new SimEngine({ intervalMs: 1000 });
  engine.seed({ nodes: [{ name: "node-1" }] });
  return engine;
}

describe("engine networking", () => {
  it("exposes a deployment and reports endpoints on the target port", () => {
    const engine = createEngine();
    engine.execute("kubectl create deployment web --image=nginx --replicas=2");
    engine.step();
    engine.step();

    expect(engine.execute("kubectl expose deployment web --port=80 --target-port=8080").ok).toBe(
      true,
    );
    const service = engine.execute("kubectl get services -l app=web");
    expect(service.output).toContain("web");
    expect(service.output).toContain("ClusterIP");

    expect(engine.execute("kubectl get replicasets -l deployment=web").output).toContain("web-");
    const endpoints = engine.execute("kubectl get endpoints web");
    expect(endpoints.output).toContain("10.244.0.");
    expect(endpoints.output).toContain(":8080");
  });

  it("exposes a standalone pod and deletes the Service", () => {
    const engine = createEngine();
    engine.execute("kubectl run web --image=nginx");
    engine.step();
    engine.step();

    expect(engine.execute("kubectl expose pod web --port=8080").ok).toBe(true);
    expect(engine.execute("kubectl get endpoints web").output).toContain(":8080");
    expect(engine.execute("kubectl delete service web").ok).toBe(true);
    expect(engine.execute("kubectl get services").output).toContain("No resources found");
  });

  it("resolves Service DNS through exec", () => {
    const engine = createEngine();
    engine.execute("kubectl create deployment web --image=nginx --replicas=2 -n demo");
    engine.execute("kubectl expose deployment web --port=80 -n demo");
    engine.execute("kubectl run client --image=busybox -n demo");
    engine.step();
    engine.step();

    const nslookup = engine.execute("kubectl exec client -n demo -- nslookup web");
    expect(nslookup.ok).toBe(true);
    expect(nslookup.output).toContain("web.demo.svc.cluster.local");
    expect(nslookup.output).toContain("10.96.0.");

    const getent = engine.execute("kubectl exec client -n demo -- getent hosts web.demo");
    expect(getent.ok).toBe(true);
    expect(getent.output).toContain("web.demo.svc.cluster.local");
  });

  it("routes HTTP requests through Ingress to Service endpoints", () => {
    const engine = createEngine();
    engine.execute("kubectl create deployment web --image=nginx --replicas=2 -n demo");
    engine.execute("kubectl expose deployment web --port=80 -n demo");
    engine.execute("kubectl run client --image=busybox -n demo");
    engine.step();
    engine.step();

    expect(
      engine.execute(
        "kubectl create ingress web --rule=shop.example.com/=web:80 -n demo --class=nginx",
      ).ok,
    ).toBe(true);
    expect(engine.execute("kubectl get ingresses -n demo").output).toContain("shop.example.com");
    expect(engine.execute("kubectl describe ingress web -n demo").output).toContain(
      "Backend: web:80",
    );

    const curl = engine.execute(
      'kubectl exec client -n demo -- curl -H "Host: shop.example.com" http://shop.example.com/',
    );
    expect(curl.ok).toBe(true);
    expect(curl.output).toContain("HTTP/1.1 200 OK");
    expect(curl.output).toContain("web -> web-");

    expect(engine.execute("kubectl delete ingress web -n demo").ok).toBe(true);
    expect(engine.execute("kubectl get ingresses -n demo").output).toContain("No resources found");
  });

  it("enforces Ingress path boundaries and backend ports", () => {
    const engine = createEngine();
    engine.execute("kubectl create deployment web --image=nginx --replicas=1 -n demo");
    engine.execute("kubectl expose deployment web --port=80 -n demo");
    engine.execute("kubectl run client --image=busybox -n demo");
    engine.step();
    engine.step();
    engine.execute("kubectl create ingress api --rule=shop.example.com/api=web:80 -n demo");

    expect(
      engine.execute(
        'kubectl exec client -n demo -- curl -H "Host: shop.example.com" http://shop.example.com/api/users',
      ).ok,
    ).toBe(true);
    expect(
      engine.execute(
        'kubectl exec client -n demo -- curl -H "Host: shop.example.com" http://shop.example.com/apifoo',
      ).output,
    ).toContain("404");

    engine.execute("kubectl delete ingress api -n demo");
    engine.execute("kubectl create ingress web --rule=shop.example.com/=web:81 -n demo");
    expect(
      engine.execute(
        'kubectl exec client -n demo -- curl -H "Host: shop.example.com" http://shop.example.com/',
      ).output,
    ).toContain("503");
  });

  it("enforces default-deny NetworkPolicy for Service requests", () => {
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
            podIP: "10.244.0.60",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Pod",
          metadata: { name: "client", labels: { app: "client" } },
          spec: { nodeName: "node-1", containers: [{ name: "client", image: "busybox" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.61",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Service",
          metadata: { name: "web" },
          spec: {
            type: "ClusterIP",
            selector: { app: "web" },
            ports: [{ port: 80, targetPort: 80 }],
            clusterIP: "10.96.0.60",
          },
        },
        {
          kind: "NetworkPolicy",
          metadata: { name: "deny-all" },
          spec: { podSelector: {}, policyTypes: ["Ingress"], ingress: [], egress: [] },
        },
      ],
    });

    const result = engine.execute("kubectl exec client -- curl http://web");
    expect(result.output).toContain("403");
    expect(result.output).toContain("NetworkPolicy");
  });

  it("routes TLS Ingress and projects ServiceAccount files", () => {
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
            podIP: "10.244.0.80",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Pod",
          metadata: { name: "client" },
          spec: {
            nodeName: "node-1",
            serviceAccountName: "bot",
            containers: [{ name: "client", image: "busybox" }],
          },
          status: {
            phase: "Running",
            podIP: "10.244.0.81",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Service",
          metadata: { name: "web" },
          spec: {
            type: "ClusterIP",
            selector: { app: "web" },
            ports: [{ port: 80, targetPort: 80 }],
            clusterIP: "10.96.0.80",
          },
        },
        {
          kind: "Ingress",
          metadata: { name: "web" },
          spec: {
            rules: [{ host: "shop.example.com", path: "/", serviceName: "web", servicePort: 80 }],
            tls: [{ hosts: ["shop.example.com"], secretName: "shop-tls" }],
          },
        },
      ],
    });
    expect(engine.execute("kubectl exec client -- curl https://shop.example.com").output).toContain(
      "200",
    );
    expect(
      engine.execute(
        "kubectl exec client -- cat /var/run/secrets/kubernetes.io/serviceaccount/token",
      ).output,
    ).toContain("kubelab-token.default.bot");
  });

  it("allows only matching NetworkPolicy peers and enforces egress", () => {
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
          },
        },
        {
          kind: "Pod",
          metadata: { name: "client", labels: { app: "client" } },
          spec: { nodeName: "node-1", containers: [{ name: "client", image: "busybox" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.11",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Pod",
          metadata: { name: "intruder", labels: { app: "intruder" } },
          spec: { nodeName: "node-1", containers: [{ name: "intruder", image: "busybox" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.12",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Service",
          metadata: { name: "web" },
          spec: {
            type: "ClusterIP",
            selector: { app: "web" },
            ports: [{ port: 80, targetPort: 80 }],
            clusterIP: "10.96.0.10",
          },
        },
        {
          kind: "NetworkPolicy",
          metadata: { name: "allow-client" },
          spec: {
            podSelector: { app: "web" },
            policyTypes: ["Ingress"],
            ingress: [{ from: [{ podSelector: { app: "client" } }] }],
          },
        },
        {
          kind: "NetworkPolicy",
          metadata: { name: "client-egress" },
          spec: {
            podSelector: { app: "client" },
            policyTypes: ["Egress"],
            egress: [{ to: [{ podSelector: { app: "web" } }] }],
          },
        },
      ],
    });

    expect(engine.execute("kubectl exec client -- curl http://web").output).toContain("200");
    expect(engine.execute("kubectl exec intruder -- curl http://web").output).toContain("403");
  });

  it("enforces NetworkPolicy port rules", () => {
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
            podIP: "10.244.0.20",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Pod",
          metadata: { name: "client", labels: { app: "client" } },
          spec: { nodeName: "node-1", containers: [{ name: "client", image: "busybox" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.21",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Service",
          metadata: { name: "web" },
          spec: {
            type: "ClusterIP",
            selector: { app: "web" },
            ports: [{ port: 80, targetPort: 8080 }],
            clusterIP: "10.96.0.20",
          },
        },
        {
          kind: "NetworkPolicy",
          metadata: { name: "allow-web" },
          spec: {
            podSelector: { app: "web" },
            policyTypes: ["Ingress"],
            ingress: [{ from: [{ podSelector: { app: "client" } }], ports: [{ port: 8080 }] }],
          },
        },
      ],
    });

    expect(engine.execute("kubectl exec client -- curl http://web").output).toContain("403");

    const policy = engine.store.get<KubeNetworkPolicy>("NetworkPolicy", "allow-web");
    expect(policy).toBeDefined();
    if (policy !== undefined) {
      engine.store.upsert({
        ...policy,
        spec: {
          ...policy.spec,
          ingress: [{ from: [{ podSelector: { app: "client" } }], ports: [{ port: 80 }] }],
        },
      });
    }

    expect(engine.execute("kubectl exec client -- curl http://web").output).toContain("200");
  });

  it("resolves headless Services to Pod IPs and renders NodePorts", () => {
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
            podIP: "10.244.0.30",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Pod",
          metadata: { name: "client", labels: { app: "client" } },
          spec: { nodeName: "node-1", containers: [{ name: "client", image: "busybox" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.31",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Service",
          metadata: { name: "headless" },
          spec: {
            type: "ClusterIP",
            selector: { app: "web" },
            ports: [{ port: 80, targetPort: 8080 }],
            clusterIP: "None",
          },
        },
      ],
    });

    expect(engine.execute("kubectl exec client -- getent hosts headless").output).toContain(
      "10.244.0.30",
    );
    expect(engine.execute("kubectl get service headless").output).toContain("<none>");

    engine.execute("kubectl create deployment api --image=nginx");
    expect(engine.execute("kubectl expose deployment api --port=80 --type=NodePort").ok).toBe(true);
    expect(engine.execute("kubectl get services api").output).toMatch(/80:3000\d/);
  });

  it("normalizes standard Ingress manifests on apply", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      files: {
        "ingress.yaml": `apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: shop
spec:
  rules:
    - host: shop.example.com
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: web
                port:
                  number: 80
`,
      },
    });

    expect(engine.execute("kubectl apply -f ingress.yaml").ok).toBe(true);
    const listed = engine.execute("kubectl get ingress shop");
    expect(listed.output).toContain("shop.example.com");
    expect(listed.output).toContain("80");
  });

  it("enforces NetworkPolicy egress port 53 rules on DNS lookups", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "client", labels: { app: "client" } },
          spec: { nodeName: "node-1", containers: [{ name: "client", image: "busybox" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.10",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Service",
          metadata: { name: "web" },
          spec: {
            type: "ClusterIP",
            selector: { app: "web" },
            ports: [{ port: 80, targetPort: 80 }],
            clusterIP: "10.96.0.25",
          },
        },
        {
          kind: "NetworkPolicy",
          metadata: { name: "deny-all-egress" },
          spec: {
            podSelector: { app: "client" },
            policyTypes: ["Egress"],
            egress: [],
          },
        },
      ],
    });

    const denied = engine.execute("kubectl exec client -- nslookup web");
    expect(denied.ok).toBe(false);
    expect(denied.output).toContain("port 53");

    engine.seed({
      nodes: [],
      objects: [
        {
          kind: "NetworkPolicy",
          metadata: { name: "allow-dns-egress" },
          spec: {
            podSelector: { app: "client" },
            policyTypes: ["Egress"],
            egress: [{ ports: [{ port: 53, protocol: "UDP" }] }],
          },
        },
      ],
    });

    const allowed = engine.execute("kubectl exec client -- nslookup web");
    expect(allowed.ok).toBe(true);
    expect(allowed.output).toContain("10.96.0.25");

    const shortDig = engine.execute("kubectl exec client -- dig +short web");
    expect(shortDig.ok).toBe(true);
    expect(shortDig.output.trim()).toBe("10.96.0.25");
  });

  it("defaults NetworkPolicy with omitted policyTypes to Ingress default-deny", () => {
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
            podIP: "10.244.0.70",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Pod",
          metadata: { name: "client", labels: { app: "client" } },
          spec: { nodeName: "node-1", containers: [{ name: "client", image: "busybox" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.71",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Service",
          metadata: { name: "web" },
          spec: {
            type: "ClusterIP",
            selector: { app: "web" },
            ports: [{ port: 80, targetPort: 80 }],
            clusterIP: "10.96.0.70",
          },
        },
        {
          kind: "NetworkPolicy",
          metadata: { name: "default-deny-ingress" },
          spec: { podSelector: {} },
        },
      ],
    });

    expect(engine.execute("kubectl exec client -- curl http://web").output).toContain("403");
  });

  it("unwraps standard matchLabels selectors on NetworkPolicy/PDB and defaults Service targetPort to port", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      files: {
        "db-svc.yaml": `apiVersion: v1
kind: Service
metadata:
  name: db
spec:
  clusterIP: None
  selector:
    app: db
  ports:
    - port: 5432
`,
        "allow-db.yaml": `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-db
spec:
  podSelector:
    matchLabels:
      app: db
  policyTypes:
    - Ingress
  ingress:
    - from:
        - podSelector:
            matchLabels:
              app: client
`,
        "pdb.yaml": `apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: db-pdb
spec:
  minAvailable: 1
  selector:
    matchLabels:
      app: db
`,
      },
      objects: [
        {
          kind: "Pod",
          metadata: { name: "db-0", labels: { app: "db" } },
          spec: { nodeName: "node-1", containers: [{ name: "db", image: "postgres" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.80",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Pod",
          metadata: { name: "client", labels: { app: "client" } },
          spec: { nodeName: "node-1", containers: [{ name: "client", image: "busybox" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.81",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "NetworkPolicy",
          metadata: { name: "deny-db" },
          spec: { podSelector: { matchLabels: { app: "db" } }, policyTypes: ["Ingress"] },
        },
      ],
    });

    expect(engine.execute("kubectl apply -f db-svc.yaml").ok).toBe(true);
    expect(engine.execute("kubectl get svc db").output).toContain("5432/5432");
    expect(engine.execute("kubectl get endpoints db").output).toContain("10.244.0.80:5432");

    // Seeded NetworkPolicy with matchLabels denies traffic and formats cleanly
    expect(engine.execute("kubectl get netpol deny-db").output).toContain("app=db");
    expect(engine.execute("kubectl exec client -- curl http://db:5432").output).toContain("403");

    // Applied NetworkPolicy with matchLabels allows traffic
    expect(engine.execute("kubectl apply -f allow-db.yaml").ok).toBe(true);
    expect(engine.execute("kubectl exec client -- curl http://db:5432").output).toContain("200");

    // Applied PDB with matchLabels counts healthy pods
    expect(engine.execute("kubectl apply -f pdb.yaml").ok).toBe(true);
    engine.step();
    expect(engine.execute("kubectl get pdb db-pdb").output).toContain("db-pdb");
    expect(engine.execute("kubectl drain node-1 --ignore-daemonsets").ok).toBe(false);
  });

  it("allocates podIP on pre-scheduled Pods, handles selectorless NetPol/PDB, portless Services, and NodePort patch allocation", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      files: {
        "manual-pod.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: pinned
  labels:
    app: pinned
spec:
  nodeName: node-1
  containers:
    - name: app
      image: nginx
`,
        "minimal.yaml": `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: bare-netpol
spec:
  policyTypes:
    - Ingress
---
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: bare-pdb
spec:
  minAvailable: 1
---
apiVersion: v1
kind: Service
metadata:
  name: headless-portless
spec:
  clusterIP: None
  selector:
    app: pinned
`,
      },
    });

    expect(engine.execute("kubectl apply -f manual-pod.yaml").ok).toBe(true);
    engine.step();
    const pinned = engine.store.get<Pod>("Pod", "pinned");
    expect(pinned?.status.phase).toBe("Running");
    expect(pinned?.status.podIP).toMatch(/^10\.244\./);

    expect(engine.execute("kubectl apply -f minimal.yaml").ok).toBe(true);
    engine.step();
    expect(engine.execute("kubectl get netpol bare-netpol").ok).toBe(true);
    expect(engine.execute("kubectl get svc headless-portless").ok).toBe(true);
    expect(engine.execute("kubectl get endpoints headless-portless").ok).toBe(true);

    // Patching ClusterIP Service to NodePort allocates a nodePort
    expect(engine.execute("kubectl expose pod pinned --port=80").ok).toBe(true);
    expect(engine.execute(`kubectl patch svc pinned -p '{"spec":{"type":"NodePort"}}'`).ok).toBe(
      true,
    );
    expect(engine.execute("kubectl get svc pinned").output).toMatch(/80:3\d{4}\/80/);
  });

  it("supports GatewayClass, Gateway, and HTTPRoute CRUD and curl routing", () => {
    const engine = createEngine();
    engine.seed({
      nodes: [],
      files: {
        "gateway.yaml": `apiVersion: gateway.networking.k8s.io/v1
kind: GatewayClass
metadata:
  name: envoy
spec:
  controllerName: gateway.envoyproxy.io/gatewayclass-controller
---
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: web-gw
spec:
  gatewayClassName: envoy
  listeners:
    - name: http
      protocol: HTTP
      port: 80
---
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: web-route
spec:
  parentRefs:
    - name: web-gw
  hostnames:
    - shop.example.com
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /api
      backendRefs:
        - name: api
          port: 80
`,
      },
      objects: [
        {
          kind: "Pod",
          metadata: { name: "api-0", labels: { app: "api" } },
          spec: { nodeName: "node-1", containers: [{ name: "api", image: "nginx" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.91",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Pod",
          metadata: { name: "client", labels: { app: "client" } },
          spec: { nodeName: "node-1", containers: [{ name: "client", image: "busybox" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.92",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Service",
          metadata: { name: "api" },
          spec: {
            type: "ClusterIP",
            selector: { app: "api" },
            ports: [{ port: 80, targetPort: 80 }],
            clusterIP: "10.96.0.91",
          },
        },
      ],
    });

    expect(engine.execute("kubectl apply -f gateway.yaml").ok).toBe(true);
    expect(engine.execute("kubectl get gatewayclasses").output).toContain("envoy");
    expect(engine.execute("kubectl describe gatewayclass envoy").ok).toBe(true);
    expect(engine.execute("kubectl describe gatewayclass envoy").output).toContain("envoy");
    expect(engine.execute("kubectl get gateways").output).toContain("True");
    expect(engine.execute("kubectl get httproutes").output).toContain("shop.example.com");
    expect(engine.execute("kubectl describe httproute web-route").output).toContain("api:80");

    const okCurl = engine.execute("kubectl exec client -- curl http://shop.example.com/api/items");
    expect(okCurl.ok).toBe(true);
    expect(okCurl.output).toContain("200 OK");
    expect(okCurl.output).toContain("X-Kubelab-Gateway: web-gw");
    expect(okCurl.output).toContain("X-Kubelab-HTTPRoute: web-route");

    // Case-insensitive Host header matching
    const upperHost = engine.execute(
      'kubectl exec client -- curl -H "Host: SHOP.EXAMPLE.COM" http://10.96.0.91/api/items',
    );
    expect(upperHost.ok).toBe(true);
    expect(upperHost.output).toContain("200 OK");

    // Wrong port against Gateway listener fails
    const badPort = engine.execute(
      "kubectl exec client -- curl http://shop.example.com:9999/api/items",
    );
    expect(badPort.ok).toBe(false);
    expect(badPort.output).toContain("Connection refused");

    // Deleting the GatewayClass marks Gateway unprogrammed and causes 502 Bad Gateway
    expect(engine.execute("kubectl delete gatewayclass envoy").ok).toBe(true);
    const unprogrammed = engine.execute(
      "kubectl exec client -- curl http://shop.example.com/api/items",
    );
    expect(unprogrammed.ok).toBe(false);
    expect(unprogrammed.output).toContain("502 Bad Gateway");

    // Restoring GatewayClass and deleting Gateway also causes 502 Bad Gateway
    expect(engine.execute("kubectl apply -f gateway.yaml").ok).toBe(true);
    expect(engine.execute("kubectl delete gateway web-gw").ok).toBe(true);
    const badGw = engine.execute("kubectl exec client -- curl http://shop.example.com/api/items");
    expect(badGw.ok).toBe(false);
    expect(badGw.output).toContain("502 Bad Gateway");
  });
});
