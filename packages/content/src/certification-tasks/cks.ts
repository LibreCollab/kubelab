import { type CertificationTaskSeed, describe, get, pod, scenario, service } from "./types";

export const cksTaskSeeds: CertificationTaskSeed[] = [
  {
    id: "cks-cluster-rbac",
    title: "Cluster RBAC",
    unit: "security",
    instruction: "Verify the ClusterRoleBinding grants pod listing.",
    scenario: scenario({}, [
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
    ]),
    checks: [
      get("Listed ClusterRoles", "clusterroles"),
      {
        type: "command",
        label: "Verified access",
        verb: "auth",
        subjectVerb: "list",
        subjectResource: "pods",
        as: "system:serviceaccount:default:deploy-bot",
      },
    ],
  },
  {
    id: "cks-netpol",
    title: "Deny traffic",
    unit: "networking",
    instruction: "Inspect the deny-all policy and test the blocked request.",
    scenario: scenario({}, [
      pod("web", { app: "web" }, "10.244.0.130"),
      pod("client", {}, "10.244.0.131"),
      service("web", { app: "web" }, "10.96.0.130"),
      {
        kind: "NetworkPolicy",
        metadata: { name: "deny-all" },
        spec: { podSelector: {}, policyTypes: ["Ingress"], ingress: [] },
      },
    ]),
    checks: [
      get("Listed the policy", "networkpolicies", "deny-all"),
      { type: "command", label: "Tested traffic", verb: "exec", name: "client", command: "curl" },
    ],
  },
  {
    id: "cks-psa",
    title: "Restricted Pod Security",
    unit: "security",
    instruction: "Inspect the restricted Namespace and verify its Pod Security enforcement labels.",
    scenario: scenario({}, [
      {
        kind: "Namespace",
        metadata: {
          name: "restricted",
          labels: { "pod-security.kubernetes.io/enforce": "restricted" },
        },
        status: { phase: "Active" },
      },
    ]),
    checks: [
      get("Listed the Namespace", "namespaces", "restricted"),
      describe("Read the Namespace", "namespaces", "restricted"),
    ],
  },
  {
    id: "cks-secret",
    title: "Secret exposure",
    unit: "config",
    instruction: "Inspect the Secret and the consuming Deployment.",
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
    id: "cks-tls",
    title: "TLS routing",
    unit: "services",
    instruction: "Inspect TLS Ingress and test HTTPS.",
    scenario: scenario({}, [
      pod("web", { app: "web" }, "10.244.0.132"),
      pod("client", {}, "10.244.0.133"),
      service("web", { app: "web" }, "10.96.0.132"),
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
  {
    id: "cks-cni",
    title: "Traffic path",
    unit: "networking",
    instruction: "Inspect Pod IPs, Service endpoints, and DNS resolution.",
    scenario: scenario({}, [
      pod("web", { app: "web" }, "10.244.0.134"),
      pod("client", {}, "10.244.0.135"),
      service("web", { app: "web" }, "10.96.0.134"),
    ]),
    checks: [
      get("Listed Pods", "pods"),
      get("Listed endpoints", "endpoints", "web"),
      { type: "dns", label: "Resolved DNS", name: "web", pod: "client" },
    ],
  },
  {
    id: "cks-admission-control",
    title: "Admission control",
    unit: "security",
    instruction:
      "The restricted namespace rejects the unsafe Deployment. Apply the hardened Deployment, then verify Pods run.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
  namespace: restricted
spec:
  replicas: 1
  template:
    labels:
      app: web
    spec:
      securityContext:
        runAsNonRoot: true
      containers:
        - name: web
          image: nginx
          securityContext:
            allowPrivilegeEscalation: false
`,
      },
      [
        {
          kind: "Namespace",
          metadata: {
            name: "restricted",
            labels: { "pod-security.kubernetes.io/enforce": "restricted" },
          },
          status: { phase: "Active" },
        },
        {
          kind: "Deployment",
          metadata: { name: "web", namespace: "restricted" },
          spec: {
            replicas: 1,
            template: { labels: { app: "web" }, containers: [{ name: "web", image: "nginx" }] },
          },
          status: { replicas: 0, readyReplicas: 0, updatedReplicas: 0, availableReplicas: 0 },
        },
      ],
    ),
    checks: [
      get("Listed Namespace", "namespaces", "restricted"),
      { ...get("Listed Deployment", "deployments", "web"), namespace: "restricted" },
      { ...get("Listed Web Pods", "pods"), namespace: "restricted" },
      {
        type: "deployment",
        label: "Hardened Deployment ready",
        namespace: "restricted",
        name: "web",
        replicas: 1,
        image: "nginx",
        ready: true,
      },
    ],
  },
  {
    id: "cks-runtime-security",
    title: "Runtime restart incident",
    unit: "observability",
    instruction:
      "The worker is crash-looping because of its liveness probe. Apply the corrected Pod (`busybox:1.36`) and verify it runs.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: worker
spec:
  containers:
    - name: worker
      image: busybox:1.36
      livenessProbe:
        exec:
          command: ["true"]
`,
      },
      [
        {
          kind: "Pod",
          metadata: { name: "worker" },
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
          status: { phase: "Running", podIP: "10.244.0.230", reason: "CrashLoopBackOff" },
        },
      ],
    ),
    checks: [
      {
        type: "pod",
        label: "Worker recovered",
        name: "worker",
        image: "busybox:1.36",
        phase: "Running",
      },
      get("Checked worker", "pods", "worker"),
      describe("Read worker", "pods", "worker"),
    ],
  },
  {
    id: "cks-image-provenance",
    title: "Image provenance",
    unit: "containers",
    instruction:
      "The API uses a mutable image tag. Apply the digest-pinned Deployment, then verify the image reference.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: apps/v1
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
        image: nginx@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
`,
      },
      [
        {
          kind: "Deployment",
          metadata: { name: "api" },
          spec: {
            replicas: 1,
            template: {
              labels: { app: "api" },
              containers: [{ name: "api", image: "nginx:latest" }],
            },
          },
          status: { replicas: 1, readyReplicas: 1, updatedReplicas: 1, availableReplicas: 1 },
        },
      ],
    ),
    checks: [
      {
        type: "deployment",
        label: "Digest pinned",
        name: "api",
        replicas: 1,
        image: "nginx@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      },
    ],
  },
  {
    id: "cks-supply-chain",
    title: "Supply chain secret",
    unit: "config",
    instruction:
      "The database password is still the old value. Apply the corrected Secret and Deployment, then verify the environment.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: v1
kind: Secret
metadata:
  name: db-secret
stringData:
  password: rotated
---
apiVersion: apps/v1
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
        env:
          - name: DB_PASSWORD
            value: rotated
        envFrom:
          - secretRef:
              name: db-secret
`,
      },
      [
        {
          kind: "Secret",
          metadata: { name: "db-secret" },
          type: "Opaque",
          data: { password: "b2xk" },
        },
        {
          kind: "Deployment",
          metadata: { name: "api" },
          spec: {
            replicas: 1,
            template: {
              labels: { app: "api" },
              containers: [
                {
                  name: "api",
                  image: "nginx",
                  env: [{ name: "DB_PASSWORD", value: "old" }],
                  envFrom: [{ kind: "Secret", name: "db-secret" }],
                },
              ],
            },
          },
          status: { replicas: 1, readyReplicas: 1, updatedReplicas: 1, availableReplicas: 1 },
        },
      ],
    ),
    checks: [
      get("Listed Secret", "secrets", "db-secret"),
      {
        type: "env",
        label: "Password rotated",
        deployment: "api",
        name: "DB_PASSWORD",
        value: "rotated",
        sourceKind: "Secret",
        sourceName: "db-secret",
      },
    ],
  },
  {
    id: "cks-node-hardening",
    title: "Node hardening",
    unit: "scheduling",
    instruction:
      "The secure node rejects the Pod. Add the required toleration, then verify the Pod runs.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: worker
spec:
  tolerations:
    - key: dedicated
      operator: Equal
      value: secure
      effect: NoSchedule
  containers:
    - name: worker
      image: busybox
`,
      },
      [
        {
          kind: "Pod",
          metadata: { name: "worker" },
          spec: { containers: [{ name: "worker", image: "busybox" }] },
          status: { phase: "Pending" },
        },
      ],
      [
        {
          name: "node-1",
          cpu: "4",
          memory: "8Gi",
          taints: [{ key: "dedicated", value: "secure", effect: "NoSchedule" }],
        },
      ],
    ),
    checks: [
      get("Checked worker", "pods", "worker"),
      {
        type: "pod",
        label: "Worker scheduled",
        name: "worker",
        image: "busybox",
        phase: "Running",
      },
    ],
  },
  {
    id: "cks-egress-policy",
    title: "Egress policy",
    unit: "networking",
    instruction: "Apply the egress policy and inspect its selected targets.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-dns
spec:
  podSelector:
    matchLabels:
      app: web
  policyTypes: [Egress]
  egress:
    - to:
        - namespaceSelector: {}
      ports:
        - protocol: UDP
          port: 53
`,
      },
      [pod("web", { app: "web" }, "10.244.1.60")],
    ),
    checks: [
      get("Listed the policy", "networkpolicies", "allow-dns"),
      describe("Read the policy", "networkpolicies", "allow-dns"),
    ],
  },
  {
    id: "cks-readonly-root",
    title: "Read-only root filesystem",
    unit: "security",
    instruction: "Apply the hardened Deployment, then inspect its security context.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
spec:
  replicas: 1
  template:
    labels:
      app: api
    spec:
      securityContext:
        runAsNonRoot: true
      containers:
        - name: api
          image: nginx:1.27
          securityContext:
            readOnlyRootFilesystem: true
            allowPrivilegeEscalation: false
`,
      },
      [
        {
          kind: "Deployment",
          metadata: { name: "api" },
          spec: {
            replicas: 1,
            template: {
              labels: { app: "api" },
              containers: [{ name: "api", image: "nginx:1.25" }],
            },
          },
          status: { replicas: 1, readyReplicas: 1, updatedReplicas: 1, availableReplicas: 1 },
        },
      ],
    ),
    checks: [
      {
        type: "deployment",
        label: "Hardened image",
        name: "api",
        replicas: 1,
        image: "nginx:1.27",
      },
      describe("Inspected the Deployment", "deployments", "api"),
    ],
  },
  {
    id: "cks-seccomp",
    title: "Seccomp profile",
    unit: "security",
    instruction: "Apply the Pod with a RuntimeDefault seccomp profile, then inspect it.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: worker
spec:
  securityContext:
    seccompProfile:
      type: RuntimeDefault
  containers:
    - name: worker
      image: busybox
`,
    }),
    checks: [
      {
        type: "pod",
        label: "Worker running",
        name: "worker",
        image: "busybox",
        phase: "Running",
      },
      describe("Read the Pod", "pods", "worker"),
    ],
  },
  {
    id: "cks-serviceaccount",
    title: "ServiceAccount hardening",
    unit: "security",
    instruction: "Apply the non-automounting ServiceAccount and workload, then inspect them.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: ServiceAccount
metadata:
  name: api-sa
automountServiceAccountToken: false
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
spec:
  replicas: 1
  template:
    labels:
      app: api
    spec:
      serviceAccountName: api-sa
      containers:
        - name: api
          image: nginx:1.27
`,
    }),
    checks: [
      get("Listed the ServiceAccount", "serviceaccounts", "api-sa"),
      describe("Inspected the Deployment", "deployments", "api"),
    ],
  },
  {
    id: "cks-pod-hardening",
    title: "Restricted Pod hardening",
    unit: "security",
    instruction: "Apply the restricted Pod, then verify it runs and inspect its controls.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: web
  namespace: restricted
spec:
  securityContext:
    runAsNonRoot: true
    seccompProfile:
      type: RuntimeDefault
  containers:
    - name: web
      image: nginx:1.27
      securityContext:
        allowPrivilegeEscalation: false
        readOnlyRootFilesystem: true
        capabilities:
          drop: [ALL]
`,
      },
      [
        {
          kind: "Namespace",
          metadata: {
            name: "restricted",
            labels: { "pod-security.kubernetes.io/enforce": "restricted" },
          },
          status: { phase: "Active" },
        },
      ],
    ),
    checks: [
      {
        type: "pod",
        label: "Restricted Pod running",
        namespace: "restricted",
        name: "web",
        image: "nginx:1.27",
        phase: "Running",
      },
      describe("Read the Pod", "pods", "web", "restricted"),
    ],
  },
  {
    id: "cks-secret-rbac",
    title: "Secret least privilege",
    unit: "security",
    instruction: "Bind a ServiceAccount to read only Secrets, then test access.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: ServiceAccount
metadata:
  name: secret-reader
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: secret-reader
rules:
  - apiGroups: [""]
    resources: ["secrets"]
    verbs: ["get"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: secret-reader
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: Role
  name: secret-reader
subjects:
  - kind: ServiceAccount
    name: secret-reader
`,
    }),
    checks: [
      get("Listed the binding", "rolebindings", "secret-reader"),
      {
        type: "command",
        label: "Tested secret access",
        verb: "auth",
        subjectVerb: "get",
        subjectResource: "secrets",
        as: "system:serviceaccount:default:secret-reader",
      },
    ],
  },
  {
    id: "cks-namespace-hardening",
    title: "Namespace hardening",
    unit: "security",
    instruction: "Apply the restricted Namespace and hardened Pod, then verify they run.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Namespace
metadata:
  name: restricted
  labels:
    pod-security.kubernetes.io/enforce: restricted
---
apiVersion: v1
kind: Pod
metadata:
  name: web
  namespace: restricted
spec:
  securityContext:
    runAsNonRoot: true
    seccompProfile:
      type: RuntimeDefault
  containers:
    - name: web
      image: nginxinc/nginx-unprivileged:1.27
      securityContext:
        allowPrivilegeEscalation: false
        capabilities:
          drop: [ALL]
`,
    }),
    checks: [
      get("Listed the Namespace", "namespaces", "restricted"),
      { ...get("Found the hardened Pod", "pods", "web"), namespace: "restricted" },
      { ...describe("Read the Pod", "pods", "web"), namespace: "restricted" },
    ],
  },
  {
    id: "cks-quota-guard",
    title: "Quota guard",
    unit: "scheduling",
    instruction: "Apply the namespace quota and default limits, then inspect both.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: ResourceQuota
metadata:
  name: team-quota
spec:
  hard:
    pods: "10"
    requests.cpu: "4"
---
apiVersion: v1
kind: LimitRange
metadata:
  name: defaults
spec:
  limits:
    - type: Container
      default:
        cpu: 500m
`,
    }),
    checks: [
      get("Listed the quota", "resourcequotas", "team-quota"),
      describe("Read the quota", "resourcequotas", "team-quota"),
      get("Listed the LimitRange", "limitranges", "defaults"),
    ],
  },
  {
    id: "cks-digest-enforce",
    title: "Digest enforcement",
    unit: "containers",
    instruction: "Apply the digest-pinned Deployment and inspect the image reference.",
    scenario: scenario({
      "fix.yaml": `apiVersion: apps/v1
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
        image: nginx@sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
`,
    }),
    checks: [
      {
        type: "deployment",
        label: "Digest pinned",
        name: "api",
        replicas: 1,
        image: "nginx@sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      },
      describe("Inspected the Deployment", "deployments", "api"),
    ],
  },
  {
    id: "cks-apparmor",
    title: "AppArmor and seccomp",
    unit: "security",
    instruction: "Apply the Pod with runtime protections and inspect its controls.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: web
  annotations:
    container.apparmor.security.beta.kubernetes.io/web: runtime/default
spec:
  securityContext:
    runAsNonRoot: true
    seccompProfile:
      type: RuntimeDefault
  containers:
    - name: web
      image: nginxinc/nginx-unprivileged:1.27
`,
    }),
    checks: [
      {
        type: "pod",
        label: "Hardened Pod running",
        name: "web",
        image: "nginxinc/nginx-unprivileged:1.27",
        phase: "Running",
      },
      describe("Read runtime controls", "pods", "web"),
    ],
  },
  {
    id: "cks-egress-deny",
    title: "Egress deny",
    unit: "networking",
    instruction: "Apply the egress policy and inspect the selected traffic.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: deny-egress
spec:
  podSelector:
    matchLabels:
      app: web
  policyTypes: [Egress]
  egress: []
`,
      },
      [pod("web", { app: "web" }, "10.244.1.90")],
    ),
    checks: [
      get("Listed the policy", "networkpolicies", "deny-egress"),
      describe("Read the policy", "networkpolicies", "deny-egress"),
    ],
  },
  {
    id: "cks-readonly-root-2",
    title: "Read-only root drill",
    unit: "security",
    instruction: "Apply the hardened Deployment and inspect its security context.",
    scenario: scenario({
      "fix.yaml": `apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
spec:
  replicas: 1
  template:
    labels:
      app: api
    spec:
      securityContext:
        runAsNonRoot: true
      containers:
        - name: api
          image: nginxinc/nginx-unprivileged:1.27
          securityContext:
            readOnlyRootFilesystem: true
            allowPrivilegeEscalation: false
`,
    }),
    checks: [
      {
        type: "deployment",
        label: "Hardened Deployment",
        name: "api",
        replicas: 1,
        image: "nginxinc/nginx-unprivileged:1.27",
      },
      describe("Inspected controls", "deployments", "api"),
    ],
  },
  {
    id: "cks-serviceaccount-token",
    title: "Token automount",
    unit: "security",
    instruction: "Apply the non-automounting ServiceAccount and workload, then inspect them.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: ServiceAccount
metadata:
  name: api-sa
automountServiceAccountToken: false
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
spec:
  replicas: 1
  template:
    labels:
      app: api
    spec:
      serviceAccountName: api-sa
      containers:
        - name: api
          image: nginx:1.27
`,
    }),
    checks: [
      get("Listed the ServiceAccount", "serviceaccounts", "api-sa"),
      describe("Inspected the workload", "deployments", "api"),
    ],
  },
  {
    id: "cks-runtime-class",
    title: "Runtime class",
    unit: "security",
    instruction: "Apply the Pod with a sandbox runtime class, then inspect it.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: worker
spec:
  runtimeClassName: gvisor
  containers:
    - name: worker
      image: busybox
`,
    }),
    checks: [
      {
        type: "pod",
        label: "Sandboxed Pod",
        name: "worker",
        image: "busybox",
        phase: "Running",
      },
      describe("Read the Pod", "pods", "worker"),
    ],
  },
  {
    id: "cks-capstone-platform",
    title: "Capstone: hardened platform",
    unit: "security",
    instruction:
      "Apply the restricted Namespace, hardened Deployment, and Service, then inspect the controls.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Namespace
metadata:
  name: restricted
  labels:
    pod-security.kubernetes.io/enforce: restricted
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
  namespace: restricted
spec:
  replicas: 1
  template:
    labels:
      app: web
    spec:
      securityContext:
        runAsNonRoot: true
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: web
          image: nginxinc/nginx-unprivileged:1.27
          securityContext:
            allowPrivilegeEscalation: false
            capabilities:
              drop: [ALL]
---
apiVersion: v1
kind: Service
metadata:
  name: web
  namespace: restricted
spec:
  selector:
    app: web
  ports:
    - port: 80
      targetPort: 80
`,
    }),
    checks: [
      get("Listed the Namespace", "namespaces", "restricted"),
      { ...get("Found the Deployment", "deployments", "web"), namespace: "restricted" },
      { ...get("Found the Pods", "pods"), namespace: "restricted" },
      { ...describe("Read the Deployment", "deployments", "web"), namespace: "restricted" },
      { ...get("Found the Service", "services", "web"), namespace: "restricted" },
    ],
  },
  {
    id: "cks-capstone-netpol",
    title: "Capstone: default deny",
    unit: "networking",
    instruction:
      "Apply the deny policy and allow only the intended client, then verify the policy.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: web-allow-client
spec:
  podSelector:
    matchLabels:
      app: web
  policyTypes: [Ingress]
  ingress:
    - from:
        - podSelector:
            matchLabels:
              app: client
      ports:
        - port: 80
`,
      },
      [
        pod("web", { app: "web" }, "10.244.1.120"),
        pod("client", { app: "client" }, "10.244.1.121"),
        service("web", { app: "web" }, "10.96.1.120"),
      ],
    ),
    checks: [
      get("Listed the policy", "networkpolicies", "web-allow-client"),
      describe("Read the policy", "networkpolicies", "web-allow-client"),
      { type: "command", label: "Tested client", verb: "exec", name: "client", command: "curl" },
      get("Checked endpoints", "endpoints", "web"),
    ],
  },
  {
    id: "cks-capstone-supply",
    title: "Capstone: supply chain",
    unit: "config",
    instruction: "Apply the rotated Secret and digest-pinned Deployment, then verify both.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Secret
metadata:
  name: db-secret
stringData:
  password: rotated
---
apiVersion: apps/v1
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
        image: nginx@sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc
        env:
          - name: DB_PASSWORD
            value: rotated
        envFrom:
          - secretRef:
              name: db-secret
`,
    }),
    checks: [
      {
        type: "deployment",
        label: "Digest pinned",
        name: "api",
        replicas: 1,
        image: "nginx@sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
      },
      get("Listed the Secret", "secrets", "db-secret"),
      {
        type: "env",
        label: "Secret rotated",
        deployment: "api",
        name: "DB_PASSWORD",
        value: "rotated",
        sourceKind: "Secret",
        sourceName: "db-secret",
      },
      describe("Inspected the Deployment", "deployments", "api"),
    ],
  },
  {
    id: "cks-capstone-rbac",
    title: "Capstone: secret RBAC",
    unit: "security",
    instruction: "Apply the least-privilege Secret Role and Binding, then test access.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: ServiceAccount
metadata:
  name: secret-reader
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: secret-reader
rules:
  - apiGroups: [""]
    resources: ["secrets"]
    verbs: ["get"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: secret-reader
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: Role
  name: secret-reader
subjects:
  - kind: ServiceAccount
    name: secret-reader
`,
    }),
    checks: [
      get("Listed the Role", "roles", "secret-reader"),
      get("Listed the binding", "rolebindings", "secret-reader"),
      {
        type: "command",
        label: "Tested get",
        verb: "auth",
        subjectVerb: "get",
        subjectResource: "secrets",
        as: "system:serviceaccount:default:secret-reader",
      },
      describe("Read the Role", "roles", "secret-reader"),
    ],
  },
  {
    id: "cks-capstone-runtime",
    title: "Capstone: runtime hardening",
    unit: "observability",
    instruction: "Apply the hardened Pod and Service, then verify runtime controls and logs.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: worker
  labels:
    app: worker
  annotations:
    container.apparmor.security.beta.kubernetes.io/worker: runtime/default
spec:
  securityContext:
    runAsNonRoot: true
    seccompProfile:
      type: RuntimeDefault
  containers:
    - name: worker
      image: busybox
      command: ["sh", "-c", "echo ready && sleep 3600"]
      securityContext:
        allowPrivilegeEscalation: false
        readOnlyRootFilesystem: true
        capabilities:
          drop: [ALL]
---
apiVersion: v1
kind: Service
metadata:
  name: worker
spec:
  selector:
    app: worker
  ports:
    - port: 80
      targetPort: 80
`,
    }),
    checks: [
      {
        type: "pod",
        label: "Hardened Pod running",
        name: "worker",
        image: "busybox",
        phase: "Running",
      },
      { type: "service", label: "Worker Service", name: "worker", port: 80 },
      describe("Read runtime controls", "pods", "worker"),
      { type: "command", label: "Read runtime logs", verb: "logs", name: "worker" },
    ],
  },
  {
    id: "cks-setup-netpol-isolate",
    title: "Cluster setup: isolate namespace traffic",
    unit: "networking",
    instruction:
      "Apply the default-deny NetworkPolicy and frontend-allow rule, then verify the NetworkPolicy and Pod.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: api
  labels:
    app: api
spec:
  containers:
    - name: api
      image: nginx:1.27
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: isolate-api
spec:
  podSelector:
    matchLabels:
      app: api
  policyTypes:
    - Ingress
  ingress:
    - from:
        - podSelector:
            matchLabels:
              role: frontend
      ports:
        - protocol: TCP
          port: 80
`,
    }),
    checks: [
      { type: "pod", label: "API Pod running", name: "api", image: "nginx:1.27", phase: "Running" },
      get("Listed NetworkPolicy", "networkpolicies", "isolate-api"),
      describe("Inspected NetworkPolicy", "networkpolicies", "isolate-api"),
    ],
  },
  {
    id: "cks-setup-tls-ingress",
    title: "Cluster setup: secure Ingress with TLS",
    unit: "networking",
    instruction:
      "Apply the TLS Secret, Service, and HTTPS Ingress for secure.example.com, then verify routing.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: secure-web
  labels:
    app: secure-web
spec:
  containers:
    - name: web
      image: nginx:1.27
---
apiVersion: v1
kind: Service
metadata:
  name: secure-web
spec:
  selector:
    app: secure-web
  ports:
    - port: 80
      targetPort: 80
---
apiVersion: v1
kind: Secret
metadata:
  name: secure-tls
type: kubernetes.io/tls
stringData:
  tls.crt: cert-data
  tls.key: key-data
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: secure-ing
spec:
  tls:
    - hosts:
        - secure.example.com
      secretName: secure-tls
  rules:
    - host: secure.example.com
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: secure-web
                port:
                  number: 80
`,
    }),
    checks: [
      { type: "service", label: "Secure Service", name: "secure-web", port: 80 },
      {
        type: "ingress",
        label: "TLS Ingress configured",
        name: "secure-ing",
        host: "secure.example.com",
        serviceName: "secure-web",
      },
      get("Verified TLS Secret", "secrets", "secure-tls"),
    ],
  },
  {
    id: "cks-setup-psa-namespace",
    title: "Cluster setup: enforce restricted Pod Security",
    unit: "security",
    instruction:
      "Apply the restricted Namespace and compliant Pod, then verify the Namespace labels and Pod status.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Namespace
metadata:
  name: secure-ns
  labels:
    pod-security.kubernetes.io/enforce: restricted
---
apiVersion: v1
kind: Pod
metadata:
  name: hardened-app
  namespace: secure-ns
  labels:
    app: hardened-app
spec:
  securityContext:
    runAsNonRoot: true
    seccompProfile:
      type: RuntimeDefault
  containers:
    - name: app
      image: nginx:1.27
      securityContext:
        allowPrivilegeEscalation: false
        capabilities:
          drop: [ALL]
`,
    }),
    checks: [
      {
        type: "pod",
        label: "Hardened Pod running",
        name: "hardened-app",
        namespace: "secure-ns",
        image: "nginx:1.27",
        phase: "Running",
      },
      get("Verified Namespace", "namespaces", "secure-ns"),
      describe("Inspected Namespace labels", "namespaces", "secure-ns"),
    ],
  },
  {
    id: "cks-setup-audit-node",
    title: "Cluster setup: audit node and RBAC baseline",
    unit: "security",
    instruction:
      "Apply the read-only auditor Role and RoleBinding, inspect the node, and verify read-only pod access.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: ServiceAccount
metadata:
  name: cluster-auditor
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: pod-auditor
rules:
  - apiGroups: [""]
    resources: ["pods"]
    verbs: ["get", "list"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: pod-auditor
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: Role
  name: pod-auditor
subjects:
  - kind: ServiceAccount
    name: cluster-auditor
`,
    }),
    checks: [
      get("Inspected cluster nodes", "nodes"),
      get("Listed auditor Role", "roles", "pod-auditor"),
      {
        type: "command",
        label: "Verified auditor pod read access",
        verb: "auth",
        subjectVerb: "list",
        subjectResource: "pods",
        as: "system:serviceaccount:default:cluster-auditor",
      },
    ],
  },
  {
    id: "cks-crictl-runtime-inspect",
    title: "Runtime security: inspect containers with crictl",
    unit: "observability",
    instruction:
      "List running containers with crictl ps, inspect the suspicious payment container, and read its runtime logs.",
    scenario: scenario({}, [
      {
        kind: "Pod",
        metadata: { name: "payment", labels: { app: "payment" } },
        spec: { nodeName: "node-1", containers: [{ name: "payment", image: "nginx:1.27" }] },
        status: {
          phase: "Running",
          podIP: "10.244.0.88",
          conditions: [{ type: "Ready", status: "True" }],
        },
        logs: ["listening on :8443", "unexpected outbound connection blocked"],
      },
    ]),
    checks: [
      {
        type: "command",
        label: "Listed runtime containers",
        verb: "crictl",
        action: "ps",
      },
      {
        type: "command",
        label: "Inspected container metadata",
        verb: "crictl",
        action: "inspect",
        target: "payment",
      },
      {
        type: "command",
        label: "Read container runtime logs",
        verb: "crictl",
        action: "logs",
        target: "payment",
      },
    ],
  },
  {
    id: "cks-setup-gateway-tls",
    title: "Cluster setup: configure TLS Gateway and HTTPRoute",
    unit: "security",
    instruction:
      "Apply the TLS Gateway referencing secret gateway-tls and its HTTPRoute, then inspect both resources.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: secure-gw
spec:
  gatewayClassName: envoy
  listeners:
    - name: https
      protocol: HTTPS
      port: 443
      hostname: secure.example.com
      tls:
        mode: Terminate
        certificateRefs:
          - name: gateway-tls
---
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: secure-route
spec:
  parentRefs:
    - name: secure-gw
  hostnames:
    - secure.example.com
  rules:
    - backendRefs:
        - name: web
          port: 80
`,
      },
      [
        {
          kind: "GatewayClass",
          metadata: { name: "envoy" },
          spec: { controllerName: "gateway.envoyproxy.io/gatewayclass-controller" },
        },
        {
          kind: "Secret",
          metadata: { name: "gateway-tls" },
          type: "kubernetes.io/tls",
          data: { "tls.crt": "Y2VydA==", "tls.key": "a2V5" },
        },
        pod("web", { app: "web" }, "10.244.0.201"),
        service("web", { app: "web" }, "10.96.0.201"),
      ],
    ),
    checks: [
      get("Verified TLS Gateway", "gateways", "secure-gw"),
      describe("Inspected TLS listeners", "gateways", "secure-gw"),
      get("Verified HTTPRoute", "httproutes", "secure-route"),
    ],
  },
  {
    id: "cks-setup-ingress-netpol",
    title: "Debug Cluster setup: harden Pod for restricted PSA",
    unit: "security",
    instruction:
      "broken.yaml fails Pod Security Admission in namespace restricted because allowPrivilegeEscalation: false is missing. Fix broken.yaml, apply it, and verify the Pod runs.",
    scenario: scenario(
      {
        "broken.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: gateway-app
  namespace: restricted
spec:
  securityContext:
    runAsNonRoot: true
    seccompProfile:
      type: RuntimeDefault
  containers:
    - name: app
      image: nginx:1.27
      securityContext:
        readOnlyRootFilesystem: true
        capabilities:
          drop: [ALL]
`,
      },
      [
        {
          kind: "Namespace",
          metadata: {
            name: "restricted",
            labels: { "pod-security.kubernetes.io/enforce": "restricted" },
          },
          status: { phase: "Active" },
        },
      ],
    ),
    checks: [
      {
        type: "pod",
        label: "Hardened Pod running in restricted namespace",
        namespace: "restricted",
        name: "gateway-app",
        image: "nginx:1.27",
        phase: "Running",
      },
      describe("Inspected hardened Pod", "pods", "gateway-app", "restricted"),
    ],
  },
  {
    id: "cks-supply-sbom-digest",
    title: "Supply chain: pin workload image by SHA256 digest",
    unit: "security",
    instruction:
      "Apply the Pod manifest pinned to an immutable SHA256 digest, verify it runs, and describe the Pod image.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: verified-api
  labels:
    app: verified-api
spec:
  containers:
    - name: api
      image: nginx@sha256:6db391d1c0cfb30588ba0bf72ea999404f2764febf0f1f196acd5867ac7efa7e
`,
    }),
    checks: [
      {
        type: "pod",
        label: "Digest-pinned Pod running",
        name: "verified-api",
        image: "nginx@sha256:6db391d1c0cfb30588ba0bf72ea999404f2764febf0f1f196acd5867ac7efa7e",
        phase: "Running",
      },
      describe("Verified digest in Pod spec", "pods", "verified-api"),
    ],
  },
  {
    id: "cks-supply-image-policy",
    title: "Debug Supply chain: replace mutable latest tag",
    unit: "security",
    instruction:
      "broken.yaml uses the mutable nginx:latest tag. Replace it with pinned nginx:1.27 in broken.yaml, apply it, and verify the Pod runs.",
    scenario: scenario({
      "broken.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: checkout
  labels:
    app: checkout
spec:
  containers:
    - name: checkout
      image: nginx:latest
`,
    }),
    checks: [
      {
        type: "pod",
        label: "Pod pinned to nginx:1.27",
        name: "checkout",
        image: "nginx:1.27",
        phase: "Running",
      },
      get("Verified Pod status", "pods", "checkout"),
    ],
  },
];
