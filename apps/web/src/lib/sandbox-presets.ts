import type { Scenario } from "@kubelab/sim";

export interface SandboxPreset {
  id: string;
  name: string;
  description: string;
  suggestedCommands: string[];
  scenario: Scenario;
}

export const sandboxPresets: SandboxPreset[] = [
  {
    id: "empty",
    name: "Empty cluster",
    description: "Two ready worker nodes with a starter manifest.yaml ready to edit and apply.",
    suggestedCommands: [
      "kubectl get nodes",
      "kubectl run web --image=nginx --labels=app=web",
      "kubectl apply -f manifest.yaml",
    ],
    scenario: {
      nodes: [
        { name: "node-1", cpu: "4", memory: "8Gi", labels: { zone: "us-east-1a" } },
        { name: "node-2", cpu: "4", memory: "8Gi", labels: { zone: "us-east-1b" } },
      ],
      files: {
        "manifest.yaml": `apiVersion: apps/v1
kind: Deployment
metadata:
  name: demo
spec:
  replicas: 2
  template:
    labels:
      app: demo
    containers:
      - name: demo
        image: nginx
`,
      },
    },
  },
  {
    id: "multi-tier",
    name: "Multi-tier web app",
    description:
      "Frontend Deployment, backend Service, ConfigMap, and Ingress wired across two nodes.",
    suggestedCommands: [
      "kubectl get deploy,svc,ing,pods",
      "kubectl scale deployment web --replicas=3",
      "kubectl exec client -- curl http://web",
    ],
    scenario: {
      nodes: [
        { name: "node-1", cpu: "4", memory: "8Gi" },
        { name: "node-2", cpu: "4", memory: "8Gi" },
      ],
      objects: [
        {
          kind: "ConfigMap",
          metadata: { name: "web-config", namespace: "default" },
          data: { APP_MODE: "sandbox" },
        },
        {
          kind: "Deployment",
          metadata: { name: "web", namespace: "default", labels: { app: "web" } },
          spec: {
            replicas: 2,
            template: {
              labels: { app: "web" },
              containers: [{ name: "web", image: "nginx:1.27" }],
            },
          },
        },
        {
          kind: "Service",
          metadata: { name: "web", namespace: "default" },
          spec: {
            type: "ClusterIP",
            selector: { app: "web" },
            ports: [{ port: 80, targetPort: 80 }],
            clusterIP: "10.96.0.10",
          },
        },
        {
          kind: "Pod",
          metadata: { name: "client", namespace: "default", labels: { role: "client" } },
          spec: { nodeName: "node-1", containers: [{ name: "client", image: "busybox" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.50",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
      ],
      files: {
        "ingress.yaml": `apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: web-ingress
spec:
  rules:
    - host: web.local
      path: /
      serviceName: web
      servicePort: 80
`,
      },
    },
  },
  {
    id: "broken-dns",
    name: "Broken Service / DNS",
    description: "A Service selector mismatches its backend Pod labels—diagnose and repair it.",
    suggestedCommands: [
      "kubectl get pods --show-labels",
      "kubectl describe service api",
      "kubectl apply -f fix-service.yaml",
    ],
    scenario: {
      nodes: [{ name: "node-1", cpu: "4", memory: "8Gi" }],
      objects: [
        {
          kind: "Pod",
          metadata: {
            name: "api-1",
            namespace: "default",
            labels: { app: "api", tier: "backend" },
          },
          spec: { nodeName: "node-1", containers: [{ name: "api", image: "nginx" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.20",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Service",
          metadata: { name: "api", namespace: "default" },
          spec: {
            type: "ClusterIP",
            selector: { app: "wrong-label" },
            ports: [{ port: 80, targetPort: 80 }],
            clusterIP: "10.96.0.20",
          },
        },
        {
          kind: "Pod",
          metadata: { name: "client", namespace: "default", labels: { role: "client" } },
          spec: { nodeName: "node-1", containers: [{ name: "client", image: "busybox" }] },
          status: {
            phase: "Running",
            podIP: "10.244.0.21",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
      ],
      files: {
        "fix-service.yaml": `apiVersion: v1
kind: Service
metadata:
  name: api
spec:
  selector:
    app: api
  ports:
    - port: 80
      targetPort: 80
`,
      },
    },
  },
  {
    id: "crashloop",
    name: "CrashLoopBackOff Pod",
    description: "Inspect a failing liveness probe, check logs and events, and patch the Pod.",
    suggestedCommands: ["kubectl get pods", "kubectl describe pod worker", "kubectl logs worker"],
    scenario: {
      nodes: [{ name: "node-1", cpu: "4", memory: "8Gi" }],
      objects: [
        {
          kind: "Pod",
          metadata: { name: "worker", namespace: "default", labels: { app: "worker" } },
          spec: {
            nodeName: "node-1",
            containers: [
              {
                name: "worker",
                image: "busybox",
                livenessProbe: {
                  httpGet: { path: "/healthz", port: 80 },
                  periodSeconds: 1,
                  failureThreshold: 1,
                },
                simulator: { probeStatus: { liveness: 500 } },
              },
            ],
          },
          status: {
            phase: "Running",
            podIP: "10.244.0.30",
            conditions: [{ type: "Ready", status: "True" }],
          },
          logs: ["starting worker...", "error: healthz listener failed to bind port 8080"],
        },
      ],
      files: {
        "worker-fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: worker-fixed
  labels:
    app: worker
spec:
  containers:
    - name: worker
      image: nginx
`,
      },
    },
  },
];
