import {
  isPodReady,
  type KubeConfigMap,
  type KubeDeployment,
  type KubeGateway,
  type KubeGatewayClass,
  type KubeHTTPRoute,
  type KubeIngress,
  type KubeNode,
  type KubeReplicaSet,
  type KubeSecret,
  type KubeService,
  type Pod,
  type SimEngine,
} from "@kubelab/sim";

export interface ClusterSnapshot {
  tick: number;
  nodes: KubeNode[];
  deployments: KubeDeployment[];
  replicaSets: KubeReplicaSet[];
  pods: Pod[];
  services: KubeService[];
  ingresses: KubeIngress[];
  gatewayClasses: KubeGatewayClass[];
  gateways: KubeGateway[];
  httpRoutes: KubeHTTPRoute[];
  configMaps: KubeConfigMap[];
  secrets: KubeSecret[];
}

export interface ChangeScene {
  id: number;
  command: string;
  frames: ClusterSnapshot[];
}

export function captureSnapshot(engine: SimEngine): ClusterSnapshot {
  return {
    tick: engine.clock.tick,
    nodes: engine.store.list<KubeNode>("Node"),
    deployments: engine.store.list<KubeDeployment>("Deployment"),
    replicaSets: engine.store.list<KubeReplicaSet>("ReplicaSet"),
    pods: engine.store.list<Pod>("Pod"),
    services: engine.store.list<KubeService>("Service"),
    ingresses: engine.store.list<KubeIngress>("Ingress"),
    gatewayClasses: engine.store.list<KubeGatewayClass>("GatewayClass"),
    gateways: engine.store.list<KubeGateway>("Gateway"),
    httpRoutes: engine.store.list<KubeHTTPRoute>("HTTPRoute"),
    configMaps: engine.store.list<KubeConfigMap>("ConfigMap"),
    secrets: engine.store.list<KubeSecret>("Secret"),
  };
}

function signature(snapshot: ClusterSnapshot): string {
  return JSON.stringify({
    nodes: snapshot.nodes.map((node) => [
      node.metadata.name,
      node.status.ready,
      node.spec?.unschedulable === true,
      node.spec?.version,
      node.spec?.taints,
    ]),
    pods: snapshot.pods.map((pod) => [
      pod.metadata.namespace,
      pod.metadata.name,
      pod.status.phase,
      pod.spec.nodeName,
      isPodReady(pod),
    ]),
    deployments: snapshot.deployments.map((deployment) => [
      deployment.metadata.namespace,
      deployment.metadata.name,
      deployment.spec.replicas,
      deployment.status.readyReplicas,
      deployment.status.updatedReplicas,
      deployment.spec.template.containers.map((container) => [
        container.image,
        container.env,
        container.envFrom,
      ]),
    ]),
    replicaSets: snapshot.replicaSets.map((replicaSet) => [
      replicaSet.metadata.namespace,
      replicaSet.metadata.name,
      replicaSet.spec.revision,
      replicaSet.spec.replicas,
    ]),
    services: snapshot.services.map((service) => [
      service.metadata.namespace,
      service.metadata.name,
      service.spec.type,
      service.spec.clusterIP,
      service.spec.selector,
      service.spec.ports,
    ]),
    ingresses: snapshot.ingresses.map((ingress) => [
      ingress.metadata.namespace,
      ingress.metadata.name,
      ingress.spec.rules,
    ]),
    gatewayClasses: snapshot.gatewayClasses.map((gatewayClass) => [
      gatewayClass.metadata.name,
      gatewayClass.spec?.controllerName,
    ]),
    gateways: snapshot.gateways.map((gateway) => [
      gateway.metadata.namespace,
      gateway.metadata.name,
      gateway.spec?.gatewayClassName,
      gateway.spec?.listeners,
    ]),
    httpRoutes: snapshot.httpRoutes.map((route) => [
      route.metadata.namespace,
      route.metadata.name,
      route.spec?.parentRefs,
      route.spec?.hostnames,
      route.spec?.rules,
    ]),
    configMaps: snapshot.configMaps.map((configMap) => [
      configMap.metadata.namespace,
      configMap.metadata.name,
      configMap.data,
    ]),
    secrets: snapshot.secrets.map((secret) => [
      secret.metadata.namespace,
      secret.metadata.name,
      Object.keys(secret.data),
    ]),
  });
}

export function snapshotChanged(left: ClusterSnapshot, right: ClusterSnapshot): boolean {
  return signature(left) !== signature(right);
}
