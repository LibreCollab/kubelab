export type PodPhase = "Pending" | "Running" | "Succeeded" | "Failed";

export interface ObjectMeta {
  name: string;
  namespace: string;
  labels: Record<string, string>;
  uid: string;
  resourceVersion: number;
  creationTick: number;
}

export interface KubeObject {
  apiVersion: string;
  kind: string;
  metadata: ObjectMeta;
}

export interface NodeTaint {
  key: string;
  value?: string;
  effect: string;
}

export interface KubeNode extends KubeObject {
  kind: "Node";
  spec?: {
    taints?: NodeTaint[];
    unschedulable?: boolean;
    version?: string;
  };
  status: {
    ready: boolean;
    allocatable: {
      cpu: string;
      memory: string;
    };
  };
}

export interface EnvVar {
  name: string;
  value: string;
  source?: EnvFromSource;
}

export interface EnvFromSource {
  kind: "ConfigMap" | "Secret";
  name: string;
}

export interface Probe {
  initialDelaySeconds?: number;
  periodSeconds?: number;
  timeoutSeconds?: number;
  failureThreshold?: number;
  successThreshold?: number;
  exec?: { command: string[] };
  httpGet?: { path?: string; port: number | string; scheme?: string };
  tcpSocket?: { port: number | string };
  grpc?: { port: number | string };
}

export interface ContainerSecurityContext {
  allowPrivilegeEscalation?: boolean;
  readOnlyRootFilesystem?: boolean;
  capabilities?: { drop?: string[] };
}

export interface PodSecurityContext {
  runAsNonRoot?: boolean;
  runAsUser?: number;
  seccompProfile?: { type: string };
}

export interface ContainerSpec {
  name: string;
  image: string;
  env?: EnvVar[];
  envFrom?: EnvFromSource[];
  securityContext?: ContainerSecurityContext;
  readinessProbe?: Probe;
  livenessProbe?: Probe;
  startupProbe?: Probe;
  simulator?: {
    probeStatus?: {
      readiness?: number;
      liveness?: number;
      startup?: number;
    };
  };
  resources?: {
    requests?: { cpu?: string; memory?: string };
    limits?: { cpu?: string; memory?: string };
  };
}

export interface PodCondition {
  type: string;
  status: "True" | "False";
  reason?: string;
  message?: string;
}

export interface ContainerStatus {
  name: string;
  ready: boolean;
  restartCount: number;
  state: "running" | "waiting" | "terminated";
  reason?: string;
}

export interface ProbeState {
  lastTick: number;
  failures: number;
  successes: number;
}

export interface NodeSelectorRequirement {
  key: string;
  operator: "In" | "NotIn" | "Exists" | "DoesNotExist";
  values?: string[];
}

export interface PodAffinityTerm {
  labelSelector?: Record<string, string>;
  topologyKey: string;
}

export interface TopologySpreadConstraint {
  maxSkew: number;
  topologyKey: string;
  whenUnsatisfiable: "DoNotSchedule" | "ScheduleAnyway";
  labelSelector?: Record<string, string>;
}

export interface Pod extends KubeObject {
  kind: "Pod";
  spec: {
    nodeName?: string;
    serviceAccountName?: string;
    nodeSelector?: Record<string, string>;
    securityContext?: PodSecurityContext;
    affinity?: {
      nodeAffinity?: {
        requiredDuringSchedulingIgnoredDuringExecution?: {
          nodeSelectorTerms: Array<{ matchExpressions?: NodeSelectorRequirement[] }>;
        };
      };
      podAffinity?: { requiredDuringSchedulingIgnoredDuringExecution?: PodAffinityTerm[] };
      podAntiAffinity?: { requiredDuringSchedulingIgnoredDuringExecution?: PodAffinityTerm[] };
    };
    topologySpreadConstraints?: TopologySpreadConstraint[];
    tolerations?: Array<{
      key?: string;
      operator?: string;
      value?: string;
      effect?: string;
    }>;
    containers: ContainerSpec[];
    initContainers?: ContainerSpec[];
    volumes?: Array<{
      name: string;
      persistentVolumeClaim?: { claimName: string };
      configMap?: { name: string };
      secret?: { secretName: string };
    }>;
  };
  status: {
    phase: PodPhase;
    message?: string;
    podIP?: string;
    conditions?: PodCondition[];
    usage?: { cpuMillicores: number; memoryBytes: number };
    containerStatuses?: ContainerStatus[];
    probeState?: Record<string, ProbeState>;
    initialized?: boolean;
    reason?: string;
    backoffUntil?: number;
  };
  logs?: string[];
}

export interface PodTemplate {
  labels: Record<string, string>;
  containers: ContainerSpec[];
  initContainers?: ContainerSpec[];
  serviceAccountName?: string;
  volumes?: Pod["spec"]["volumes"];
  affinity?: Pod["spec"]["affinity"];
  topologySpreadConstraints?: TopologySpreadConstraint[];
  nodeSelector?: Record<string, string>;
  tolerations?: Pod["spec"]["tolerations"];
  securityContext?: Pod["spec"]["securityContext"];
}

export interface KubeNamespace extends KubeObject {
  kind: "Namespace";
  status: {
    phase: "Active";
  };
}

export interface KubeStorageClass extends KubeObject {
  kind: "StorageClass";
  provisioner: string;
  reclaimPolicy: "Delete" | "Retain";
  volumeBindingMode: "Immediate" | "WaitForFirstConsumer";
  allowVolumeExpansion?: boolean;
}

export interface KubePersistentVolume extends KubeObject {
  kind: "PersistentVolume";
  spec: {
    capacity: { storage: string };
    accessModes: string[];
    storageClassName?: string;
    claimRef?: { namespace: string; name: string };
    reclaimPolicy?: "Delete" | "Retain";
  };
  status: {
    phase: "Available" | "Bound" | "Released";
  };
}

export interface KubePersistentVolumeClaim extends KubeObject {
  kind: "PersistentVolumeClaim";
  spec: {
    accessModes: string[];
    resources: { requests: { storage: string } };
    storageClassName?: string;
    volumeName?: string;
  };
  status: {
    phase: "Pending" | "Bound";
    capacity?: string;
  };
}

export interface NetworkPolicyPeer {
  podSelector?: Record<string, string>;
  namespaceSelector?: Record<string, string>;
  ipBlock?: { cidr: string; except?: string[] };
}

export interface NetworkPolicyPort {
  protocol?: string;
  port?: number | string;
}

export interface NetworkPolicyIngressRule {
  from?: NetworkPolicyPeer[];
  ports?: NetworkPolicyPort[];
}

export interface NetworkPolicyEgressRule {
  to?: NetworkPolicyPeer[];
  ports?: NetworkPolicyPort[];
}

export interface KubeNetworkPolicy extends KubeObject {
  kind: "NetworkPolicy";
  spec: {
    podSelector: Record<string, string>;
    policyTypes: string[];
    ingress?: NetworkPolicyIngressRule[];
    egress?: NetworkPolicyEgressRule[];
  };
}

export interface KubeServiceAccount extends KubeObject {
  kind: "ServiceAccount";
}

export interface KubeRole extends KubeObject {
  kind: "Role";
  rules: Array<{
    apiGroups: string[];
    resources: string[];
    verbs: string[];
  }>;
}

export interface KubeRoleBinding extends KubeObject {
  kind: "RoleBinding";
  roleRef: { kind: string; name: string };
  subjects: Array<{ kind: string; name: string; namespace?: string }>;
}

export interface KubeResourceQuota extends KubeObject {
  kind: "ResourceQuota";
  spec: { hard: Record<string, string> };
  status: { used?: Record<string, string> };
}

export interface KubeLimitRange extends KubeObject {
  kind: "LimitRange";
  spec: {
    limits: Array<{
      type: "Container";
      default?: { cpu?: string; memory?: string };
      defaultRequest?: { cpu?: string; memory?: string };
    }>;
  };
}

export interface KubePodDisruptionBudget extends KubeObject {
  kind: "PodDisruptionBudget";
  spec: {
    minAvailable?: number | string;
    maxUnavailable?: number | string;
    selector: Record<string, string>;
  };
  status: {
    currentHealthy: number;
    desiredHealthy: number;
    disruptionsAllowed: number;
  };
}

export interface KubeEvent extends KubeObject {
  kind: "Event";
  reason: string;
  message: string;
  type: "Normal" | "Warning";
  involvedObject: { kind: string; name: string; namespace?: string };
}

export interface KubeHelmRelease extends KubeObject {
  kind: "HelmRelease";
  chartName: string;
  chartVersion: string;
  appVersion?: string;
  status: string;
  history: Array<{
    revision: number;
    status: string;
    chart: string;
    description: string;
  }>;
}

export interface KubeApplication extends KubeObject {
  kind: "Application";
  source: {
    repoURL: string;
    path: string;
    revision?: string;
  };
  destination: {
    namespace: string;
    server?: string;
  };
  syncStatus: "Synced" | "OutOfSync";
  healthStatus: "Healthy" | "Progressing" | "Degraded";
  lastAppliedHash?: string;
}

export interface KubeWidget extends KubeObject {
  kind: "Widget";
  spec: {
    size: number;
    color: string;
  };
  status: {
    phase: "Ready";
  };
}

export interface HpaResourceMetric {
  type: "Resource";
  resource: {
    name: string;
    target: {
      type: "Utilization" | "AverageValue";
      averageUtilization?: number;
      averageValue?: string;
    };
  };
}

export interface HpaExternalMetric {
  type: "External";
  metric: { name: string };
  target: { type: "AverageValue"; averageValue: string };
}

export type HpaMetric = HpaResourceMetric | HpaExternalMetric;

export interface KubeHorizontalPodAutoscaler extends KubeObject {
  kind: "HorizontalPodAutoscaler";
  spec: {
    minReplicas: number;
    maxReplicas: number;
    scaleTargetRef: { kind: string; name: string };
    metrics?: HpaMetric[];
    behavior?: {
      scaleDown?: { stabilizationWindowSeconds?: number };
    };
  };
  status: {
    currentReplicas: number;
    desiredReplicas: number;
    currentCPUUtilization?: number;
    currentMemoryUtilization?: number;
    currentExternalMetric?: number;
    lastScaleTick?: number;
  };
}

export interface KubeConfigMap extends KubeObject {
  kind: "ConfigMap";
  data: Record<string, string>;
}

export interface KubeSecret extends KubeObject {
  kind: "Secret";
  type: "Opaque";
  data: Record<string, string>;
}

export interface KubeReplicaSet extends KubeObject {
  kind: "ReplicaSet";
  spec: {
    replicas: number;
    revision: number;
    template: PodTemplate;
  };
  status: {
    replicas: number;
    readyReplicas: number;
  };
}

export interface KubeDaemonSet extends KubeObject {
  kind: "DaemonSet";
  spec: {
    template: PodTemplate;
  };
  status: {
    desiredNumberScheduled: number;
    currentNumberScheduled: number;
    numberReady: number;
  };
}

export interface KubeStatefulSet extends KubeObject {
  kind: "StatefulSet";
  spec: {
    replicas: number;
    serviceName?: string;
    template: PodTemplate;
  };
  status: {
    replicas: number;
    readyReplicas: number;
  };
}

export interface KubeJob extends KubeObject {
  kind: "Job";
  spec: {
    completions: number;
    parallelism: number;
    template: PodTemplate;
  };
  status: {
    active: number;
    succeeded: number;
    failed: number;
    startTick?: number;
    completionTick?: number;
  };
}

export interface KubeCronJob extends KubeObject {
  kind: "CronJob";
  spec: {
    schedule: string;
    jobTemplate: {
      spec: {
        completions: number;
        parallelism: number;
        template: PodTemplate;
      };
    };
  };
  status: {
    lastScheduleTick?: number;
  };
}

export interface KubeDeployment extends KubeObject {
  kind: "Deployment";
  spec: {
    replicas: number;
    template: PodTemplate;
    strategy?: {
      type?: "RollingUpdate" | "Recreate";
      rollingUpdate?: {
        maxSurge?: number | string;
        maxUnavailable?: number | string;
      };
    };
  };
  status: {
    replicas: number;
    readyReplicas: number;
    updatedReplicas: number;
    availableReplicas: number;
  };
}

export interface IngressRule {
  host: string;
  path: string;
  serviceName: string;
  servicePort: number;
}

export interface KubeIngress extends KubeObject {
  kind: "Ingress";
  spec: {
    ingressClassName?: string;
    rules: IngressRule[];
    tls?: Array<{ hosts: string[]; secretName?: string }>;
  };
}

export interface KubeGatewayClass extends KubeObject {
  kind: "GatewayClass";
  spec: {
    controllerName: string;
  };
}

export interface GatewayListener {
  name: string;
  protocol: string;
  port: number;
  hostname?: string;
  tls?: {
    mode?: string;
    certificateRefs?: Array<{ name: string; kind?: string }>;
  };
}

export interface KubeGateway extends KubeObject {
  kind: "Gateway";
  spec: {
    gatewayClassName: string;
    listeners: GatewayListener[];
  };
}

export interface HTTPRouteRule {
  matches?: Array<{
    path?: {
      type?: string;
      value: string;
    };
  }>;
  backendRefs: Array<{
    name: string;
    port: number;
    weight?: number;
  }>;
}

export interface KubeHTTPRoute extends KubeObject {
  kind: "HTTPRoute";
  spec: {
    parentRefs: Array<{ name: string; namespace?: string }>;
    hostnames?: string[];
    rules: HTTPRouteRule[];
  };
}

export type ServiceType = "ClusterIP" | "NodePort" | "LoadBalancer";

export interface KubeService extends KubeObject {
  kind: "Service";
  spec: {
    type: ServiceType;
    selector: Record<string, string>;
    ports: Array<{
      port: number;
      targetPort: number;
      nodePort?: number;
    }>;
    clusterIP: string;
  };
}

export interface ScenarioNode {
  name: string;
  cpu?: string;
  memory?: string;
  labels?: Record<string, string>;
  taints?: NodeTaint[];
  unschedulable?: boolean;
}

export interface Scenario {
  nodes: ScenarioNode[];
  objects?: unknown[];
  files?: Record<string, string>;
}

export interface EditTarget {
  kind: string;
  name: string;
  namespace: string;
  filename: string;
  yaml: string;
}

export interface CommandResult {
  ok: boolean;
  output: string;
  editTarget?: EditTarget;
}

export type SimEvent =
  | { type: "pod.created"; tick: number; pod: Pod }
  | { type: "pod.scheduled"; tick: number; pod: Pod }
  | { type: "pod.running"; tick: number; pod: Pod }
  | { type: "pod.deleted"; tick: number; pod: Pod };
