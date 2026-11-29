import { isPodReady, matchesLabels } from "../selectors";
import type {
  KubeNamespace,
  KubeNetworkPolicy,
  KubeService,
  NetworkPolicyPeer,
  NetworkPolicyPort,
  Pod,
} from "../types";
import type { EngineContext } from "./context";
import { ipInCidr } from "./helpers";

export function ingressAllowed(
  ctx: EngineContext,
  target: Pod,
  source: Pod,
  port: number,
): boolean {
  const ingressPolicies = policiesFor(ctx, target).filter((policy) =>
    policyType(policy, "Ingress"),
  );
  const ingressAllowed =
    ingressPolicies.length === 0 ||
    ingressPolicies.some((policy) =>
      (policy.spec.ingress ?? []).some((rule) => {
        if (!policyPortMatches(rule.ports, port)) {
          return false;
        }
        return (
          rule.from === undefined ||
          rule.from.some((peer) => peerMatches(ctx, peer, source, target.metadata.namespace))
        );
      }),
    );
  if (!ingressAllowed) {
    return false;
  }

  const egressPolicies = policiesFor(ctx, source).filter((policy) => policyType(policy, "Egress"));
  return (
    egressPolicies.length === 0 ||
    egressPolicies.some((policy) =>
      (policy.spec.egress ?? []).some((rule) => {
        if (!policyPortMatches(rule.ports, port)) {
          return false;
        }
        return (
          rule.to === undefined ||
          rule.to.some((peer) => peerMatches(ctx, peer, target, source.metadata.namespace))
        );
      }),
    )
  );
}

const SYNTHETIC_DNS_POD: Pod = {
  apiVersion: "v1",
  kind: "Pod",
  metadata: {
    name: "coredns",
    namespace: "kube-system",
    labels: { "k8s-app": "kube-dns" },
    uid: "synthetic-coredns",
    resourceVersion: 0,
    creationTick: 0,
  },
  spec: { containers: [{ name: "coredns", image: "coredns" }] },
  status: { phase: "Running", podIP: "10.96.0.10" },
};

export function egressDnsAllowed(ctx: EngineContext, source: Pod): boolean {
  const egressPolicies = policiesFor(ctx, source).filter((policy) => policyType(policy, "Egress"));
  if (egressPolicies.length === 0) {
    return true;
  }
  return egressPolicies.some((policy) =>
    (policy.spec.egress ?? []).some((rule) => {
      if (!policyPortMatches(rule.ports, 53)) {
        return false;
      }
      return (
        rule.to === undefined ||
        rule.to.some((peer) => peerMatches(ctx, peer, SYNTHETIC_DNS_POD, source.metadata.namespace))
      );
    }),
  );
}

function policyPortMatches(ports: NetworkPolicyPort[] | undefined, port: number): boolean {
  if (ports === undefined) {
    return true;
  }
  if (ports.length === 0) {
    return false;
  }
  return ports.some((entry) => entry.port === undefined || Number(entry.port) === port);
}

function policiesFor(ctx: EngineContext, pod: Pod): KubeNetworkPolicy[] {
  return ctx.store
    .list<KubeNetworkPolicy>("NetworkPolicy", pod.metadata.namespace)
    .filter(
      (policy) =>
        Object.keys(policy.spec.podSelector).length === 0 ||
        matchesLabels(pod.metadata.labels, policy.spec.podSelector),
    );
}

function policyType(policy: KubeNetworkPolicy, type: "Ingress" | "Egress"): boolean {
  if (policy.spec.policyTypes !== undefined) {
    return policy.spec.policyTypes.includes(type);
  }
  return type === "Ingress" ? policy.spec.ingress !== undefined : policy.spec.egress !== undefined;
}

function peerMatches(
  ctx: EngineContext,
  peer: NetworkPolicyPeer,
  pod: Pod,
  namespace: string,
): boolean {
  if (
    peer.podSelector !== undefined &&
    (peer.podSelector === null ||
      !matchesLabels(pod.metadata.labels, peer.podSelector) ||
      (peer.namespaceSelector === undefined && pod.metadata.namespace !== namespace))
  ) {
    return false;
  }
  if (peer.namespaceSelector !== undefined) {
    const podNamespace = ctx.store.get<KubeNamespace>("Namespace", pod.metadata.namespace, "");
    if (
      podNamespace === undefined
        ? Object.keys(peer.namespaceSelector).length > 0
        : !matchesLabels(podNamespace.metadata.labels, peer.namespaceSelector)
    ) {
      return false;
    }
  }
  if (peer.ipBlock !== undefined) {
    if (pod.status.podIP === undefined || !ipInCidr(pod.status.podIP, peer.ipBlock.cidr)) {
      return false;
    }
    if (peer.ipBlock.except?.some((cidr) => ipInCidr(pod.status.podIP ?? "", cidr)) === true) {
      return false;
    }
  }
  return true;
}

export function servicePods(ctx: EngineContext, service: KubeService): Pod[] {
  const selector = service.spec.selector ?? {};
  if (Object.keys(selector).length === 0) {
    return [];
  }

  return ctx.store
    .list<Pod>("Pod", service.metadata.namespace)
    .filter((pod) => isPodReady(pod) && matchesLabels(pod.metadata.labels, selector));
}
