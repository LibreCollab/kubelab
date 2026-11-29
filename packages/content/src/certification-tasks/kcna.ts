import {
  type CertificationTaskSeed,
  deploymentManifest,
  get,
  pod,
  scenario,
  serviceManifest,
} from "./types";

export const kcnaTaskSeeds: CertificationTaskSeed[] = [
  {
    id: "kcna-pod",
    title: "Create a Pod",
    unit: "workloads",
    instruction: "Create Pod web from nginx with label app=web, then verify it is Running.",
    scenario: scenario(),
    checks: [
      {
        type: "pod",
        label: "Running web Pod",
        name: "web",
        image: "nginx",
        labels: { app: "web" },
        phase: "Running",
      },
      get("Verified the Pod", "pods", "web"),
    ],
  },
  {
    id: "kcna-service",
    title: "Deployment and Service",
    unit: "services",
    instruction: "Apply the manifests, then verify the Deployment and Service.",
    scenario: scenario({
      "manifests.yaml": `${deploymentManifest("web", 2)}---\n${serviceManifest("web")}`,
    }),
    checks: [
      { type: "deployment", label: "Two web replicas", name: "web", replicas: 2, image: "nginx" },
      { type: "service", label: "Web Service", name: "web", port: 80 },
    ],
  },
  {
    id: "kcna-scale",
    title: "Scale and update",
    unit: "workloads",
    instruction:
      "Scale web to four replicas, update the image to nginx:1.27, and check the rollout.",
    scenario: scenario({ "deployment.yaml": deploymentManifest("web", 2) }),
    checks: [
      {
        type: "deployment",
        label: "Four updated replicas",
        name: "web",
        replicas: 4,
        image: "nginx:1.27",
      },
      {
        type: "command",
        label: "Checked the rollout",
        verb: "rollout",
        action: "status",
        resource: "deployments",
        name: "web",
      },
    ],
  },
  {
    id: "kcna-config",
    title: "ConfigMap and Secret",
    unit: "config",
    instruction: "Apply the configuration objects and verify their data.",
    scenario: scenario({
      "config.yaml": `apiVersion: v1
kind: ConfigMap
metadata:
  name: app-config
data:
  MODE: prod
---
apiVersion: v1
kind: Secret
metadata:
  name: db-secret
stringData:
  password: s3cret
`,
    }),
    checks: [
      { type: "configmap", label: "ConfigMap data", name: "app-config", data: { MODE: "prod" } },
      { type: "secret", label: "Secret key", name: "db-secret", keys: ["password"] },
    ],
  },
  {
    id: "kcna-observe",
    title: "Logs and events",
    unit: "observability",
    instruction: "Read the web Pod logs and inspect recent events.",
    scenario: scenario({}, [
      { ...(pod("web", { app: "web" }, "10.244.0.120") as object), logs: ["listening on :80"] },
      {
        kind: "Event",
        metadata: { name: "web-started" },
        type: "Normal",
        reason: "Started",
        message: "Started container web",
        involvedObject: { kind: "Pod", name: "web", namespace: "default" },
      },
    ]),
    checks: [
      { type: "command", label: "Read the logs", verb: "logs", name: "web" },
      get("Listed events", "events"),
    ],
  },
];
