import {
  type CertificationTaskSeed,
  deploymentManifest,
  describe,
  get,
  pod,
  scenario,
  service,
  serviceManifest,
} from "./types";

export const ckaTaskSeeds: CertificationTaskSeed[] = [
  {
    id: "cka-rollout",
    title: "Rolling update",
    unit: "workloads",
    instruction: "Scale web to four, update to nginx:1.27, and verify the rollout.",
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
        label: "Rollout status",
        verb: "rollout",
        action: "status",
        resource: "deployments",
        name: "web",
      },
    ],
  },
  {
    id: "cka-affinity",
    title: "Placement constraints",
    unit: "scheduling",
    instruction: "Apply the Pod and verify where required affinity schedules it.",
    scenario: scenario(
      {
        "pod.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  affinity:
    nodeAffinity:
      requiredDuringSchedulingIgnoredDuringExecution:
        nodeSelectorTerms:
          - matchExpressions:
              - key: topology.kubernetes.io/zone
                operator: In
                values: [b]
  containers:
    - name: web
      image: nginx
`,
      },
      [],
      [
        {
          name: "node-1",
          cpu: "4",
          memory: "8Gi",
          labels: { "topology.kubernetes.io/zone": "a" },
        },
        {
          name: "node-2",
          cpu: "4",
          memory: "8Gi",
          labels: { "topology.kubernetes.io/zone": "b" },
        },
      ],
    ),
    checks: [
      get("Checked the Pod", "pods", "web"),
      describe("Read placement", "pods", "web"),
      get("Listed Nodes", "nodes"),
    ],
  },
  {
    id: "cka-storage",
    title: "Storage binding",
    unit: "storage",
    instruction: "Apply the claim and verify binding through the StorageClass.",
    scenario: scenario(
      {
        "pvc.yaml": `apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: data
spec:
  accessModes: [ReadWriteOnce]
  resources:
    requests:
      storage: 1Gi
  storageClassName: fast
`,
      },
      [
        {
          kind: "StorageClass",
          metadata: { name: "fast" },
          provisioner: "ebs.csi.aws.com",
          reclaimPolicy: "Delete",
          volumeBindingMode: "Immediate",
        },
      ],
    ),
    checks: [
      get("Listed the claim", "persistentvolumeclaims", "data"),
      get("Listed the StorageClass", "storageclasses", "fast"),
    ],
  },
  {
    id: "cka-netpol",
    title: "NetworkPolicy",
    unit: "networking",
    instruction: "Apply the policy and verify the denied Service request.",
    scenario: scenario(
      {
        "netpol.yaml": `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: deny-all
spec:
  podSelector: {}
  policyTypes: [Ingress]
  ingress: []
`,
      },
      [
        pod("web", { app: "web" }, "10.244.0.125"),
        pod("client", {}, "10.244.0.126"),
        service("web", { app: "web" }, "10.96.0.125"),
      ],
    ),
    checks: [
      get("Listed the policy", "networkpolicies", "deny-all"),
      { type: "command", label: "Tested traffic", verb: "exec", name: "client", command: "curl" },
    ],
  },
  {
    id: "cka-probes",
    title: "Probe troubleshooting",
    unit: "observability",
    instruction: "Inspect the failing readiness probe and endpoint state.",
    scenario: scenario({}, [
      {
        ...(pod("web", { app: "web" }, "10.244.0.127", false) as Record<string, unknown>),
        spec: {
          nodeName: "node-1",
          containers: [
            {
              name: "web",
              image: "nginx",
              readinessProbe: {
                httpGet: { path: "/healthz", port: 80 },
                periodSeconds: 1,
                failureThreshold: 1,
              },
              simulator: { probeStatus: { readiness: 500 } },
            },
          ],
        },
      },
      service("web", { app: "web" }, "10.96.0.127"),
    ]),
    checks: [get("Checked the Pod", "pods", "web"), get("Checked endpoints", "endpoints", "web")],
  },
  {
    id: "cka-hpa",
    title: "Autoscaling",
    unit: "scheduling",
    instruction: "Inspect the HPA target and current utilization.",
    scenario: scenario({}, [
      {
        kind: "Deployment",
        metadata: { name: "web" },
        spec: {
          replicas: 3,
          template: {
            labels: { app: "web" },
            containers: [{ name: "web", image: "nginx", resources: { requests: { cpu: "100m" } } }],
          },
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
          metrics: [
            {
              type: "Resource",
              resource: { name: "cpu", target: { type: "Utilization", averageUtilization: 50 } },
            },
          ],
        },
        status: { currentReplicas: 3, desiredReplicas: 5, currentCPUUtilization: 80 },
      },
    ]),
    checks: [
      get("Listed the HPA", "horizontalpodautoscalers", "web"),
      describe("Read the HPA", "horizontalpodautoscalers", "web"),
    ],
  },
  {
    id: "cka-incident-service",
    title: "Service incident",
    unit: "networking",
    instruction:
      "The web Service has no endpoints. Apply the corrected Deployment and Service, then verify routing from the client.",
    scenario: scenario(
      {
        "fix.yaml": `${deploymentManifest("web", 3, "nginx:1.27")}---
apiVersion: v1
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
      [
        {
          kind: "Deployment",
          metadata: { name: "web" },
          spec: {
            replicas: 2,
            template: {
              labels: { app: "web" },
              containers: [{ name: "web", image: "nginx:1.25" }],
            },
          },
          status: { replicas: 2, readyReplicas: 2, updatedReplicas: 2, availableReplicas: 2 },
        },
        {
          kind: "Service",
          metadata: { name: "web" },
          spec: {
            type: "ClusterIP",
            selector: { app: "old" },
            ports: [{ port: 80, targetPort: 80 }],
            clusterIP: "10.96.0.200",
          },
        },
        {
          kind: "Pod",
          metadata: { name: "client" },
          spec: {
            nodeName: "node-1",
            containers: [{ name: "client", image: "curlimages/curl" }],
          },
          status: {
            phase: "Running",
            podIP: "10.244.0.200",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
      ],
    ),
    checks: [
      {
        type: "deployment",
        label: "Deployment repaired",
        name: "web",
        replicas: 3,
        image: "nginx:1.27",
      },
      get("Verified endpoints", "endpoints", "web"),
      {
        type: "command",
        label: "Tested the Service",
        verb: "exec",
        name: "client",
        command: "curl",
      },
    ],
  },
  {
    id: "cka-incident-ingress",
    title: "Ingress incident",
    unit: "networking",
    instruction:
      "The shop Ingress has no working backend. Repair the Deployment and Service, then verify HTTPS routing.",
    scenario: scenario(
      {
        "fix.yaml": `${deploymentManifest("web", 2, "nginx:1.27")}---
${serviceManifest("web")}`,
      },
      [
        {
          kind: "Deployment",
          metadata: { name: "web" },
          spec: {
            replicas: 1,
            template: {
              labels: { app: "web" },
              containers: [{ name: "web", image: "nginx:1.25" }],
            },
          },
          status: { replicas: 1, readyReplicas: 1, updatedReplicas: 1, availableReplicas: 1 },
        },
        {
          kind: "Service",
          metadata: { name: "web" },
          spec: {
            type: "ClusterIP",
            selector: { app: "old" },
            ports: [{ port: 80, targetPort: 80 }],
            clusterIP: "10.96.0.210",
          },
        },
        {
          kind: "Ingress",
          metadata: { name: "shop" },
          spec: {
            rules: [{ host: "shop.example.com", path: "/", serviceName: "web", servicePort: 80 }],
            tls: [{ hosts: ["shop.example.com"], secretName: "shop-tls" }],
          },
        },
        {
          kind: "Pod",
          metadata: { name: "client" },
          spec: {
            nodeName: "node-1",
            containers: [{ name: "client", image: "curlimages/curl" }],
          },
          status: {
            phase: "Running",
            podIP: "10.244.0.211",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
      ],
    ),
    checks: [
      {
        type: "deployment",
        label: "Deployment repaired",
        name: "web",
        replicas: 2,
        image: "nginx:1.27",
      },
      get("Verified endpoints", "endpoints", "web"),
      { type: "command", label: "Tested HTTPS", verb: "exec", name: "client", command: "curl" },
    ],
  },
  {
    id: "cka-incident-storage",
    title: "Storage incident",
    unit: "storage",
    instruction:
      "The data claim is Pending. Add a matching PersistentVolume, then verify that the consumer Pod runs.",
    scenario: scenario(
      {
        "pv.yaml": `apiVersion: v1
kind: PersistentVolume
metadata:
  name: data-volume
spec:
  capacity:
    storage: 5Gi
  accessModes:
    - ReadWriteOnce
  storageClassName: fast
  reclaimPolicy: Retain
`,
      },
      [
        {
          kind: "StorageClass",
          metadata: { name: "fast" },
          provisioner: "kubernetes.io/no-provisioner",
          reclaimPolicy: "Retain",
          volumeBindingMode: "Immediate",
        },
        {
          kind: "PersistentVolumeClaim",
          metadata: { name: "data" },
          spec: {
            accessModes: ["ReadWriteOnce"],
            resources: { requests: { storage: "5Gi" } },
            storageClassName: "fast",
          },
          status: { phase: "Pending" },
        },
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
    ),
    checks: [
      get("Claim bound", "persistentvolumeclaims", "data"),
      {
        type: "pod",
        label: "Consumer running",
        name: "consumer",
        image: "busybox",
        phase: "Running",
      },
    ],
  },
  {
    id: "cka-rbac",
    title: "Namespace RBAC",
    unit: "security",
    instruction:
      "Create a Role and RoleBinding that let deploy-bot list Pods, then verify the permission.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: ServiceAccount
metadata:
  name: deploy-bot
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: pod-reader
rules:
  - apiGroups: [""]
    resources: ["pods"]
    verbs: ["get", "list"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: bind-pods
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: Role
  name: pod-reader
subjects:
  - kind: ServiceAccount
    name: deploy-bot
`,
    }),
    checks: [
      get("Listed the binding", "rolebindings", "bind-pods"),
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
    id: "cka-pv-binding",
    title: "Persistent volume binding",
    unit: "storage",
    instruction: "Create the PersistentVolume and claim, then verify both bind.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: v1
kind: PersistentVolume
metadata:
  name: data-pv
spec:
  capacity:
    storage: 1Gi
  accessModes: [ReadWriteOnce]
  hostPath:
    path: /data
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: data
spec:
  accessModes: [ReadWriteOnce]
  resources:
    requests:
      storage: 1Gi
`,
      },
      [
        {
          kind: "PersistentVolumeClaim",
          metadata: { name: "data" },
          spec: {
            accessModes: ["ReadWriteOnce"],
            resources: { requests: { storage: "1Gi" } },
          },
          status: { phase: "Pending" },
        },
      ],
    ),
    checks: [
      get("Listed the claim", "persistentvolumeclaims", "data"),
      get("Listed the volume", "persistentvolumes", "data-pv"),
    ],
  },
  {
    id: "cka-service-dns",
    title: "Service discovery",
    unit: "networking",
    instruction: "Create the Deployment, Service, and client, then resolve the Service by name.",
    scenario: scenario({
      "fix.yaml": `${deploymentManifest("web", 2, "nginx:1.27")}---
${serviceManifest("web")}---
apiVersion: v1
kind: Pod
metadata:
  name: client
spec:
  containers:
    - name: client
      image: busybox
`,
    }),
    checks: [
      {
        type: "deployment",
        label: "Two web replicas",
        name: "web",
        replicas: 2,
        image: "nginx:1.27",
      },
      { type: "service", label: "Web Service", name: "web", port: 80 },
      { type: "dns", label: "Resolved DNS", name: "web", pod: "client" },
    ],
  },
  {
    id: "cka-configmap-env",
    title: "Configuration injection",
    unit: "config",
    instruction: "Apply the ConfigMap and Deployment, then verify the injected environment.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: ConfigMap
metadata:
  name: app-config
data:
  MODE: prod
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
          - name: MODE
            value: prod
        envFrom:
          - configMapRef:
              name: app-config
`,
    }),
    checks: [
      get("Listed the ConfigMap", "configmaps", "app-config"),
      {
        type: "env",
        label: "Environment injected",
        deployment: "api",
        name: "MODE",
        value: "prod",
        sourceKind: "ConfigMap",
        sourceName: "app-config",
      },
    ],
  },
  {
    id: "cka-tls-ingress",
    title: "TLS Ingress repair",
    unit: "networking",
    instruction: "Apply the TLS Ingress and verify HTTPS routing from the client.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: shop
spec:
  tls:
    - hosts: [shop.example.com]
      secretName: shop-tls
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
      [
        pod("web", { app: "web" }, "10.244.0.240"),
        pod("client", {}, "10.244.0.241"),
        service("web", { app: "web" }, "10.96.0.240"),
      ],
    ),
    checks: [
      get("Listed the Ingress", "ingresses", "shop"),
      { type: "command", label: "Tested HTTPS", verb: "exec", name: "client", command: "curl" },
    ],
  },
  {
    id: "cka-troubleshoot-logs",
    title: "CrashLoop troubleshooting",
    unit: "observability",
    instruction: "The worker is crash-looping. Apply the fixed Pod and read its logs.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: worker
spec:
  containers:
    - name: worker
      image: busybox
      command: ["sh", "-c", "echo ready && sleep 3600"]
`,
      },
      [
        {
          kind: "Pod",
          metadata: { name: "worker" },
          spec: {
            nodeName: "node-1",
            containers: [{ name: "worker", image: "busybox", command: ["false"] }],
          },
          status: { phase: "Failed", podIP: "10.244.0.242", reason: "CrashLoopBackOff" },
        },
      ],
    ),
    checks: [
      {
        type: "pod",
        label: "Worker running",
        name: "worker",
        image: "busybox",
        phase: "Running",
      },
      { type: "command", label: "Read the logs", verb: "logs", name: "worker" },
    ],
  },
  {
    id: "cka-quota-audit",
    title: "Quota audit",
    unit: "scheduling",
    instruction: "Inspect the namespace quota and its default limits.",
    scenario: scenario({}, [
      {
        kind: "ResourceQuota",
        metadata: { name: "team-quota" },
        spec: { hard: { pods: "10", "requests.cpu": "4" } },
        status: {
          hard: { pods: "10", "requests.cpu": "4" },
          used: { pods: "3", "requests.cpu": "1" },
        },
      },
      {
        kind: "LimitRange",
        metadata: { name: "defaults" },
        spec: { limits: [{ type: "Container", default: { cpu: "500m" } }] },
      },
    ]),
    checks: [
      get("Listed the quota", "resourcequotas", "team-quota"),
      describe("Inspected the quota", "resourcequotas", "team-quota"),
      get("Listed the LimitRange", "limitranges"),
    ],
  },
  {
    id: "cka-resource-guard",
    title: "Resource guardrails",
    unit: "scheduling",
    instruction:
      "Apply the Deployment with requests and limits, then inspect its resource settings.",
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
        image: nginx:1.27
        resources:
          requests:
            cpu: 250m
            memory: 128Mi
          limits:
            cpu: 500m
            memory: 256Mi
`,
    }),
    checks: [
      {
        type: "deployment",
        label: "API Deployment",
        name: "api",
        replicas: 1,
        image: "nginx:1.27",
      },
      describe("Inspected resources", "deployments", "api"),
    ],
  },
  {
    id: "cka-secret-volume",
    title: "Secret volume",
    unit: "config",
    instruction: "Apply the Secret and Pod, then inspect the mounted volume.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Secret
metadata:
  name: db-secret
stringData:
  password: s3cret
---
apiVersion: v1
kind: Pod
metadata:
  name: api
spec:
  containers:
    - name: api
      image: nginx:1.27
      volumeMounts:
        - name: secret
          mountPath: /etc/db
  volumes:
    - name: secret
      secret:
        secretName: db-secret
`,
    }),
    checks: [
      get("Listed the Secret", "secrets", "db-secret"),
      {
        type: "pod",
        label: "API Pod running",
        name: "api",
        image: "nginx:1.27",
        phase: "Running",
      },
      describe("Read the Pod", "pods", "api"),
    ],
  },
  {
    id: "cka-affinity-zone",
    title: "Zone affinity",
    unit: "scheduling",
    instruction: "Apply the Pod and verify it is placed in zone b.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  affinity:
    nodeAffinity:
      requiredDuringSchedulingIgnoredDuringExecution:
        nodeSelectorTerms:
          - matchExpressions:
              - key: topology.kubernetes.io/zone
                operator: In
                values: [b]
  containers:
    - name: web
      image: nginx:1.27
`,
      },
      [],
      [
        {
          name: "node-1",
          cpu: "4",
          memory: "8Gi",
          labels: { "topology.kubernetes.io/zone": "a" },
        },
        {
          name: "node-2",
          cpu: "4",
          memory: "8Gi",
          labels: { "topology.kubernetes.io/zone": "b" },
        },
      ],
    ),
    checks: [
      {
        type: "pod",
        label: "Web scheduled",
        name: "web",
        image: "nginx:1.27",
        phase: "Running",
      },
      describe("Read placement", "pods", "web"),
    ],
  },
  {
    id: "cka-pdb-guard",
    title: "Disruption guard",
    unit: "scheduling",
    instruction: "Apply the PodDisruptionBudget and inspect its disruption allowance.",
    scenario: scenario({
      "fix.yaml": `apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: web
spec:
  minAvailable: 2
  selector:
    matchLabels:
      app: web
`,
    }),
    checks: [
      get("Listed the PDB", "poddisruptionbudgets", "web"),
      describe("Read the PDB", "poddisruptionbudgets", "web"),
    ],
  },
  {
    id: "cka-toleration",
    title: "Toleration repair",
    unit: "scheduling",
    instruction:
      "Apply the Pod with the required toleration, then verify it runs on the tainted node.",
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
      value: batch
      effect: NoSchedule
  containers:
    - name: worker
      image: busybox
`,
      },
      [],
      [
        {
          name: "node-1",
          cpu: "4",
          memory: "8Gi",
          taints: [{ key: "dedicated", value: "batch", effect: "NoSchedule" }],
        },
      ],
    ),
    checks: [
      {
        type: "pod",
        label: "Worker scheduled",
        name: "worker",
        image: "busybox",
        phase: "Running",
      },
      describe("Read the Pod", "pods", "worker"),
    ],
  },
  {
    id: "cka-cronjob-report",
    title: "Scheduled report",
    unit: "workloads",
    instruction: "Apply the CronJob and verify its schedule and template.",
    scenario: scenario({
      "fix.yaml": `apiVersion: batch/v1
kind: CronJob
metadata:
  name: report
spec:
  schedule: "*/15 * * * *"
  jobTemplate:
    spec:
      template:
        spec:
          containers:
            - name: report
              image: busybox
              command: ["sh", "-c", "date"]
`,
    }),
    checks: [
      get("Listed the CronJob", "cronjobs", "report"),
      describe("Read the CronJob", "cronjobs", "report"),
    ],
  },
  {
    id: "cka-nodeport-service",
    title: "NodePort service",
    unit: "services",
    instruction: "Apply the Deployment and NodePort Service, then verify the Service shape.",
    scenario: scenario({
      "fix.yaml": `${deploymentManifest("web", 2, "nginx:1.27")}---
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  type: NodePort
  selector:
    app: web
  ports:
    - port: 80
      targetPort: 80
`,
    }),
    checks: [
      {
        type: "deployment",
        label: "Two web replicas",
        name: "web",
        replicas: 2,
        image: "nginx:1.27",
      },
      {
        type: "service",
        label: "NodePort Service",
        name: "web",
        serviceType: "NodePort",
        port: 80,
      },
    ],
  },
  {
    id: "cka-etcd-inspect",
    title: "etcd inspection",
    unit: "architecture",
    instruction: "Locate the etcd Pod and inspect its identity before planning a backup.",
    scenario: scenario({}, [
      {
        kind: "Namespace",
        metadata: { name: "kube-system" },
        status: { phase: "Active" },
      },
      {
        kind: "Pod",
        metadata: {
          name: "etcd-master-1",
          namespace: "kube-system",
          labels: { component: "etcd" },
        },
        spec: {
          nodeName: "node-1",
          containers: [{ name: "etcd", image: "registry.k8s.io/etcd:3.5.21-0" }],
        },
        status: { phase: "Running", conditions: [{ type: "Ready", status: "True" }] },
      },
    ]),
    checks: [
      { ...get("Found etcd", "pods", "etcd-master-1"), namespace: "kube-system" },
      { ...describe("Read etcd", "pods", "etcd-master-1"), namespace: "kube-system" },
    ],
  },
  {
    id: "cka-rollback-drill",
    title: "Rollback drill",
    unit: "workloads",
    instruction:
      "Update the web Deployment image to nginx:1.27, then roll back to the original image.",
    scenario: scenario({ "deployment.yaml": deploymentManifest("web", 2, "nginx:1.26") }),
    checks: [
      {
        type: "command",
        label: "Updated the image",
        verb: "set",
        resource: "deployments",
        name: "web",
        container: "web",
        image: "nginx:1.27",
      },
      {
        type: "command",
        label: "Rolled back",
        verb: "rollout",
        action: "undo",
        resource: "deployments",
        name: "web",
      },
      {
        type: "deployment",
        label: "Original image restored",
        name: "web",
        replicas: 2,
        image: "nginx:1.26",
      },
    ],
  },
  {
    id: "cka-capstone-service",
    title: "Capstone: service outage",
    unit: "networking",
    instruction: "Repair the Deployment, create the Service, then prove a client request succeeds.",
    scenario: scenario(
      {
        "fix.yaml": `${deploymentManifest("web", 3, "nginx:1.27")}---
${serviceManifest("web")}`,
      },
      [
        {
          kind: "Deployment",
          metadata: { name: "web" },
          spec: {
            replicas: 1,
            template: {
              labels: { app: "web" },
              containers: [{ name: "web", image: "nginx:1.25" }],
            },
          },
          status: { replicas: 1, readyReplicas: 1, updatedReplicas: 1, availableReplicas: 1 },
        },
        pod("client", {}, "10.244.1.100"),
      ],
    ),
    checks: [
      {
        type: "deployment",
        label: "Three ready replicas",
        name: "web",
        replicas: 3,
        image: "nginx:1.27",
        ready: true,
      },
      { type: "service", label: "Web Service", name: "web", port: 80 },
      get("Verified endpoints", "endpoints", "web"),
      { type: "command", label: "Tested routing", verb: "exec", name: "client", command: "curl" },
      get("Read the Deployment", "deployments", "web"),
    ],
  },
  {
    id: "cka-capstone-storage",
    title: "Capstone: storage recovery",
    unit: "storage",
    instruction: "Create the volume, claim, and consumer, then verify the claim and Pod.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: PersistentVolume
metadata:
  name: data-pv
spec:
  capacity:
    storage: 2Gi
  accessModes: [ReadWriteOnce]
  hostPath:
    path: /data
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: data
spec:
  accessModes: [ReadWriteOnce]
  resources:
    requests:
      storage: 2Gi
---
apiVersion: v1
kind: Pod
metadata:
  name: db
spec:
  containers:
    - name: db
      image: postgres:17
      volumeMounts:
        - name: data
          mountPath: /var/lib/postgresql/data
  volumes:
    - name: data
      persistentVolumeClaim:
        claimName: data
`,
    }),
    checks: [
      get("Listed the claim", "persistentvolumeclaims", "data"),
      get("Listed the volume", "persistentvolumes", "data-pv"),
      {
        type: "pod",
        label: "Database Pod running",
        name: "db",
        image: "postgres:17",
        phase: "Running",
      },
      describe("Read the Pod", "pods", "db"),
      describe("Read the claim", "persistentvolumeclaims", "data"),
    ],
  },
  {
    id: "cka-capstone-rbac",
    title: "Capstone: least privilege",
    unit: "security",
    instruction:
      "Create a namespaced Role and Binding, then prove the ServiceAccount can read Secrets.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: ServiceAccount
metadata:
  name: app-reader
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: secret-reader
rules:
  - apiGroups: [""]
    resources: ["secrets"]
    verbs: ["get", "list"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: app-reader
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: Role
  name: secret-reader
subjects:
  - kind: ServiceAccount
    name: app-reader
`,
    }),
    checks: [
      get("Listed the Role", "roles", "secret-reader"),
      get("Listed the binding", "rolebindings", "app-reader"),
      {
        type: "command",
        label: "Tested get",
        verb: "auth",
        subjectVerb: "get",
        subjectResource: "secrets",
        as: "system:serviceaccount:default:app-reader",
      },
      {
        type: "command",
        label: "Tested list",
        verb: "auth",
        subjectVerb: "list",
        subjectResource: "secrets",
        as: "system:serviceaccount:default:app-reader",
      },
      describe("Read the Role", "roles", "secret-reader"),
    ],
  },
  {
    id: "cka-capstone-tls",
    title: "Capstone: TLS application",
    unit: "networking",
    instruction: "Deploy the application, Service, and TLS Ingress, then prove HTTPS routing.",
    scenario: scenario(
      {
        "fix.yaml": `${deploymentManifest("web", 2, "nginx:1.27")}---
${serviceManifest("web")}---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: shop
spec:
  tls:
    - hosts: [shop.example.com]
      secretName: shop-tls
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
      [pod("client", {}, "10.244.1.101")],
    ),
    checks: [
      {
        type: "deployment",
        label: "Two ready replicas",
        name: "web",
        replicas: 2,
        image: "nginx:1.27",
        ready: true,
      },
      { type: "service", label: "Web Service", name: "web", port: 80 },
      {
        type: "ingress",
        label: "TLS Ingress",
        name: "shop",
        host: "shop.example.com",
        serviceName: "web",
      },
      { type: "command", label: "Tested HTTPS", verb: "exec", name: "client", command: "curl" },
      get("Verified endpoints", "endpoints", "web"),
    ],
  },
  {
    id: "cka-capstone-scaling",
    title: "Capstone: scaling and disruption",
    unit: "scheduling",
    instruction: "Apply the Deployment, HPA, and PDB, then verify scaling and disruption settings.",
    scenario: scenario({
      "fix.yaml": `${deploymentManifest("web", 2, "nginx:1.27")}---
apiVersion: autoscaling/v2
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
---
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: web
spec:
  minAvailable: 1
  selector:
    matchLabels:
      app: web
`,
    }),
    checks: [
      {
        type: "deployment",
        label: "Web Deployment",
        name: "web",
        replicas: 2,
        image: "nginx:1.27",
      },
      get("Listed the HPA", "horizontalpodautoscalers", "web"),
      describe("Read the HPA", "horizontalpodautoscalers", "web"),
      get("Listed the PDB", "poddisruptionbudgets", "web"),
      describe("Read the PDB", "poddisruptionbudgets", "web"),
    ],
  },
  {
    id: "cka-troubleshoot-crashloop",
    title: "Troubleshoot: recover CrashLoopBackOff Pod",
    unit: "observability",
    instruction:
      "Inspect the crashing worker Pod, apply the fixed manifest with a passing liveness probe, and verify Running status.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: worker
  labels:
    app: worker
spec:
  containers:
    - name: worker
      image: nginx:1.27
      livenessProbe:
        exec:
          command: ["true"]
`,
      },
      [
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
                  httpGet: { path: "/healthz", port: 80 },
                  periodSeconds: 1,
                  failureThreshold: 1,
                },
                simulator: { probeStatus: { liveness: 500 } },
              },
            ],
          },
          status: { phase: "Running", conditions: [{ type: "Ready", status: "False" }] },
          logs: ["fatal: healthz failed"],
        },
      ],
    ),
    checks: [
      {
        type: "pod",
        label: "Worker recovered",
        name: "worker",
        image: "nginx:1.27",
        phase: "Running",
      },
      describe("Inspected Pod status", "pods", "worker"),
      get("Verified Pod list", "pods", "worker"),
    ],
  },
  {
    id: "cka-troubleshoot-netpol-block",
    title: "Troubleshoot: unblock NetworkPolicy traffic",
    unit: "networking",
    instruction:
      "Apply the updated NetworkPolicy allowing client traffic to backend on port 80, then verify connectivity.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-client
spec:
  podSelector:
    matchLabels:
      app: backend
  policyTypes:
    - Ingress
  ingress:
    - from:
        - podSelector:
            matchLabels:
              role: client
      ports:
        - protocol: TCP
          port: 80
`,
      },
      [
        pod("backend", { app: "backend" }, "10.244.0.41"),
        pod("client", { role: "client" }, "10.244.0.42"),
        service("backend", { app: "backend" }, "10.96.0.41"),
        {
          kind: "NetworkPolicy",
          metadata: { name: "deny-all" },
          spec: { podSelector: { matchLabels: { app: "backend" } }, policyTypes: ["Ingress"] },
        },
      ],
    ),
    checks: [
      get("Verified NetworkPolicy", "networkpolicies", "allow-client"),
      {
        type: "command",
        label: "Verified HTTP access",
        verb: "exec",
        name: "client",
        command: "curl",
      },
      get("Verified endpoints", "endpoints", "backend"),
    ],
  },
  {
    id: "cka-troubleshoot-quota-pending",
    title: "Troubleshoot: resolve ResourceQuota admission block",
    unit: "scheduling",
    instruction:
      "Raise the ResourceQuota pod limit and apply the pending Pod manifest, then verify both quota and Pod.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: v1
kind: ResourceQuota
metadata:
  name: team-quota
spec:
  hard:
    pods: "4"
---
apiVersion: v1
kind: Pod
metadata:
  name: report
  labels:
    app: report
spec:
  containers:
    - name: report
      image: nginx:1.27
`,
      },
      [
        {
          kind: "ResourceQuota",
          metadata: { name: "team-quota" },
          spec: { hard: { pods: "0" } },
          status: {},
        },
      ],
    ),
    checks: [
      {
        type: "pod",
        label: "Report Pod scheduled",
        name: "report",
        image: "nginx:1.27",
        phase: "Running",
      },
      get("Verified ResourceQuota", "resourcequotas", "team-quota"),
      describe("Inspected quota usage", "resourcequotas", "team-quota"),
    ],
  },
  {
    id: "cka-troubleshoot-taint-unschedulable",
    title: "Troubleshoot: fix unschedulable tainted Pod",
    unit: "scheduling",
    instruction:
      "Apply the Pod manifest with a matching toleration for the tainted worker node, then verify scheduling.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: gpu-job
  labels:
    app: gpu-job
spec:
  tolerations:
    - key: dedicated
      operator: Equal
      value: gpu
      effect: NoSchedule
  containers:
    - name: gpu-job
      image: nginx:1.27
`,
      },
      [],
      [
        {
          name: "node-1",
          cpu: "4",
          memory: "8Gi",
          taints: [{ key: "dedicated", value: "gpu", effect: "NoSchedule" }],
        },
      ],
    ),
    checks: [
      {
        type: "pod",
        label: "Pod scheduled on tainted node",
        name: "gpu-job",
        image: "nginx:1.27",
        phase: "Running",
      },
      describe("Inspected node taints", "nodes", "node-1"),
      get("Verified Pod status", "pods", "gpu-job"),
    ],
  },
  {
    id: "cka-storage-reclaim",
    title: "Storage: configure Retain StorageClass and PVC",
    unit: "storage",
    instruction:
      "Apply the Retain StorageClass and PersistentVolumeClaim, then verify the claim binds cleanly.",
    scenario: scenario({
      "fix.yaml": `apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: fast-retain
provisioner: kubelab.io/hostpath
reclaimPolicy: Retain
volumeBindingMode: Immediate
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: db-data
spec:
  storageClassName: fast-retain
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 2Gi
`,
    }),
    checks: [
      get("Listed StorageClass", "storageclasses", "fast-retain"),
      get("Listed PVC", "persistentvolumeclaims", "db-data"),
      describe("Inspected PVC", "persistentvolumeclaims", "db-data"),
    ],
  },
  {
    id: "cka-etcd-backup-restore",
    title: "Cluster admin: etcd snapshot backup and restore",
    unit: "architecture",
    instruction:
      "Save a simulated etcd snapshot to /tmp/etcd-backup.db, verify its status, and restore it to /var/lib/etcd-restored.",
    scenario: scenario({}, [pod("api", { app: "api" }, "10.244.0.51")]),
    checks: [
      {
        type: "command",
        label: "Saved etcd snapshot",
        verb: "etcdctl",
        action: "snapshot-save",
        file: "/tmp/etcd-backup.db",
      },
      {
        type: "command",
        label: "Verified snapshot status",
        verb: "etcdctl",
        action: "snapshot-status",
        file: "/tmp/etcd-backup.db",
      },
      {
        type: "command",
        label: "Restored etcd snapshot",
        verb: "etcdctl",
        action: "snapshot-restore",
        file: "/tmp/etcd-backup.db",
        dataDir: "/var/lib/etcd-restored",
      },
    ],
  },
  {
    id: "cka-kubeadm-upgrade",
    title: "Cluster admin: kubeadm control-plane and node upgrade",
    unit: "architecture",
    instruction:
      "Check the kubeadm upgrade plan, upgrade the control plane to v1.31.2, upgrade worker nodes, and verify node versions.",
    scenario: scenario(
      {},
      [],
      [
        {
          name: "control-plane",
          cpu: "4",
          memory: "8Gi",
          labels: { "node-role.kubernetes.io/control-plane": "" },
        },
        { name: "worker-1", cpu: "4", memory: "8Gi" },
      ],
    ),
    checks: [
      {
        type: "command",
        label: "Checked upgrade plan",
        verb: "kubeadm",
        action: "upgrade-plan",
      },
      {
        type: "command",
        label: "Applied control-plane upgrade to v1.31.2",
        verb: "kubeadm",
        action: "upgrade-apply",
        version: "v1.31.2",
      },
      {
        type: "command",
        label: "Upgraded worker node config",
        verb: "kubeadm",
        action: "upgrade-node",
      },
      get("Verified node versions", "nodes"),
    ],
  },
  {
    id: "cka-node-drain-maintenance",
    title: "Cluster admin: drain and uncordon a worker node",
    unit: "scheduling",
    instruction:
      "worker-1 is cordoned for maintenance but still runs workloads. Drain worker-1 (ignoring DaemonSets), verify node status, then uncordon worker-1.",
    scenario: scenario(
      {},
      [
        {
          kind: "Pod",
          metadata: { name: "web-1", labels: { app: "web" } },
          spec: { nodeName: "worker-1", containers: [{ name: "web", image: "nginx" }] },
          status: {
            phase: "Running",
            podIP: "10.244.1.10",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
        {
          kind: "Pod",
          metadata: { name: "agent-1", labels: { daemonset: "node-agent" } },
          spec: { nodeName: "worker-1", containers: [{ name: "agent", image: "busybox" }] },
          status: {
            phase: "Running",
            podIP: "10.244.1.11",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
      ],
      [
        { name: "worker-1", cpu: "4", memory: "8Gi", unschedulable: true },
        { name: "worker-2", cpu: "4", memory: "8Gi" },
      ],
    ),
    checks: [
      {
        type: "command",
        label: "Drained worker-1",
        verb: "drain",
        node: "worker-1",
      },
      get("Checked node status", "nodes"),
      {
        type: "command",
        label: "Uncordoned worker-1",
        verb: "uncordon",
        node: "worker-1",
      },
      {
        type: "node",
        label: "worker-1 is schedulable",
        name: "worker-1",
        unschedulable: false,
      },
    ],
  },
  {
    id: "cka-jsonpath-query",
    title: "Cluster admin: extract Pod metadata with JSONPath",
    unit: "architecture",
    instruction:
      "Query the Pods list with -o jsonpath to extract Pod names/IPs and inspect nodes with custom columns or get.",
    scenario: scenario({}, [
      pod("web-a", { app: "web" }, "10.244.0.61"),
      pod("web-b", { app: "web" }, "10.244.0.62"),
    ]),
    checks: [
      {
        type: "command",
        label: "Queried Pods with JSONPath",
        verb: "get",
        resource: "pods",
        output: "jsonpath",
      },
      get("Listed nodes", "nodes"),
    ],
  },
  {
    id: "cka-gateway-route",
    title: "Gateway API: attach HTTPRoute to Gateway",
    unit: "networking",
    instruction:
      "Inspect Gateway web-gw, apply route.yaml to attach api-route to web-gw, inspect the HTTPRoute, and curl http://app.example.com/api from client.",
    scenario: scenario(
      {
        "route.yaml": `apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: api-route
spec:
  parentRefs:
    - name: web-gw
  hostnames:
    - app.example.com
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
      [
        {
          kind: "GatewayClass",
          metadata: { name: "envoy" },
          spec: { controllerName: "gateway.envoyproxy.io/gatewayclass-controller" },
        },
        {
          kind: "Gateway",
          metadata: { name: "web-gw" },
          spec: {
            gatewayClassName: "envoy",
            listeners: [{ name: "http", protocol: "HTTP", port: 80 }],
          },
        },
        pod("api", { app: "api" }, "10.244.0.181"),
        pod("client", { app: "client" }, "10.244.0.182"),
        service("api", { app: "api" }, "10.96.0.181"),
      ],
    ),
    checks: [
      get("Verified Gateway", "gateways", "web-gw"),
      get("Verified HTTPRoute", "httproutes", "api-route"),
      {
        type: "command",
        label: "Routed via HTTPRoute",
        verb: "exec",
        name: "client",
        command: "curl",
        target: "app.example.com/api",
      },
    ],
  },
  {
    id: "cka-gateway-path-split",
    title: "Debug Gateway API: repair broken HTTPRoute port",
    unit: "networking",
    instruction:
      "broken.yaml routes /v2 to port 8080, but Service api listens on port 80. Fix broken.yaml in the manifest editor (or patch the route), apply it, and curl http://api.example.com/v2 from client.",
    scenario: scenario(
      {
        "broken.yaml": `apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: api-v2
spec:
  parentRefs:
    - name: edge-gw
  hostnames:
    - api.example.com
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /v2
      backendRefs:
        - name: api
          port: 8080
`,
      },
      [
        {
          kind: "GatewayClass",
          metadata: { name: "envoy" },
          spec: { controllerName: "gateway.envoyproxy.io/gatewayclass-controller" },
        },
        {
          kind: "Gateway",
          metadata: { name: "edge-gw" },
          spec: {
            gatewayClassName: "envoy",
            listeners: [{ name: "http", protocol: "HTTP", port: 80 }],
          },
        },
        pod("api", { app: "api" }, "10.244.0.183"),
        pod("client", { app: "client" }, "10.244.0.184"),
        service("api", { app: "api" }, "10.96.0.183"),
      ],
    ),
    checks: [
      get("Verified HTTPRoute", "httproutes", "api-v2"),
      {
        type: "command",
        label: "Routed /v2 successfully",
        verb: "exec",
        name: "client",
        command: "curl",
        target: "api.example.com/v2",
      },
    ],
  },
  {
    id: "cka-storage-pvc-expand",
    title: "Storage: expandable StorageClass and PVC",
    unit: "storage",
    instruction:
      "Apply the volume-expansion StorageClass and PersistentVolumeClaim, then inspect the bound claim and StorageClass.",
    scenario: scenario({
      "fix.yaml": `apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: fast-expand
provisioner: kubelab.io/hostpath
allowVolumeExpansion: true
volumeBindingMode: Immediate
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: logs-pvc
spec:
  storageClassName: fast-expand
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 5Gi
`,
    }),
    checks: [
      get("Listed StorageClass", "storageclasses", "fast-expand"),
      get("Listed PVC", "persistentvolumeclaims", "logs-pvc"),
      describe("Inspected PVC", "persistentvolumeclaims", "logs-pvc"),
    ],
  },
  {
    id: "cka-storage-pv-selector",
    title: "Debug Storage: fix mismatched PVC StorageClass",
    unit: "storage",
    instruction:
      "broken.yaml requests storageClassName: wrong-class, but the cluster provides StorageClass standard. Fix broken.yaml in the manifest editor, apply it, and verify the claim and Pod run.",
    scenario: scenario(
      {
        "broken.yaml": `apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: app-data
spec:
  storageClassName: wrong-class
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 1Gi
---
apiVersion: v1
kind: Pod
metadata:
  name: writer
  labels:
    app: writer
spec:
  volumes:
    - name: data
      persistentVolumeClaim:
        claimName: app-data
  containers:
    - name: writer
      image: nginx:1.27
`,
      },
      [
        {
          kind: "StorageClass",
          metadata: { name: "standard" },
          provisioner: "kubelab.io/hostpath",
          volumeBindingMode: "Immediate",
        },
      ],
    ),
    checks: [
      {
        type: "pod",
        label: "Writer Pod running",
        name: "writer",
        image: "nginx:1.27",
        phase: "Running",
      },
      get("Verified PVC", "persistentvolumeclaims", "app-data"),
    ],
  },
  {
    id: "cka-storage-wait-first-consumer",
    title: "Storage: WaitForFirstConsumer delayed binding",
    unit: "storage",
    instruction:
      "Apply the WaitForFirstConsumer StorageClass, PVC, and consumer Pod, then verify the Pod runs and inspect StorageClass delayed-local and the bound PVC.",
    scenario: scenario({
      "fix.yaml": `apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: delayed-local
provisioner: kubelab.io/hostpath
volumeBindingMode: WaitForFirstConsumer
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: cache-claim
spec:
  storageClassName: delayed-local
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 1Gi
---
apiVersion: v1
kind: Pod
metadata:
  name: cache-app
  labels:
    app: cache-app
spec:
  volumes:
    - name: cache
      persistentVolumeClaim:
        claimName: cache-claim
  containers:
    - name: cache
      image: redis:7
`,
    }),
    checks: [
      {
        type: "pod",
        label: "Consumer Pod running",
        name: "cache-app",
        image: "redis:7",
        phase: "Running",
      },
      get("Verified StorageClass", "storageclasses", "delayed-local"),
      get("Verified PVC", "persistentvolumeclaims", "cache-claim"),
    ],
  },
];
