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

export const ckadTaskSeeds: CertificationTaskSeed[] = [
  {
    id: "ckad-config",
    title: "Configuration injection",
    unit: "config",
    instruction: "Apply the ConfigMap and Deployment, then verify the environment injection.",
    scenario: scenario({
      "app.yaml": `apiVersion: v1
kind: ConfigMap
metadata:
  name: app-config
data:
  MODE: prod
---
apiVersion: apps/v1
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
        env:
          - name: MODE
            value: prod
        envFrom:
          - configMapRef:
              name: app-config
`,
    }),
    checks: [
      { type: "configmap", label: "ConfigMap data", name: "app-config", data: { MODE: "prod" } },
      { type: "env", label: "Injected mode", deployment: "web", name: "MODE", value: "prod" },
    ],
  },
  {
    id: "ckad-secret",
    title: "Secret injection",
    unit: "config",
    instruction: "Apply the Secret and Deployment, then verify the injected value.",
    scenario: scenario({
      "app.yaml": `apiVersion: v1
kind: Secret
metadata:
  name: db-secret
stringData:
  password: s3cret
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
          - name: password
            value: s3cret
        envFrom:
          - secretRef:
              name: db-secret
`,
    }),
    checks: [
      { type: "secret", label: "Secret keys", name: "db-secret", keys: ["password"] },
      {
        type: "env",
        label: "Injected password",
        deployment: "api",
        name: "password",
        value: "s3cret",
        sourceKind: "Secret",
        sourceName: "db-secret",
      },
    ],
  },
  {
    id: "ckad-ingress",
    title: "Ingress routing",
    unit: "services",
    instruction: "Apply the Service and Ingress, then test routing.",
    scenario: scenario(
      {
        "web.yaml": `${serviceManifest("web")}---
apiVersion: networking.k8s.io/v1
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
      [pod("web", { app: "web" }, "10.244.0.128"), pod("client", {}, "10.244.0.129")],
    ),
    checks: [
      get("Listed the Ingress", "ingresses", "shop"),
      { type: "command", label: "Tested routing", verb: "exec", name: "client", command: "curl" },
    ],
  },
  {
    id: "ckad-hpa",
    title: "Autoscaling",
    unit: "scheduling",
    instruction: "Inspect the HPA and its target Deployment.",
    scenario: scenario({}, [
      {
        kind: "Deployment",
        metadata: { name: "web" },
        spec: {
          replicas: 2,
          template: {
            labels: { app: "web" },
            containers: [
              { name: "web", image: "nginx", resources: { requests: { memory: "64Mi" } } },
            ],
          },
        },
        status: { replicas: 2, readyReplicas: 2, updatedReplicas: 2, availableReplicas: 2 },
      },
      {
        kind: "HorizontalPodAutoscaler",
        metadata: { name: "web" },
        spec: {
          minReplicas: 1,
          maxReplicas: 6,
          scaleTargetRef: { kind: "Deployment", name: "web" },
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
        status: { currentReplicas: 2, desiredReplicas: 3, currentMemoryUtilization: 150 },
      },
    ]),
    checks: [
      get("Listed the HPA", "horizontalpodautoscalers", "web"),
      describe("Read the HPA", "horizontalpodautoscalers", "web"),
    ],
  },
  {
    id: "ckad-job",
    title: "Batch Job",
    unit: "workloads",
    instruction: "Inspect the Job completion and the Pods it created.",
    scenario: scenario({}, [
      {
        kind: "Job",
        metadata: { name: "migrate" },
        spec: {
          completions: 1,
          parallelism: 1,
          template: {
            labels: { app: "migrate" },
            containers: [{ name: "migrate", image: "busybox" }],
          },
        },
        status: { active: 0, succeeded: 0, failed: 0 },
      },
    ]),
    checks: [get("Listed the Job", "jobs", "migrate"), describe("Read the Job", "jobs", "migrate")],
  },
  {
    id: "ckad-daemonset",
    title: "DaemonSet",
    unit: "workloads",
    instruction: "Inspect the DaemonSet and its per-node Pod.",
    scenario: scenario({}, [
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
    ]),
    checks: [
      get("Listed the DaemonSet", "daemonsets", "agent"),
      {
        type: "pod",
        label: "Node agent running",
        name: "agent-node-1",
        image: "busybox",
        phase: "Running",
      },
    ],
  },
  {
    id: "ckad-incident-config",
    title: "Configuration incident",
    unit: "config",
    instruction:
      "The API is reading the wrong mode. Apply the corrected ConfigMap and Deployment, then verify the injected value.",
    scenario: scenario(
      {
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
          - name: APP_MODE
            value: prod
        envFrom:
          - configMapRef:
              name: app-config
`,
      },
      [
        {
          kind: "ConfigMap",
          metadata: { name: "app-config" },
          data: { MODE: "dev" },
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
                  env: [{ name: "APP_MODE", value: "dev" }],
                  envFrom: [{ kind: "ConfigMap", name: "app-config" }],
                },
              ],
            },
          },
          status: { replicas: 1, readyReplicas: 1, updatedReplicas: 1, availableReplicas: 1 },
        },
      ],
    ),
    checks: [
      {
        type: "configmap",
        label: "ConfigMap repaired",
        name: "app-config",
        data: { MODE: "prod" },
      },
      {
        type: "env",
        label: "API uses production mode",
        deployment: "api",
        name: "APP_MODE",
        value: "prod",
        sourceKind: "ConfigMap",
        sourceName: "app-config",
      },
    ],
  },
  {
    id: "ckad-incident-secret",
    title: "Secret incident",
    unit: "config",
    instruction:
      "The API still has the old database password. Apply the corrected Secret and Deployment, then verify the injected value.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: v1
kind: Secret
metadata:
  name: db-secret
stringData:
  password: new-secret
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
            value: new-secret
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
          data: { password: "b2xkLXNlY3JldA==" },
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
                  env: [{ name: "DB_PASSWORD", value: "old-secret" }],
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
        label: "Password updated",
        deployment: "api",
        name: "DB_PASSWORD",
        value: "new-secret",
        sourceKind: "Secret",
        sourceName: "db-secret",
      },
    ],
  },
  {
    id: "ckad-incident-ingress",
    title: "Application ingress incident",
    unit: "services",
    instruction:
      "The app Ingress has no endpoints. Repair the Service and Deployment, then verify HTTPS.",
    scenario: scenario(
      {
        "fix.yaml": `${deploymentManifest("app", 2, "nginx:1.27")}---
${serviceManifest("app")}`,
      },
      [
        {
          kind: "Deployment",
          metadata: { name: "app" },
          spec: {
            replicas: 1,
            template: {
              labels: { app: "app" },
              containers: [{ name: "app", image: "nginx:1.25" }],
            },
          },
          status: { replicas: 1, readyReplicas: 1, updatedReplicas: 1, availableReplicas: 1 },
        },
        {
          kind: "Service",
          metadata: { name: "app" },
          spec: {
            type: "ClusterIP",
            selector: { app: "old" },
            ports: [{ port: 80, targetPort: 80 }],
            clusterIP: "10.96.0.220",
          },
        },
        {
          kind: "Ingress",
          metadata: { name: "app" },
          spec: {
            rules: [{ host: "app.example.com", path: "/", serviceName: "app", servicePort: 80 }],
            tls: [{ hosts: ["app.example.com"], secretName: "app-tls" }],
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
            podIP: "10.244.0.221",
            conditions: [{ type: "Ready", status: "True" }],
          },
        },
      ],
    ),
    checks: [
      {
        type: "deployment",
        label: "Application repaired",
        name: "app",
        replicas: 2,
        image: "nginx:1.27",
      },
      get("Verified endpoints", "endpoints", "app"),
      { type: "command", label: "Tested HTTPS", verb: "exec", name: "client", command: "curl" },
    ],
  },
  {
    id: "ckad-maintenance",
    title: "Application maintenance",
    unit: "observability",
    instruction: "Apply the corrected Pod image, then inspect the running container.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  containers:
    - name: web
      image: nginx:1.27
`,
      },
      [
        {
          kind: "Pod",
          metadata: { name: "web", labels: { app: "web" } },
          spec: { nodeName: "node-1", containers: [{ name: "web", image: "httpd" }] },
          status: { phase: "Running", podIP: "10.244.0.250" },
        },
      ],
    ),
    checks: [
      {
        type: "pod",
        label: "Correct image",
        name: "web",
        image: "nginx:1.27",
        phase: "Running",
      },
      describe("Inspected the Pod", "pods", "web"),
    ],
  },
  {
    id: "ckad-multicontainer",
    title: "Sidecar logging",
    unit: "workloads",
    instruction: "Apply the two-container Pod, then read the sidecar logs.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  containers:
    - name: web
      image: nginx:1.27
    - name: sidecar
      image: busybox
      command: ["sh", "-c", "echo sidecar && sleep 3600"]
`,
    }),
    checks: [
      {
        type: "pod",
        label: "Web container",
        name: "web",
        image: "nginx:1.27",
        phase: "Running",
      },
      {
        type: "command",
        label: "Read sidecar logs",
        verb: "logs",
        name: "web",
        container: "sidecar",
      },
    ],
  },
  {
    id: "ckad-rollback",
    title: "Rollback a release",
    unit: "workloads",
    instruction: "Update the web image to nginx:1.25, inspect history, then roll back.",
    scenario: scenario({ "deployment.yaml": deploymentManifest("web", 2, "nginx:1.27") }),
    checks: [
      {
        type: "command",
        label: "Updated the image",
        verb: "set",
        resource: "deployments",
        name: "web",
        container: "web",
        image: "nginx:1.25",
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
        image: "nginx:1.27",
      },
    ],
  },
  {
    id: "ckad-envfrom",
    title: "Environment from ConfigMap",
    unit: "config",
    instruction: "Apply the ConfigMap and Deployment, then verify the environment source.",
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
      {
        type: "env",
        label: "ConfigMap environment",
        deployment: "api",
        name: "MODE",
        value: "prod",
        sourceKind: "ConfigMap",
        sourceName: "app-config",
      },
      describe("Inspected the Deployment", "deployments", "api"),
    ],
  },
  {
    id: "ckad-init",
    title: "Init container setup",
    unit: "workloads",
    instruction: "Apply the Pod with its init container, then verify the app container.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  initContainers:
    - name: migrate
      image: busybox
      command: ["sh", "-c", "echo migrated"]
  containers:
    - name: web
      image: nginx:1.27
`,
    }),
    checks: [
      {
        type: "pod",
        label: "Web running",
        name: "web",
        image: "nginx:1.27",
        phase: "Running",
      },
      describe("Read the Pod", "pods", "web"),
    ],
  },
  {
    id: "ckad-cronjob",
    title: "Scheduled batch job",
    unit: "workloads",
    instruction: "Apply the CronJob and verify its schedule.",
    scenario: scenario({
      "fix.yaml": `apiVersion: batch/v1
kind: CronJob
metadata:
  name: report
spec:
  schedule: "*/5 * * * *"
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
    id: "ckad-http-route",
    title: "HTTP route",
    unit: "services",
    instruction: "Create the Deployment, Service, and client, then request the Service.",
    scenario: scenario({
      "fix.yaml": `${deploymentManifest("app", 2, "nginx:1.27")}---
${serviceManifest("app")}---
apiVersion: v1
kind: Pod
metadata:
  name: client
spec:
  containers:
    - name: client
      image: curlimages/curl
`,
    }),
    checks: [
      {
        type: "deployment",
        label: "Two app replicas",
        name: "app",
        replicas: 2,
        image: "nginx:1.27",
      },
      { type: "service", label: "App Service", name: "app", port: 80 },
      {
        type: "command",
        label: "Requested the Service",
        verb: "exec",
        name: "client",
        command: "curl",
      },
    ],
  },
  {
    id: "ckad-resource-limits",
    title: "Resource limits",
    unit: "scheduling",
    instruction: "Apply the Deployment with requests and limits, then inspect the workload.",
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
            cpu: 100m
            memory: 64Mi
          limits:
            cpu: 250m
            memory: 128Mi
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
    id: "ckad-config-volume",
    title: "ConfigMap volume",
    unit: "config",
    instruction: "Apply the ConfigMap and Pod, then inspect the mounted configuration.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: ConfigMap
metadata:
  name: app-config
data:
  MODE: production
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
        - name: config
          mountPath: /etc/app
  volumes:
    - name: config
      configMap:
        name: app-config
`,
    }),
    checks: [
      get("Listed the ConfigMap", "configmaps", "app-config"),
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
    id: "ckad-secret-volume",
    title: "Secret volume",
    unit: "config",
    instruction: "Apply the Secret and Pod, then inspect the mounted secret.",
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
    id: "ckad-sidecar",
    title: "Sidecar Pod",
    unit: "workloads",
    instruction: "Apply the two-container Pod and read the sidecar logs.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  containers:
    - name: web
      image: nginx:1.27
    - name: sidecar
      image: busybox
      command: ["sh", "-c", "echo sidecar && sleep 3600"]
`,
    }),
    checks: [
      {
        type: "pod",
        label: "Web container",
        name: "web",
        image: "nginx:1.27",
        phase: "Running",
      },
      {
        type: "command",
        label: "Read sidecar logs",
        verb: "logs",
        name: "web",
        container: "sidecar",
      },
    ],
  },
  {
    id: "ckad-job-completions",
    title: "Job completions",
    unit: "workloads",
    instruction: "Apply the Job with three completions and inspect it.",
    scenario: scenario({
      "fix.yaml": `apiVersion: batch/v1
kind: Job
metadata:
  name: migrate
spec:
  completions: 3
  parallelism: 1
  template:
    spec:
      containers:
        - name: migrate
          image: busybox
          command: ["sh", "-c", "true"]
`,
    }),
    checks: [
      get("Listed the Job", "jobs", "migrate"),
      describe("Read the Job", "jobs", "migrate"),
      get("Listed Job Pods", "pods"),
    ],
  },
  {
    id: "ckad-statefulset",
    title: "StatefulSet",
    unit: "workloads",
    instruction: "Apply the StatefulSet with its headless Service and inspect the ordinals.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Service
metadata:
  name: db
spec:
  clusterIP: None
  selector:
    app: db
  ports:
    - port: 5432
---
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: db
spec:
  serviceName: db
  replicas: 2
  template:
    labels:
      app: db
    containers:
      - name: db
        image: postgres:17
`,
    }),
    checks: [
      get("Listed the StatefulSet", "statefulsets", "db"),
      get("Listed the Pods", "pods"),
      describe("Read the StatefulSet", "statefulsets", "db"),
    ],
  },
  {
    id: "ckad-tls-route",
    title: "TLS route",
    unit: "services",
    instruction: "Apply the TLS Ingress, then test HTTPS from the client.",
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
        pod("web", { app: "web" }, "10.244.1.80"),
        pod("client", {}, "10.244.1.81"),
        service("web", { app: "web" }, "10.96.1.80"),
      ],
    ),
    checks: [
      get("Listed the Ingress", "ingresses", "shop"),
      { type: "command", label: "Tested HTTPS", verb: "exec", name: "client", command: "curl" },
    ],
  },
  {
    id: "ckad-hpa-inspect",
    title: "HPA inspection",
    unit: "scheduling",
    instruction: "Inspect the HPA target and its replica bounds.",
    scenario: scenario({}, [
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
              resource: { name: "cpu", target: { type: "Utilization", averageUtilization: 60 } },
            },
          ],
        },
        status: { currentReplicas: 2, desiredReplicas: 4, currentCPUUtilization: 75 },
      },
    ]),
    checks: [
      get("Listed the HPA", "horizontalpodautoscalers", "web"),
      describe("Read the HPA", "horizontalpodautoscalers", "web"),
    ],
  },
  {
    id: "ckad-rollout-check",
    title: "Rollout check",
    unit: "workloads",
    instruction:
      "Update the web Deployment image to nginx:1.27 and confirm the rollout reaches the new revision.",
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
        label: "Checked rollout",
        verb: "rollout",
        action: "status",
        resource: "deployments",
        name: "web",
      },
      {
        type: "deployment",
        label: "New revision ready",
        name: "web",
        replicas: 2,
        image: "nginx:1.27",
        ready: true,
      },
    ],
  },
  {
    id: "ckad-capstone-app",
    title: "Capstone: full application",
    unit: "services",
    instruction:
      "Build the ConfigMap, Secret, Deployment, Service, and Ingress, then test the route.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: v1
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
  password: rotated
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: app
spec:
  replicas: 2
  template:
    labels:
      app: app
    containers:
      - name: app
        image: nginx:1.27
        env:
          - name: MODE
            value: prod
        envFrom:
          - configMapRef:
              name: app-config
          - secretRef:
              name: db-secret
---
apiVersion: v1
kind: Service
metadata:
  name: app
spec:
  selector:
    app: app
  ports:
    - port: 80
      targetPort: 80
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: app
spec:
  rules:
    - host: app.example.com
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: app
                port:
                  number: 80
`,
      },
      [pod("client", {}, "10.244.1.110")],
    ),
    checks: [
      {
        type: "deployment",
        label: "Two ready replicas",
        name: "app",
        replicas: 2,
        image: "nginx:1.27",
        ready: true,
      },
      { type: "service", label: "App Service", name: "app", port: 80 },
      {
        type: "ingress",
        label: "App Ingress",
        name: "app",
        host: "app.example.com",
        serviceName: "app",
      },
      {
        type: "env",
        label: "Mode injected",
        deployment: "app",
        name: "MODE",
        value: "prod",
        sourceKind: "ConfigMap",
        sourceName: "app-config",
      },
      { type: "command", label: "Tested route", verb: "exec", name: "client", command: "curl" },
    ],
  },
  {
    id: "ckad-capstone-batch",
    title: "Capstone: batch platform",
    unit: "workloads",
    instruction: "Apply the Job and CronJob, then verify completions and schedule.",
    scenario: scenario({
      "fix.yaml": `apiVersion: batch/v1
kind: Job
metadata:
  name: migrate
spec:
  completions: 2
  parallelism: 1
  template:
    spec:
      containers:
        - name: migrate
          image: busybox
          command: ["sh", "-c", "true"]
---
apiVersion: batch/v1
kind: CronJob
metadata:
  name: report
spec:
  schedule: "*/10 * * * *"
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
      get("Listed the Job", "jobs", "migrate"),
      describe("Read the Job", "jobs", "migrate"),
      get("Listed the CronJob", "cronjobs", "report"),
      describe("Read the CronJob", "cronjobs", "report"),
      get("Listed batch Pods", "pods"),
    ],
  },
  {
    id: "ckad-capstone-sidecar",
    title: "Capstone: sidecar application",
    unit: "workloads",
    instruction: "Apply the two-container Pod and Service, then read the sidecar logs.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: web
  labels:
    app: web
spec:
  containers:
    - name: web
      image: nginx:1.27
    - name: sidecar
      image: busybox
      command: ["sh", "-c", "echo sidecar-ready && sleep 3600"]
---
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
    }),
    checks: [
      {
        type: "pod",
        label: "Web running",
        name: "web",
        image: "nginx:1.27",
        phase: "Running",
      },
      {
        type: "command",
        label: "Read sidecar logs",
        verb: "logs",
        name: "web",
        container: "sidecar",
      },
      { type: "service", label: "Web Service", name: "web", port: 80 },
      get("Checked endpoints", "endpoints", "web"),
    ],
  },
  {
    id: "ckad-capstone-rollout",
    title: "Capstone: safe rollout",
    unit: "workloads",
    instruction: "Apply the Deployment, PDB, and updated image, then verify the rollout.",
    scenario: scenario({
      "fix.yaml": `${deploymentManifest("web", 2, "nginx:1.27")}---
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
        label: "Rollout ready",
        name: "web",
        replicas: 2,
        image: "nginx:1.27",
        ready: true,
      },
      get("Listed the PDB", "poddisruptionbudgets", "web"),
      describe("Read the PDB", "poddisruptionbudgets", "web"),
      {
        type: "command",
        label: "Checked rollout",
        verb: "rollout",
        action: "status",
        resource: "deployments",
        name: "web",
      },
      get("Read the Deployment", "deployments", "web"),
    ],
  },
  {
    id: "ckad-capstone-probes",
    title: "Capstone: probe-ready service",
    unit: "observability",
    instruction: "Apply the Pod with a readiness probe and Service, then verify endpoints.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: web
  labels:
    app: web
spec:
  containers:
    - name: web
      image: nginx:1.27
      readinessProbe:
        exec:
          command: ["true"]
---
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
    }),
    checks: [
      {
        type: "pod",
        label: "Web ready",
        name: "web",
        image: "nginx:1.27",
        phase: "Running",
      },
      { type: "service", label: "Web Service", name: "web", port: 80 },
      get("Checked endpoints", "endpoints", "web"),
      describe("Read the probe", "pods", "web"),
      get("Read the Pod", "pods", "web"),
    ],
  },
  {
    id: "ckad-obs-startup-probe",
    title: "Observability: add startup and readiness probes",
    unit: "observability",
    instruction:
      "Apply the Pod manifest with startup and readiness probes, then verify it becomes Running and Ready.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: slow-api
  labels:
    app: slow-api
spec:
  containers:
    - name: api
      image: nginx:1.27
      startupProbe:
        exec:
          command: ["true"]
      readinessProbe:
        exec:
          command: ["true"]
`,
    }),
    checks: [
      {
        type: "pod",
        label: "API Pod ready",
        name: "slow-api",
        image: "nginx:1.27",
        phase: "Running",
      },
      describe("Inspected startup probe", "pods", "slow-api"),
      get("Listed Pod", "pods", "slow-api"),
    ],
  },
  {
    id: "ckad-obs-liveness-fix",
    title: "Observability: repair failing liveness probe",
    unit: "observability",
    instruction:
      "Apply the corrected Pod manifest with a healthy liveness probe and verify Running status.",
    scenario: scenario(
      {
        "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: cache
  labels:
    app: cache
spec:
  containers:
    - name: cache
      image: redis:7
      livenessProbe:
        exec:
          command: ["true"]
`,
      },
      [
        {
          kind: "Pod",
          metadata: { name: "cache", labels: { app: "cache" } },
          spec: {
            nodeName: "node-1",
            containers: [
              {
                name: "cache",
                image: "redis:6-broken",
                livenessProbe: {
                  httpGet: { path: "/bad", port: 80 },
                  periodSeconds: 1,
                  failureThreshold: 1,
                },
                simulator: { probeStatus: { liveness: 500 } },
              },
            ],
          },
          status: {
            phase: "Running",
            reason: "CrashLoopBackOff",
            conditions: [{ type: "Ready", status: "False" }],
          },
        },
      ],
    ),
    checks: [
      {
        type: "pod",
        label: "Cache Pod healthy",
        name: "cache",
        image: "redis:7",
        phase: "Running",
      },
      describe("Inspected repaired probe", "pods", "cache"),
      get("Verified Pod status", "pods", "cache"),
    ],
  },
  {
    id: "ckad-obs-logs-container",
    title: "Observability: inspect container logs and Pod details",
    unit: "observability",
    instruction:
      "Apply the metrics-web Pod manifest, inspect its logs, and describe the Pod details.",
    scenario: scenario({
      "fix.yaml": `apiVersion: v1
kind: Pod
metadata:
  name: metrics-web
  labels:
    app: metrics-web
spec:
  containers:
    - name: web
      image: nginx:1.27
`,
    }),
    checks: [
      {
        type: "pod",
        label: "Metrics Pod running",
        name: "metrics-web",
        image: "nginx:1.27",
        phase: "Running",
      },
      { type: "command", label: "Read Pod logs", verb: "logs", name: "metrics-web" },
      describe("Inspected Pod details", "pods", "metrics-web"),
    ],
  },
  {
    id: "ckad-gateway-httproute",
    title: "Gateway API: expose web Service with HTTPRoute",
    unit: "networking",
    instruction:
      "Apply route.yaml to attach web-route to app-gw, inspect the HTTPRoute, and curl http://web.example.com/ from client.",
    scenario: scenario(
      {
        "route.yaml": `apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: web-route
spec:
  parentRefs:
    - name: app-gw
  hostnames:
    - web.example.com
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /
      backendRefs:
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
          kind: "Gateway",
          metadata: { name: "app-gw" },
          spec: {
            gatewayClassName: "envoy",
            listeners: [{ name: "http", protocol: "HTTP", port: 80 }],
          },
        },
        pod("web", { app: "web" }, "10.244.0.191"),
        pod("client", { app: "client" }, "10.244.0.192"),
        service("web", { app: "web" }, "10.96.0.191"),
      ],
    ),
    checks: [
      get("Verified HTTPRoute", "httproutes", "web-route"),
      describe("Inspected HTTPRoute", "httproutes", "web-route"),
      {
        type: "command",
        label: "Curled HTTPRoute",
        verb: "exec",
        name: "client",
        command: "curl",
        target: "web.example.com",
      },
    ],
  },
  {
    id: "ckad-svc-targetport-fix",
    title: "Debug Service: fix broken selector in manifest",
    unit: "services",
    instruction:
      "broken.yaml creates Service web with selector app: wrong instead of app: web. Fix broken.yaml, apply it, verify endpoints, and curl http://web from client.",
    scenario: scenario(
      {
        "broken.yaml": `apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector:
    app: wrong
  ports:
    - port: 80
      targetPort: 80
`,
      },
      [
        pod("web", { app: "web" }, "10.244.0.193"),
        pod("client", { app: "client" }, "10.244.0.194"),
      ],
    ),
    checks: [
      { type: "service", label: "Web Service active", name: "web", port: 80 },
      get("Checked endpoints", "endpoints", "web"),
      {
        type: "command",
        label: "Reached Service via curl",
        verb: "exec",
        name: "client",
        command: "curl",
      },
    ],
  },
  {
    id: "ckad-netpol-egress-allow",
    title: "Debug NetworkPolicy: fix blocked ingress port",
    unit: "networking",
    instruction:
      "broken.yaml allows ingress on port 9090 instead of port 80, blocking traffic to api. Fix broken.yaml (or patch allow-api), apply it, and run curl -f http://api from client.",
    scenario: scenario(
      {
        "broken.yaml": `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-api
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
              app: client
      ports:
        - port: 9090
`,
      },
      [
        pod("api", { app: "api" }, "10.244.0.195"),
        pod("client", { app: "client" }, "10.244.0.196"),
        service("api", { app: "api" }, "10.96.0.195"),
      ],
    ),
    checks: [
      get("Verified NetworkPolicy", "networkpolicies", "allow-api"),
      {
        type: "command",
        label: "Verified HTTP access",
        verb: "exec",
        name: "client",
        command: "curl",
        target: "-f",
      },
    ],
  },
];
