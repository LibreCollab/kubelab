import { type CertificationTaskSeed, describe, get, pod, scenario, service } from "./types";

export const kcsaTaskSeeds: CertificationTaskSeed[] = [
  {
    id: "kcsa-rbac",
    title: "Inspect RBAC",
    unit: "security",
    instruction: "Inspect deploy-bot permissions and verify read access.",
    scenario: scenario({}, [
      { kind: "ServiceAccount", metadata: { name: "deploy-bot" } },
      {
        kind: "Role",
        metadata: { name: "pod-reader" },
        rules: [{ apiGroups: [""], resources: ["pods"], verbs: ["get", "list"] }],
      },
      {
        kind: "RoleBinding",
        metadata: { name: "read-pods" },
        roleRef: { kind: "Role", name: "pod-reader" },
        subjects: [{ kind: "ServiceAccount", name: "deploy-bot" }],
      },
    ]),
    checks: [
      get("Listed Roles", "roles"),
      {
        type: "command",
        label: "Tested access",
        verb: "auth",
        subjectVerb: "list",
        subjectResource: "pods",
        as: "system:serviceaccount:default:deploy-bot",
      },
    ],
  },
  {
    id: "kcsa-netpol",
    title: "Inspect NetworkPolicy",
    unit: "networking",
    instruction: "Inspect the default-deny NetworkPolicy and the Pods it selects.",
    scenario: scenario({}, [
      pod("web", { app: "web" }, "10.244.0.121"),
      {
        kind: "NetworkPolicy",
        metadata: { name: "deny-all" },
        spec: { podSelector: {}, policyTypes: ["Ingress"], ingress: [] },
      },
    ]),
    checks: [
      get("Listed the policy", "networkpolicies"),
      describe("Described the policy", "networkpolicies", "deny-all"),
    ],
  },
  {
    id: "kcsa-psa",
    title: "Inspect Pod security",
    unit: "security",
    instruction: "Inspect the restricted Namespace labels and the hardened Pod.",
    scenario: scenario({}, [
      {
        kind: "Namespace",
        metadata: {
          name: "restricted",
          labels: { "pod-security.kubernetes.io/enforce": "restricted" },
        },
        status: { phase: "Active" },
      },
      {
        ...(pod("web", { app: "web" }, "10.244.0.122") as Record<string, unknown>),
        metadata: { name: "web", labels: { app: "web" }, namespace: "restricted" },
        spec: {
          nodeName: "node-1",
          securityContext: { runAsNonRoot: true },
          containers: [
            { name: "web", image: "nginx", securityContext: { allowPrivilegeEscalation: false } },
          ],
        },
      },
    ]),
    checks: [
      get("Listed the Namespace", "namespaces", "restricted"),
      { ...describe("Inspected the Pod", "pods", "web"), namespace: "restricted" },
    ],
  },
  {
    id: "kcsa-secret",
    title: "Inspect a Secret",
    unit: "config",
    instruction: "Inspect the Secret keys and verify the consuming Deployment.",
    scenario: scenario({}, [
      {
        kind: "Secret",
        metadata: { name: "db-secret" },
        type: "Opaque",
        data: { password: "czNjcmV0" },
      },
      {
        kind: "Deployment",
        metadata: { name: "api" },
        spec: {
          replicas: 1,
          template: {
            labels: { app: "api" },
            containers: [
              { name: "api", image: "nginx", envFrom: [{ kind: "Secret", name: "db-secret" }] },
            ],
          },
        },
        status: { replicas: 1, readyReplicas: 1, updatedReplicas: 1, availableReplicas: 1 },
      },
    ]),
    checks: [
      get("Listed the Secret", "secrets", "db-secret"),
      describe("Inspected the Deployment", "deployments", "api"),
    ],
  },
  {
    id: "kcsa-tls",
    title: "Inspect TLS routing",
    unit: "services",
    instruction: "Inspect the TLS Ingress and test HTTPS routing.",
    scenario: scenario({}, [
      pod("web", { app: "web" }, "10.244.0.123"),
      pod("client", {}, "10.244.0.124"),
      service("web", { app: "web" }, "10.96.0.123"),
      {
        kind: "Ingress",
        metadata: { name: "shop" },
        spec: {
          rules: [{ host: "shop.example.com", path: "/", serviceName: "web", servicePort: 80 }],
          tls: [{ hosts: ["shop.example.com"], secretName: "shop-tls" }],
        },
      },
    ]),
    checks: [
      get("Listed the Ingress", "ingresses", "shop"),
      { type: "command", label: "Tested HTTPS", verb: "exec", name: "client", command: "curl" },
    ],
  },
];
