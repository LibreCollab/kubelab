import {
  isPodReady,
  type KubeDeployment,
  type KubeIngress,
  type KubeService,
  matchesLabels,
  type Pod,
} from "@kubelab/sim";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

import type { ChangeScene } from "../lib/cluster-snapshot";
import styles from "./cluster-scene.module.scss";

interface ClusterSceneProps {
  scene: ChangeScene;
  onClose: () => void;
  onOpenFull: () => void;
}

function objectName(object: { metadata: { name: string; namespace: string } }): string {
  return object.metadata.namespace === "default"
    ? object.metadata.name
    : `${object.metadata.namespace}/${object.metadata.name}`;
}

function makeKeyDisambiguator(): (base: string) => string {
  const counts = new Map<string, number>();
  return (base: string) => {
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    return seen === 0 ? base : `${base}#${seen}`;
  };
}

function podState(pod: Pod): string {
  if (isPodReady(pod)) {
    return "running";
  }
  return pod.status.phase === "Running" ? "not-ready" : pod.status.phase.toLowerCase();
}

function deploymentPods(deployment: KubeDeployment, pods: Pod[]): Pod[] {
  return pods.filter(
    (pod) =>
      pod.metadata.namespace === deployment.metadata.namespace &&
      pod.metadata.labels.deployment === deployment.metadata.name,
  );
}

function serviceEndpoints(service: KubeService, pods: Pod[]): Pod[] {
  if (Object.keys(service.spec.selector).length === 0) {
    return [];
  }
  return pods.filter(
    (pod) =>
      pod.metadata.namespace === service.metadata.namespace &&
      isPodReady(pod) &&
      matchesLabels(pod.metadata.labels, service.spec.selector),
  );
}

function ingressEndpoints(ingress: KubeIngress, services: KubeService[], pods: Pod[]): number {
  return ingress.spec.rules.reduce((count, rule) => {
    const service = services.find(
      (candidate) =>
        candidate.metadata.namespace === ingress.metadata.namespace &&
        candidate.metadata.name === rule.serviceName,
    );
    return count + (service === undefined ? 0 : serviceEndpoints(service, pods).length);
  }, 0);
}

function PodRow({ pods }: { pods: Pod[] }) {
  const reduceMotion = useReducedMotion();

  if (pods.length === 0) {
    return <span className={styles.noPods}>no pods</span>;
  }

  return (
    <motion.div layout className={styles.pods}>
      <AnimatePresence initial={false} mode="popLayout">
        {pods.slice(0, 8).map((pod) => (
          <motion.span
            key={`${pod.metadata.namespace}/${pod.metadata.name}`}
            layout
            className={styles.pod}
            data-state={podState(pod)}
            initial={reduceMotion ? false : { opacity: 0, scale: 0.9, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.9 }}
            transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
          >
            {pod.metadata.name}
          </motion.span>
        ))}
      </AnimatePresence>
      {pods.length > 8 ? <span className={styles.more}>+{pods.length - 8}</span> : null}
    </motion.div>
  );
}

export function ClusterScene({ scene, onClose, onOpenFull }: ClusterSceneProps) {
  const reduceMotion = useReducedMotion();
  const [frameIndex, setFrameIndex] = useState(() => Math.min(1, scene.frames.length - 1));
  const [replayKey, setReplayKey] = useState(0);

  useEffect(() => {
    void replayKey;
    if (frameIndex >= scene.frames.length - 1) {
      return;
    }
    const delay = frameIndex === 0 ? 380 : 1_100;
    const timer = window.setTimeout(() => {
      setFrameIndex((index) => Math.min(index + 1, scene.frames.length - 1));
    }, delay);
    return () => {
      window.clearTimeout(timer);
    };
  }, [frameIndex, scene.frames.length, replayKey]);

  const frame = scene.frames[Math.min(frameIndex, scene.frames.length - 1)];
  const initial = scene.frames[0];
  if (frame === undefined || initial === undefined) {
    return null;
  }

  const initialDeployments = new Set(
    initial.deployments.map((deployment) => objectName(deployment)),
  );
  const initialServices = new Set(initial.services.map((service) => objectName(service)));
  const initialIngresses = new Set(initial.ingresses.map((ingress) => objectName(ingress)));
  const initialGateways = new Map(
    initial.gateways.map((gateway) => [
      objectName(gateway),
      JSON.stringify([gateway.spec?.gatewayClassName, gateway.spec?.listeners]),
    ]),
  );
  const initialHTTPRoutes = new Map(
    initial.httpRoutes.map((route) => [
      objectName(route),
      JSON.stringify([route.spec?.parentRefs, route.spec?.hostnames, route.spec?.rules]),
    ]),
  );
  const initialConfigMaps = new Set(initial.configMaps.map((configMap) => objectName(configMap)));
  const initialSecrets = new Set(initial.secrets.map((secret) => objectName(secret)));
  const deploymentKeys = new Set(
    frame.deployments.map(
      (deployment) => `${deployment.metadata.namespace}/${deployment.metadata.name}`,
    ),
  );
  const standalonePods = frame.pods.filter((pod) => {
    const owner = pod.metadata.labels.deployment;
    return owner === undefined || !deploymentKeys.has(`${pod.metadata.namespace}/${owner}`);
  });
  const initialNodes = new Map(
    initial.nodes.map((node) => [
      node.metadata.name,
      JSON.stringify([
        node.status.ready,
        node.spec?.unschedulable === true,
        node.spec?.version,
        node.spec?.taints ?? [],
      ]),
    ]),
  );
  const changedNodes = frame.nodes.filter(
    (node) =>
      initialNodes.get(node.metadata.name) !==
      JSON.stringify([
        node.status.ready,
        node.spec?.unschedulable === true,
        node.spec?.version,
        node.spec?.taints ?? [],
      ]),
  );
  const hasResources =
    frame.deployments.length > 0 ||
    standalonePods.length > 0 ||
    frame.services.length > 0 ||
    frame.ingresses.length > 0 ||
    frame.gateways.length > 0 ||
    frame.httpRoutes.length > 0 ||
    frame.configMaps.length > 0 ||
    frame.secrets.length > 0 ||
    changedNodes.length > 0;

  const replay = () => {
    setFrameIndex(0);
    setReplayKey((value) => value + 1);
  };

  return (
    <motion.aside
      layout
      className={styles.scene}
      data-testid="cluster-scene"
      data-frame={frameIndex}
      aria-label="Cluster change animation"
      initial={reduceMotion ? false : { opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 8, scale: 0.98 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
    >
      <header className={styles.sceneHead}>
        <div>
          <span className={styles.eyebrow}>Change applied</span>
          <code>{scene.command.replace(/^kubectl\s+/, "")}</code>
        </div>
        <button
          type="button"
          className={styles.close}
          aria-label="Dismiss change animation"
          onClick={onClose}
        >
          ×
        </button>
      </header>

      <div className={styles.summary}>
        <span>{frame.tick}s</span>
        <span>{frame.pods.length} pods</span>
        <span>{frame.services.length} svc</span>
        {frame.gateways.length > 0 || frame.httpRoutes.length > 0 ? (
          <span>
            {frame.gateways.length} gw · {frame.httpRoutes.length} route
            {frame.httpRoutes.length === 1 ? "" : "s"}
          </span>
        ) : null}
        <span>
          frame {Math.min(frameIndex + 1, scene.frames.length)}/{scene.frames.length}
        </span>
      </div>

      <motion.div
        layout
        className={styles.body}
        transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
      >
        {changedNodes.map((node) => {
          const status = node.spec?.unschedulable
            ? "SchedulingDisabled"
            : node.status.ready
              ? "Ready"
              : "NotReady";
          const taints = node.spec?.taints?.length ?? 0;
          return (
            <motion.article
              layout
              key={`node-${node.metadata.name}`}
              className={styles.workload}
              data-new="true"
              initial={reduceMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className={styles.workloadHead}>
                <span>Node</span>
                <strong>{node.metadata.name}</strong>
                <span className={styles.count}>
                  {status} · {node.spec?.version ?? "v1.30.4"}
                  {taints > 0 ? ` · ${taints} taint${taints === 1 ? "" : "s"}` : ""}
                </span>
              </div>
            </motion.article>
          );
        })}

        {frame.deployments.map((deployment) => {
          const pods = deploymentPods(deployment, frame.pods);
          const ready = pods.filter(isPodReady).length;
          return (
            <motion.article
              layout
              key={objectName(deployment)}
              className={styles.workload}
              data-new={!initialDeployments.has(objectName(deployment))}
              initial={reduceMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className={styles.workloadHead}>
                <span>Deployment</span>
                <strong>{objectName(deployment)}</strong>
                <span className={styles.count}>
                  {ready}/{deployment.spec.replicas}
                </span>
              </div>
              <PodRow pods={pods} />
            </motion.article>
          );
        })}

        {standalonePods.length > 0 ? (
          <article className={styles.workload}>
            <div className={styles.workloadHead}>
              <span>Pods</span>
              <strong>standalone</strong>
              <span className={styles.count}>
                {standalonePods.filter(isPodReady).length}/{standalonePods.length}
              </span>
            </div>
            <PodRow pods={standalonePods} />
          </article>
        ) : null}

        {frame.httpRoutes.flatMap((route) => {
          const parentRef = route.spec?.parentRefs?.[0];
          const parentNs = parentRef?.namespace ?? route.metadata.namespace;
          const parentGateway =
            parentRef === undefined
              ? undefined
              : frame.gateways.find(
                  (candidate) =>
                    candidate.metadata.namespace === parentNs &&
                    candidate.metadata.name === parentRef.name,
                );
          const className = parentGateway?.spec?.gatewayClassName;
          const classExists =
            Boolean(className) &&
            frame.gatewayClasses.some((candidate) => candidate.metadata.name === className);
          const gwStatus = parentGateway !== undefined && classExists ? "ok" : "error";
          const parentLabel = !parentRef?.name
            ? "<none>"
            : parentNs !== route.metadata.namespace
              ? `${parentNs}/${parentRef.name}`
              : parentRef.name;
          const isRouteChanged =
            initialHTTPRoutes.get(objectName(route)) !==
            JSON.stringify([route.spec?.parentRefs, route.spec?.hostnames, route.spec?.rules]);
          const rules = route.spec?.rules ?? [];
          const effectiveRules = rules.length > 0 ? rules : [undefined];
          const nextRuleKey = makeKeyDisambiguator();

          return effectiveRules.map((rule, ruleIndex) => {
            const pathLabel =
              rule === undefined
                ? "no rules"
                : (rule.matches ?? []).map((match) => match.path?.value ?? "/").join(", ") || "/";
            const activeBackends = [...(rule?.backendRefs ?? [])]
              .filter((ref) => (ref.weight ?? 1) > 0)
              .sort((left, right) => (right.weight ?? 1) - (left.weight ?? 1));
            const backendRef = activeBackends[0];
            const extraBackends = Math.max(0, activeBackends.length - 1);
            const service =
              backendRef === undefined
                ? undefined
                : frame.services.find(
                    (candidate) =>
                      candidate.metadata.namespace === route.metadata.namespace &&
                      candidate.metadata.name === backendRef.name,
                  );
            const portMatch =
              service !== undefined &&
              backendRef !== undefined &&
              (service.spec.ports ?? []).some((port) => port.port === backendRef.port);
            const endpoints =
              service === undefined ? 0 : serviceEndpoints(service, frame.pods).length;
            const svcStatus =
              rule === undefined || backendRef === undefined || service === undefined || !portMatch
                ? "error"
                : endpoints === 0
                  ? "warn"
                  : "ok";
            const backendStatusLabel =
              rule === undefined || backendRef === undefined
                ? "no backend"
                : service === undefined
                  ? "missing svc"
                  : !portMatch
                    ? "port mismatch"
                    : `${endpoints} ep`;
            return (
              <motion.div
                layout
                key={nextRuleKey(
                  `httproute-${objectName(route)}-${pathLabel}-${backendRef?.name ?? "none"}-${backendRef?.port ?? ""}-${JSON.stringify(rule?.backendRefs ?? [])}`,
                )}
                className={styles.gatewayChain}
                data-testid={
                  ruleIndex === 0
                    ? `scene-httproute-${route.metadata.name}`
                    : `scene-httproute-${route.metadata.name}-${ruleIndex}`
                }
                data-new={isRouteChanged}
                initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
              >
                <span className={styles.hop} data-status={classExists ? "ok" : "error"}>
                  {className || "no-class"}
                </span>
                <span className={styles.arrow} aria-hidden="true">
                  →
                </span>
                <span className={styles.hop} data-status={gwStatus}>
                  gw/{parentLabel}
                </span>
                <span className={styles.arrow} aria-hidden="true">
                  →
                </span>
                <span className={styles.hop} data-status={gwStatus}>
                  {objectName(route)} ({pathLabel})
                </span>
                <span className={styles.arrow} aria-hidden="true">
                  →
                </span>
                <span className={styles.hop} data-status={svcStatus}>
                  {backendRef?.name ?? "<none>"}
                  {backendRef?.port !== undefined ? `:${backendRef.port}` : ""}
                  {extraBackends > 0 ? ` (+${extraBackends})` : ""} · {backendStatusLabel}
                </span>
              </motion.div>
            );
          });
        })}

        {frame.gateways
          .filter(
            (gateway) =>
              !frame.httpRoutes.some((route) => {
                const ref = route.spec?.parentRefs?.[0];
                return (
                  Boolean(ref?.name) &&
                  ref?.name === gateway.metadata.name &&
                  (ref.namespace ?? route.metadata.namespace) === gateway.metadata.namespace
                );
              }),
          )
          .map((gateway) => {
            const className = gateway.spec?.gatewayClassName;
            const programmed =
              Boolean(className) &&
              frame.gatewayClasses.some((candidate) => candidate.metadata.name === className);
            const listenerSummary = (gateway.spec?.listeners ?? [])
              .map((listener) => `${listener.protocol}:${listener.port}`)
              .join(", ");
            const isGatewayChanged =
              initialGateways.get(objectName(gateway)) !==
              JSON.stringify([gateway.spec?.gatewayClassName, gateway.spec?.listeners]);
            return (
              <motion.div
                layout
                key={`gateway-${objectName(gateway)}`}
                className={styles.route}
                data-testid={`scene-gateway-${gateway.metadata.name}`}
                data-new={isGatewayChanged}
                initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
              >
                <span>Gateway {objectName(gateway)}</span>
                <span>{listenerSummary || className || "<none>"}</span>
                <strong data-status={programmed ? "ok" : "error"}>
                  {programmed ? "Programmed" : "Unprogrammed"}
                </strong>
              </motion.div>
            );
          })}

        {frame.ingresses.map((ingress) => (
          <motion.div
            layout
            key={objectName(ingress)}
            className={styles.route}
            data-new={!initialIngresses.has(objectName(ingress))}
            initial={reduceMotion ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
          >
            <span>Ingress {objectName(ingress)}</span>
            <span>→ {ingress.spec.rules.map((rule) => `${rule.host}${rule.path}`).join(", ")}</span>
            <strong>{ingressEndpoints(ingress, frame.services, frame.pods)} ep</strong>
          </motion.div>
        ))}

        {frame.services.map((service) => {
          const endpoints = serviceEndpoints(service, frame.pods);
          return (
            <motion.div
              layout
              key={objectName(service)}
              className={styles.route}
              data-new={!initialServices.has(objectName(service))}
              initial={reduceMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
            >
              <span>Service {objectName(service)}</span>
              <span>
                {service.spec.clusterIP}:{service.spec.ports[0]?.port ?? 80}
              </span>
              <strong>{endpoints.length} ep</strong>
            </motion.div>
          );
        })}

        {frame.configMaps.map((configMap) => (
          <motion.div
            layout
            key={objectName(configMap)}
            className={styles.config}
            data-new={!initialConfigMaps.has(objectName(configMap))}
            initial={reduceMotion ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
          >
            ConfigMap {objectName(configMap)} · {Object.keys(configMap.data).length} keys
          </motion.div>
        ))}

        {frame.secrets.map((secret) => (
          <motion.div
            layout
            key={objectName(secret)}
            className={styles.config}
            data-new={!initialSecrets.has(objectName(secret))}
            initial={reduceMotion ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
          >
            Secret {objectName(secret)} · {Object.keys(secret.data).length} keys
          </motion.div>
        ))}

        {!hasResources ? <p className={styles.empty}>No visible resources yet.</p> : null}
      </motion.div>

      <footer className={styles.footer}>
        <button
          type="button"
          className={styles.replay}
          onClick={replay}
          disabled={scene.frames.length < 2}
        >
          Replay
        </button>
        <button type="button" className={styles.openFull} onClick={onOpenFull}>
          Open full map
        </button>
      </footer>
    </motion.aside>
  );
}
