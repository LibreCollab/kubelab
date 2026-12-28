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
  matchesLabels,
  type Pod,
  type SimEngine,
} from "@kubelab/sim";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import styles from "./cluster-map.module.scss";

const MAX_VISIBLE_PODS = 10;

interface InspectedResource {
  resource: "node" | "pod" | "deployment" | "service" | "gateway" | "httproute";
  name: string;
  namespace: string;
}

export interface ClusterMapProps {
  engine?: SimEngine;
  nodes: KubeNode[];
  deployments: KubeDeployment[];
  replicaSets: KubeReplicaSet[];
  pods: Pod[];
  services: KubeService[];
  ingresses: KubeIngress[];
  gatewayClasses?: KubeGatewayClass[];
  gateways?: KubeGateway[];
  httpRoutes?: KubeHTTPRoute[];
  configMaps: KubeConfigMap[];
  secrets: KubeSecret[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function key(namespace: string, name: string): string {
  return `${namespace}/${name}`;
}

function makeKeyDisambiguator(): (base: string) => string {
  const counts = new Map<string, number>();
  return (base: string) => {
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    return seen === 0 ? base : `${base}#${seen}`;
  };
}

function objectName(object: { metadata: { name: string; namespace: string } }): string {
  return object.metadata.namespace === "default"
    ? object.metadata.name
    : `${object.metadata.namespace}/${object.metadata.name}`;
}

function podState(pod: Pod): string {
  if (isPodReady(pod)) {
    return "running";
  }
  return pod.status.phase === "Running" ? "not-ready" : pod.status.phase.toLowerCase();
}

function selectorLabel(selector: Record<string, string>): string {
  const entries = Object.entries(selector).sort(([left], [right]) => left.localeCompare(right));
  return entries.length === 0
    ? "no selector"
    : entries.map(([name, value]) => `${name}=${value}`).join(",");
}

function PodChips({ pods, onSelectPod }: { pods: Pod[]; onSelectPod?: (pod: Pod) => void }) {
  const visible = pods.slice(0, MAX_VISIBLE_PODS);
  const hidden = pods.length - visible.length;

  if (pods.length === 0) {
    return <span className={styles.noPods}>no pods</span>;
  }

  return (
    <ul className={styles.pods} aria-label={`${pods.length} pods`}>
      {visible.map((pod) => (
        <li
          key={key(pod.metadata.namespace, pod.metadata.name)}
          className={styles.pod}
          data-map-pod
          data-state={podState(pod)}
          title={`${pod.metadata.name} · ${pod.status.phase}`}
        >
          {onSelectPod !== undefined ? (
            <button
              type="button"
              className={styles.podButton}
              data-testid={`cluster-pod-${pod.metadata.name}`}
              onClick={() => onSelectPod(pod)}
            >
              <span className={styles.podDot} aria-hidden="true" />
              <span className={styles.podName}>{pod.metadata.name}</span>
              <span className={styles.srOnly}>{pod.status.phase}</span>
            </button>
          ) : (
            <>
              <span className={styles.podDot} aria-hidden="true" />
              <span className={styles.podName}>{pod.metadata.name}</span>
              <span className={styles.srOnly}>{pod.status.phase}</span>
            </>
          )}
        </li>
      ))}
      {hidden > 0 ? <li className={styles.more}>+{hidden}</li> : null}
    </ul>
  );
}

function ReplicaSetRow({
  replicaSet,
  pods,
  onSelectPod,
}: {
  replicaSet: KubeReplicaSet;
  pods: Pod[];
  onSelectPod?: (pod: Pod) => void;
}) {
  const ready = pods.filter(isPodReady).length;
  const state =
    replicaSet.spec.replicas === 0
      ? "retired"
      : ready >= replicaSet.spec.replicas
        ? "ready"
        : "progressing";

  return (
    <div
      className={styles.replicaSet}
      data-object="replicaset"
      data-testid={`cluster-replicaset-${replicaSet.metadata.name}`}
      data-state={state}
    >
      <div className={styles.replicaSetHead}>
        <span>r{replicaSet.spec.revision}</span>
        <span className={styles.hash}>
          {replicaSet.metadata.labels["pod-template-hash"] ?? "hash"}
        </span>
        <span className={styles.count}>
          {ready}/{replicaSet.spec.replicas}
        </span>
        <span className={styles.srOnly}>{state}</span>
      </div>
      <PodChips pods={pods} {...(onSelectPod === undefined ? {} : { onSelectPod })} />
    </div>
  );
}

export function ClusterMap({
  engine,
  nodes,
  deployments,
  replicaSets,
  pods,
  services,
  ingresses,
  gatewayClasses = [],
  gateways = [],
  httpRoutes = [],
  configMaps,
  secrets,
  open,
  onOpenChange,
}: ClusterMapProps) {
  const statusRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const [selectedResource, setSelectedResource] = useState<InspectedResource | null>(null);
  const [inspectTab, setInspectTab] = useState<"describe" | "logs">("describe");
  const [copiedCommand, setCopiedCommand] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    void engine;
    setSelectedResource(null);
    setInspectTab("describe");
    setCopiedCommand(false);
  }, [engine]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const resourceExists =
    selectedResource !== null &&
    ((selectedResource.resource === "node" &&
      nodes.some((node) => node.metadata.name === selectedResource.name)) ||
      (selectedResource.resource === "pod" &&
        pods.some(
          (pod) =>
            pod.metadata.name === selectedResource.name &&
            pod.metadata.namespace === selectedResource.namespace,
        )) ||
      (selectedResource.resource === "deployment" &&
        deployments.some(
          (deployment) =>
            deployment.metadata.name === selectedResource.name &&
            deployment.metadata.namespace === selectedResource.namespace,
        )) ||
      (selectedResource.resource === "service" &&
        services.some(
          (service) =>
            service.metadata.name === selectedResource.name &&
            service.metadata.namespace === selectedResource.namespace,
        )) ||
      (selectedResource.resource === "gateway" &&
        gateways.some(
          (gateway) =>
            gateway.metadata.name === selectedResource.name &&
            gateway.metadata.namespace === selectedResource.namespace,
        )) ||
      (selectedResource.resource === "httproute" &&
        httpRoutes.some(
          (route) =>
            route.metadata.name === selectedResource.name &&
            route.metadata.namespace === selectedResource.namespace,
        )));

  const activeResource = resourceExists ? selectedResource : null;

  const selectResource = (target: InspectedResource) => {
    setSelectedResource(target);
    setInspectTab("describe");
    setCopiedCommand(false);
  };

  const handleSelectPod =
    engine === undefined
      ? undefined
      : (pod: Pod) =>
          selectResource({
            resource: "pod",
            name: pod.metadata.name,
            namespace: pod.metadata.namespace,
          });

  const inspectCommand = (() => {
    if (activeResource === null) {
      return "";
    }
    const nsFlag =
      activeResource.resource !== "node" && activeResource.namespace !== "default"
        ? ` -n ${activeResource.namespace}`
        : "";
    if (activeResource.resource === "pod" && inspectTab === "logs") {
      return `kubectl logs ${activeResource.name}${nsFlag}`;
    }
    return `kubectl describe ${activeResource.resource} ${activeResource.name}${nsFlag}`;
  })();

  const inspectOutput =
    engine !== undefined && inspectCommand.length > 0 ? engine.inspect(inspectCommand).output : "";

  const copyInspectCommand = async () => {
    if (inspectCommand.length === 0 || navigator.clipboard === undefined) {
      return;
    }
    try {
      await navigator.clipboard.writeText(inspectCommand);
      setCopiedCommand(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedCommand(false);
        copyTimerRef.current = null;
      }, 1500);
    } catch {
      // Clipboard may be unavailable.
    }
  };

  useEffect(() => {
    if (!open) {
      return;
    }
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    const focusable = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onOpenChangeRef.current(false);
        return;
      }
      if (event.key !== "Tab") {
        return;
      }
      const elements = focusable();
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (first === undefined || last === undefined) {
        return;
      }
      if (!dialog?.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const first = focusable()[0];
    first?.focus();
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKey);
      if (previousFocus !== null && document.contains(previousFocus)) {
        previousFocus.focus();
      } else {
        statusRef.current?.focus();
      }
    };
  }, [open]);

  const replicaSetsByDeployment = new Map<string, KubeReplicaSet[]>();
  const replicaSetKeys = new Set<string>();
  for (const replicaSet of replicaSets) {
    const deploymentName = replicaSet.metadata.labels.deployment;
    const hash = replicaSet.metadata.labels["pod-template-hash"];
    if (deploymentName === undefined || hash === undefined) {
      continue;
    }
    const grouping = key(replicaSet.metadata.namespace, deploymentName);
    const existing = replicaSetsByDeployment.get(grouping) ?? [];
    existing.push(replicaSet);
    replicaSetsByDeployment.set(grouping, existing);
    replicaSetKeys.add(key(replicaSet.metadata.namespace, `${deploymentName}/${hash}`));
  }

  const podsByReplicaSet = new Map<string, Pod[]>();
  const managedPods = new Set<string>();
  for (const pod of pods) {
    const deploymentName = pod.metadata.labels.deployment;
    const hash = pod.metadata.labels["pod-template-hash"];
    if (deploymentName === undefined || hash === undefined) {
      continue;
    }
    const grouping = key(pod.metadata.namespace, `${deploymentName}/${hash}`);
    if (!replicaSetKeys.has(grouping)) {
      continue;
    }
    const existing = podsByReplicaSet.get(grouping) ?? [];
    existing.push(pod);
    podsByReplicaSet.set(grouping, existing);
    managedPods.add(key(pod.metadata.namespace, pod.metadata.name));
  }

  const standalonePods = pods.filter(
    (pod) => !managedPods.has(key(pod.metadata.namespace, pod.metadata.name)),
  );
  const runningPods = pods.filter(isPodReady).length;
  const pendingPods = pods.filter((pod) => pod.status.phase === "Pending").length;
  const readyNodes = nodes.filter((node) => node.status.ready).length;
  const hasWorkloads = deployments.length > 0 || standalonePods.length > 0;
  const hasRouting =
    services.length > 0 || ingresses.length > 0 || gateways.length > 0 || httpRoutes.length > 0;
  const hasConfig = configMaps.length > 0 || secrets.length > 0;
  const hasResources = hasWorkloads || hasRouting || hasConfig;

  const clusterState =
    readyNodes < nodes.length ? "not-ready" : pendingPods > 0 ? "pending" : "ready";
  const gatewaySummary =
    gateways.length > 0 || httpRoutes.length > 0
      ? ` · ${gateways.length} gw · ${httpRoutes.length} route${httpRoutes.length === 1 ? "" : "s"}`
      : "";
  const summary = `${pods.length} pod${pods.length === 1 ? "" : "s"} · ${services.length} svc${gatewaySummary}`;

  return (
    <>
      <button
        ref={statusRef}
        type="button"
        className={styles.statusChip}
        data-testid="cluster-status"
        data-state={clusterState}
        data-pods={pods.length}
        data-running={runningPods}
        data-deployments={deployments.length}
        data-services={services.length}
        data-ingresses={ingresses.length}
        data-gateways={gateways.length}
        data-httproutes={httpRoutes.length}
        data-configmaps={configMaps.length}
        data-secrets={secrets.length}
        aria-label={`Open cluster state: ${summary}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="cluster-drawer"
        onClick={() => onOpenChange(true)}
      >
        <span className={styles.statusDot} aria-hidden="true" />
        <span>{summary}</span>
      </button>

      {open
        ? createPortal(
            <>
              <div
                className={styles.scrim}
                aria-hidden="true"
                onClick={() => onOpenChange(false)}
              />
              <aside
                ref={dialogRef}
                id="cluster-drawer"
                className={styles.popup}
                role="dialog"
                aria-modal="true"
                aria-label="Live cluster state"
                data-testid="cluster-map"
                data-pods={pods.length}
                data-running={runningPods}
                data-deployments={deployments.length}
                data-services={services.length}
                data-ingresses={ingresses.length}
                data-gateways={gateways.length}
                data-httproutes={httpRoutes.length}
                data-configmaps={configMaps.length}
                data-secrets={secrets.length}
              >
                <div className={styles.mapHead}>
                  <div>
                    <h2>Cluster state</h2>
                    <p>
                      {readyNodes}/{nodes.length} nodes · {pods.length} pods · {services.length} svc
                      {ingresses.length > 0 ? ` · ${ingresses.length} ingress` : ""}
                      {gatewaySummary}
                    </p>
                  </div>
                  <div className={styles.headActions}>
                    <div className={styles.legend} aria-hidden="true">
                      <span data-tone="running">running</span>
                      <span data-tone="pending">pending</span>
                      <span data-tone="retired">retired</span>
                    </div>
                    <button
                      type="button"
                      className={styles.closeButton}
                      aria-label="Close cluster state"
                      onClick={() => onOpenChange(false)}
                    >
                      Close
                    </button>
                  </div>
                </div>
                <section className={styles.mapBody} aria-label="Cluster resources">
                  {engine !== undefined && activeResource !== null ? (
                    <section
                      className={styles.inspector}
                      data-testid="cluster-inspector"
                      aria-label={`Inspecting ${activeResource.resource} ${activeResource.name}`}
                    >
                      <div className={styles.inspectorHead}>
                        <div className={styles.inspectorTabs}>
                          <button
                            type="button"
                            className={styles.inspectorTab}
                            data-active={inspectTab === "describe"}
                            aria-pressed={inspectTab === "describe"}
                            onClick={() => setInspectTab("describe")}
                          >
                            Describe
                          </button>
                          {activeResource.resource === "pod" ? (
                            <button
                              type="button"
                              className={styles.inspectorTab}
                              data-active={inspectTab === "logs"}
                              aria-pressed={inspectTab === "logs"}
                              onClick={() => setInspectTab("logs")}
                            >
                              Logs
                            </button>
                          ) : null}
                          <code className={styles.inspectorCmd}>{inspectCommand}</code>
                        </div>
                        <div className={styles.inspectorActions}>
                          <button
                            type="button"
                            className={styles.inspectorBtn}
                            onClick={() => void copyInspectCommand()}
                          >
                            {copiedCommand ? "Copied" : "Copy command"}
                          </button>
                          <button
                            type="button"
                            className={styles.inspectorBtn}
                            onClick={() => setSelectedResource(null)}
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable code output must be keyboard-focusable */}
                      <pre className={styles.inspectorOutput} tabIndex={0}>
                        {inspectOutput}
                      </pre>
                    </section>
                  ) : null}
                  <div className={styles.nodes}>
                    {nodes.map((node) => {
                      const assigned = pods.filter(
                        (pod) => pod.spec.nodeName === node.metadata.name,
                      ).length;
                      const nodeBody = (
                        <>
                          <span className={styles.nodeDot} aria-hidden="true" />
                          <span className={styles.nodeName}>{node.metadata.name}</span>
                          <span className={styles.nodeMeta}>
                            {assigned} pod{assigned === 1 ? "" : "s"} ·{" "}
                            {node.status.allocatable.cpu} CPU · {node.status.allocatable.memory}
                          </span>
                          <span className={styles.srOnly}>
                            {node.status.ready ? "Ready" : "Not ready"}
                          </span>
                        </>
                      );
                      if (engine === undefined) {
                        return (
                          <div
                            key={node.metadata.name}
                            className={styles.node}
                            data-testid={`cluster-node-${node.metadata.name}`}
                            data-state={node.status.ready ? "ready" : "not-ready"}
                          >
                            {nodeBody}
                          </div>
                        );
                      }
                      return (
                        <button
                          key={node.metadata.name}
                          type="button"
                          className={styles.node}
                          data-testid={`cluster-node-${node.metadata.name}`}
                          data-state={node.status.ready ? "ready" : "not-ready"}
                          onClick={() =>
                            selectResource({
                              resource: "node",
                              name: node.metadata.name,
                              namespace: "",
                            })
                          }
                        >
                          {nodeBody}
                        </button>
                      );
                    })}
                  </div>

                  {!hasResources ? (
                    <div className={styles.empty}>
                      <strong>No workloads yet</strong>
                      <span>
                        Run <code>kubectl run web --image=nginx</code> or create a Deployment to
                        populate the graph.
                      </span>
                    </div>
                  ) : null}

                  {hasWorkloads ? (
                    <section className={styles.group} aria-label="Workloads">
                      <div className={styles.sectionHead}>
                        <span>Workloads</span>
                        <span>
                          {runningPods} running{pendingPods > 0 ? ` · ${pendingPods} pending` : ""}
                        </span>
                      </div>
                      <div className={styles.cards}>
                        {deployments.map((deployment) => {
                          const replicaSetsForDeployment = [
                            ...(replicaSetsByDeployment.get(
                              key(deployment.metadata.namespace, deployment.metadata.name),
                            ) ?? []),
                          ].sort((left, right) => right.spec.revision - left.spec.revision);
                          const deploymentPods = pods.filter(
                            (pod) =>
                              pod.metadata.namespace === deployment.metadata.namespace &&
                              pod.metadata.labels.deployment === deployment.metadata.name,
                          );
                          const ready = deployment.status.readyReplicas;
                          const state =
                            deployment.spec.replicas === 0
                              ? "retired"
                              : ready >= deployment.spec.replicas
                                ? "ready"
                                : "progressing";

                          return (
                            <article
                              key={key(deployment.metadata.namespace, deployment.metadata.name)}
                              className={styles.deployment}
                              data-object="deployment"
                              data-testid={`cluster-deployment-${deployment.metadata.name}`}
                              data-state={state}
                            >
                              <div className={styles.deploymentHead}>
                                <div>
                                  <span className={styles.kind}>Deployment</span>
                                  {engine !== undefined ? (
                                    <button
                                      type="button"
                                      className={styles.podButton}
                                      onClick={() =>
                                        selectResource({
                                          resource: "deployment",
                                          name: deployment.metadata.name,
                                          namespace: deployment.metadata.namespace,
                                        })
                                      }
                                    >
                                      <strong>{objectName(deployment)}</strong>
                                    </button>
                                  ) : (
                                    <strong>{objectName(deployment)}</strong>
                                  )}
                                </div>
                                <span className={styles.count}>
                                  {ready}/{deployment.spec.replicas}
                                </span>
                              </div>
                              <p className={styles.image}>
                                {deployment.spec.template.containers
                                  .map((container) => container.image)
                                  .join(", ")}
                              </p>
                              <span className={styles.srOnly}>{state}</span>
                              <div className={styles.replicaSets}>
                                {replicaSetsForDeployment.length === 0 ? (
                                  <span className={styles.waiting}>waiting for ReplicaSet</span>
                                ) : (
                                  replicaSetsForDeployment.map((replicaSet) => (
                                    <ReplicaSetRow
                                      key={key(
                                        replicaSet.metadata.namespace,
                                        replicaSet.metadata.name,
                                      )}
                                      replicaSet={replicaSet}
                                      {...(handleSelectPod === undefined
                                        ? {}
                                        : { onSelectPod: handleSelectPod })}
                                      pods={
                                        podsByReplicaSet.get(
                                          key(
                                            replicaSet.metadata.namespace,
                                            `${replicaSet.metadata.labels.deployment}/${replicaSet.metadata.labels["pod-template-hash"]}`,
                                          ),
                                        ) ?? []
                                      }
                                    />
                                  ))
                                )}
                              </div>
                              {deploymentPods.length === 0 ? (
                                <span className={styles.waiting}>no pods scheduled</span>
                              ) : null}
                            </article>
                          );
                        })}

                        {standalonePods.length > 0 ? (
                          <article
                            className={styles.deployment}
                            data-object="pods"
                            data-testid="cluster-standalone-pods"
                            data-state={standalonePods.every(isPodReady) ? "ready" : "progressing"}
                          >
                            <div className={styles.deploymentHead}>
                              <div>
                                <span className={styles.kind}>Pods</span>
                                <strong>standalone</strong>
                              </div>
                              <span className={styles.count}>
                                {standalonePods.filter(isPodReady).length}/{standalonePods.length}
                              </span>
                            </div>
                            <PodChips
                              pods={standalonePods}
                              {...(handleSelectPod === undefined
                                ? {}
                                : { onSelectPod: handleSelectPod })}
                            />
                          </article>
                        ) : null}
                      </div>
                    </section>
                  ) : null}

                  {hasRouting ? (
                    <section className={styles.group} aria-label="Routing">
                      <div className={styles.sectionHead}>
                        <span>Routing</span>
                        <span>
                          {gateways.length > 0 || httpRoutes.length > 0
                            ? `${gateways.length} gw · ${httpRoutes.length} route${httpRoutes.length === 1 ? "" : "s"} · `
                            : ""}
                          {ingresses.length} ingress · {services.length} services
                        </span>
                      </div>
                      <div className={styles.cards}>
                        {gateways.map((gateway) => {
                          const className = gateway.spec?.gatewayClassName;
                          const programmed =
                            className !== undefined &&
                            gatewayClasses.some(
                              (candidate) => candidate.metadata.name === className,
                            );
                          const listeners = gateway.spec?.listeners ?? [];
                          const nextListenerKey = makeKeyDisambiguator();
                          return (
                            <article
                              key={key(gateway.metadata.namespace, gateway.metadata.name)}
                              className={`${styles.service} ${styles.gateway}`}
                              data-object="gateway"
                              data-programmed={programmed ? "true" : "false"}
                              data-testid={`cluster-gateway-${gateway.metadata.name}`}
                            >
                              <div className={styles.deploymentHead}>
                                <div>
                                  <span className={styles.kind}>Gateway</span>
                                  {engine !== undefined ? (
                                    <button
                                      type="button"
                                      className={styles.podButton}
                                      onClick={() =>
                                        selectResource({
                                          resource: "gateway",
                                          name: gateway.metadata.name,
                                          namespace: gateway.metadata.namespace,
                                        })
                                      }
                                    >
                                      <strong>{objectName(gateway)}</strong>
                                    </button>
                                  ) : (
                                    <strong>{objectName(gateway)}</strong>
                                  )}
                                </div>
                                <span
                                  className={styles.routeStatus}
                                  data-status={programmed ? "ok" : "error"}
                                >
                                  {programmed ? "Programmed" : "Unprogrammed"}
                                </span>
                              </div>
                              <p className={styles.selector}>class: {className || "<none>"}</p>
                              {listeners.length === 0 ? (
                                <p className={styles.selector}>no listeners</p>
                              ) : (
                                listeners.map((listener) => {
                                  const tlsSecret = listener.tls?.certificateRefs?.[0]?.name;
                                  return (
                                    <p
                                      key={nextListenerKey(
                                        `${listener.name}-${listener.protocol}-${listener.port}-${tlsSecret ?? ""}`,
                                      )}
                                      className={styles.selector}
                                    >
                                      {listener.protocol}:{listener.port}
                                      {tlsSecret !== undefined ? ` · TLS (${tlsSecret})` : ""}
                                    </p>
                                  );
                                })
                              )}
                            </article>
                          );
                        })}

                        {httpRoutes.map((route) => {
                          const parentRef = route.spec?.parentRefs?.[0];
                          const parentNs = parentRef?.namespace ?? route.metadata.namespace;
                          const parentGateway =
                            parentRef === undefined
                              ? undefined
                              : gateways.find(
                                  (candidate) =>
                                    candidate.metadata.namespace === parentNs &&
                                    candidate.metadata.name === parentRef.name,
                                );
                          const parentProgrammed =
                            parentGateway !== undefined &&
                            Boolean(parentGateway.spec?.gatewayClassName) &&
                            gatewayClasses.some(
                              (candidate) =>
                                candidate.metadata.name === parentGateway.spec?.gatewayClassName,
                            );
                          const attached = parentGateway !== undefined && parentProgrammed;
                          const parentLabel =
                            parentGateway === undefined
                              ? ""
                              : parentNs !== route.metadata.namespace
                                ? `${parentNs}/${parentGateway.metadata.name}`
                                : parentGateway.metadata.name;
                          const hostLabel = (route.spec?.hostnames ?? []).join(", ") || "*";
                          const rules = route.spec?.rules ?? [];
                          const nextRuleKey = makeKeyDisambiguator();
                          return (
                            <article
                              key={key(route.metadata.namespace, route.metadata.name)}
                              className={`${styles.service} ${styles.httpRoute}`}
                              data-object="httproute"
                              data-attached={attached ? "true" : "false"}
                              data-testid={`cluster-httproute-${route.metadata.name}`}
                            >
                              <div className={styles.deploymentHead}>
                                <div>
                                  <span className={styles.kind}>HTTPRoute</span>
                                  {engine !== undefined ? (
                                    <button
                                      type="button"
                                      className={styles.podButton}
                                      onClick={() =>
                                        selectResource({
                                          resource: "httproute",
                                          name: route.metadata.name,
                                          namespace: route.metadata.namespace,
                                        })
                                      }
                                    >
                                      <strong>{objectName(route)}</strong>
                                    </button>
                                  ) : (
                                    <strong>{objectName(route)}</strong>
                                  )}
                                </div>
                                <span
                                  className={styles.routeStatus}
                                  data-status={attached ? "ok" : "error"}
                                >
                                  {parentGateway === undefined
                                    ? "502 No Gateway"
                                    : parentProgrammed
                                      ? `→ ${parentLabel}`
                                      : "502 Unprogrammed"}
                                </span>
                              </div>
                              {rules.length === 0 ? (
                                <p className={styles.selector}>no rules</p>
                              ) : (
                                rules.map((rule) => {
                                  const pathLabel =
                                    (rule.matches ?? [])
                                      .map((match) => match.path?.value ?? "/")
                                      .join(", ") || "/";
                                  const activeBackends = [...(rule.backendRefs ?? [])]
                                    .filter((ref) => (ref.weight ?? 1) > 0)
                                    .sort(
                                      (left, right) => (right.weight ?? 1) - (left.weight ?? 1),
                                    );
                                  const backendRef = activeBackends[0];
                                  const extraBackends = Math.max(0, activeBackends.length - 1);
                                  const service =
                                    backendRef === undefined
                                      ? undefined
                                      : services.find(
                                          (candidate) =>
                                            candidate.metadata.namespace ===
                                              route.metadata.namespace &&
                                            candidate.metadata.name === backendRef.name,
                                        );
                                  const portMatch =
                                    service !== undefined &&
                                    backendRef !== undefined &&
                                    (service.spec.ports ?? []).some(
                                      (port) => port.port === backendRef.port,
                                    );
                                  const endpoints =
                                    service === undefined
                                      ? []
                                      : pods.filter(
                                          (pod) =>
                                            Object.keys(service.spec.selector).length > 0 &&
                                            pod.metadata.namespace === service.metadata.namespace &&
                                            isPodReady(pod) &&
                                            matchesLabels(
                                              pod.metadata.labels,
                                              service.spec.selector,
                                            ),
                                        );
                                  const hopStatus =
                                    !attached || service === undefined || !portMatch
                                      ? "error"
                                      : endpoints.length === 0
                                        ? "warn"
                                        : "ok";
                                  return (
                                    <p
                                      key={nextRuleKey(
                                        `${pathLabel}-${backendRef?.name ?? "none"}-${backendRef?.port ?? ""}-${JSON.stringify(rule.backendRefs ?? [])}`,
                                      )}
                                      className={styles.selector}
                                      data-hop-status={hopStatus}
                                      data-service={backendRef?.name ?? ""}
                                      data-endpoints={endpoints.length}
                                    >
                                      {hostLabel}
                                      {pathLabel} → {backendRef?.name ?? "<none>"}
                                      {backendRef?.port !== undefined ? `:${backendRef.port}` : ""}
                                      {extraBackends > 0 ? ` (+${extraBackends})` : ""} ·{" "}
                                      {backendRef === undefined
                                        ? "no backend"
                                        : service === undefined
                                          ? "missing svc"
                                          : !portMatch
                                            ? "port mismatch"
                                            : `${endpoints.length} ep`}
                                    </p>
                                  );
                                })
                              )}
                            </article>
                          );
                        })}

                        {ingresses.map((ingress) => (
                          <article
                            key={key(ingress.metadata.namespace, ingress.metadata.name)}
                            className={`${styles.service} ${styles.ingress}`}
                            data-object="ingress"
                            data-testid={`cluster-ingress-${ingress.metadata.name}`}
                          >
                            <div className={styles.deploymentHead}>
                              <div>
                                <span className={styles.kind}>Ingress</span>
                                <strong>{objectName(ingress)}</strong>
                              </div>
                              <span className={styles.count}>
                                {ingress.spec.rules.length} rule
                                {ingress.spec.rules.length === 1 ? "" : "s"}
                              </span>
                            </div>
                            {ingress.spec.rules.map((rule) => {
                              const service = services.find(
                                (candidate) =>
                                  candidate.metadata.namespace === ingress.metadata.namespace &&
                                  candidate.metadata.name === rule.serviceName,
                              );
                              const endpoints =
                                service === undefined
                                  ? []
                                  : pods.filter(
                                      (pod) =>
                                        Object.keys(service.spec.selector).length > 0 &&
                                        pod.metadata.namespace === service.metadata.namespace &&
                                        isPodReady(pod) &&
                                        matchesLabels(pod.metadata.labels, service.spec.selector),
                                    );
                              return (
                                <p
                                  key={`${rule.host}${rule.path}`}
                                  className={styles.selector}
                                  data-service={rule.serviceName}
                                  data-endpoints={endpoints.length}
                                >
                                  {rule.host}
                                  {rule.path} → {rule.serviceName}:{rule.servicePort} ·{" "}
                                  {endpoints.length} ep
                                </p>
                              );
                            })}
                          </article>
                        ))}

                        {services.map((service) => {
                          const endpoints =
                            Object.keys(service.spec.selector).length === 0
                              ? []
                              : pods.filter(
                                  (pod) =>
                                    pod.metadata.namespace === service.metadata.namespace &&
                                    isPodReady(pod) &&
                                    matchesLabels(pod.metadata.labels, service.spec.selector),
                                );
                          const port = service.spec.ports[0];

                          return (
                            <article
                              key={key(service.metadata.namespace, service.metadata.name)}
                              className={styles.service}
                              data-object="service"
                              data-testid={`cluster-service-${service.metadata.name}`}
                              data-endpoints={endpoints.length}
                            >
                              <div className={styles.deploymentHead}>
                                <div>
                                  <span className={styles.kind}>{service.spec.type}</span>
                                  {engine !== undefined ? (
                                    <button
                                      type="button"
                                      className={styles.podButton}
                                      onClick={() =>
                                        selectResource({
                                          resource: "service",
                                          name: service.metadata.name,
                                          namespace: service.metadata.namespace,
                                        })
                                      }
                                    >
                                      <strong>{objectName(service)}</strong>
                                    </button>
                                  ) : (
                                    <strong>{objectName(service)}</strong>
                                  )}
                                </div>
                                <span className={styles.count}>{endpoints.length} ep</span>
                              </div>
                              <p className={styles.selector}>
                                {service.spec.clusterIP}:{port?.port ?? 80} →{" "}
                                {selectorLabel(service.spec.selector)}
                              </p>
                              {endpoints.length === 0 ? (
                                <span className={styles.waiting}>no ready endpoints</span>
                              ) : (
                                <div className={styles.endpoints}>
                                  {endpoints.slice(0, MAX_VISIBLE_PODS).map((pod) => (
                                    <span
                                      key={key(pod.metadata.namespace, pod.metadata.name)}
                                      className={styles.endpoint}
                                    >
                                      {pod.status.podIP ?? "<none>"}:
                                      {port?.targetPort ?? port?.port ?? 80}
                                    </span>
                                  ))}
                                  {endpoints.length > MAX_VISIBLE_PODS ? (
                                    <span className={styles.more}>
                                      +{endpoints.length - MAX_VISIBLE_PODS}
                                    </span>
                                  ) : null}
                                </div>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    </section>
                  ) : null}

                  {hasConfig ? (
                    <section className={styles.group} aria-label="Configuration">
                      <div className={styles.sectionHead}>
                        <span>Configuration</span>
                        <span>
                          {configMaps.length} configmap{configMaps.length === 1 ? "" : "s"} ·{" "}
                          {secrets.length} secret{secrets.length === 1 ? "" : "s"}
                        </span>
                      </div>
                      <div className={styles.cards}>
                        {configMaps.map((configMap) => (
                          <article
                            key={key(configMap.metadata.namespace, configMap.metadata.name)}
                            className={`${styles.service} ${styles.configMap}`}
                            data-object="configmap"
                            data-testid={`cluster-configmap-${configMap.metadata.name}`}
                            data-keys={Object.keys(configMap.data).length}
                          >
                            <div className={styles.deploymentHead}>
                              <div>
                                <span className={styles.kind}>ConfigMap</span>
                                <strong>{objectName(configMap)}</strong>
                              </div>
                              <span className={styles.count}>
                                {Object.keys(configMap.data).length} keys
                              </span>
                            </div>
                            <p className={styles.selector}>
                              {Object.keys(configMap.data).join(", ")}
                            </p>
                          </article>
                        ))}
                        {secrets.map((secret) => (
                          <article
                            key={key(secret.metadata.namespace, secret.metadata.name)}
                            className={`${styles.service} ${styles.secret}`}
                            data-object="secret"
                            data-testid={`cluster-secret-${secret.metadata.name}`}
                            data-keys={Object.keys(secret.data).length}
                          >
                            <div className={styles.deploymentHead}>
                              <div>
                                <span className={styles.kind}>Secret</span>
                                <strong>{objectName(secret)}</strong>
                              </div>
                              <span className={styles.count}>
                                {Object.keys(secret.data).length} keys
                              </span>
                            </div>
                            <p className={styles.selector}>
                              {Object.keys(secret.data).join(", ")} · values redacted
                            </p>
                          </article>
                        ))}
                      </div>
                    </section>
                  ) : null}
                </section>
              </aside>
            </>,
            document.body,
          )
        : null}
    </>
  );
}
