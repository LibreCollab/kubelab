import {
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
  SimEngine,
} from "@kubelab/sim";
import { Button, cx } from "@kubelab/ui";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import { ClusterMap } from "../components/ClusterMap";
import { KubectlCheatsheet } from "../components/KubectlCheatsheet";
import { ManifestEditor } from "../components/ManifestEditor";
import { Terminal } from "../components/Terminal";
import { sandboxPresets } from "../lib/sandbox-presets";
import { completeInput } from "../lib/tab-complete";
import styles from "./sandbox.module.scss";

function createEngineForPreset(presetId: string): SimEngine {
  const preset = sandboxPresets.find((item) => item.id === presetId) ?? sandboxPresets[0];
  const engine = new SimEngine({ intervalMs: 1000 });
  if (preset !== undefined) {
    engine.seed(preset.scenario);
    engine.step();
  }
  return engine;
}

export function SandboxPage() {
  const [presetId, setPresetId] = useState<string>(sandboxPresets[0]?.id ?? "empty");
  const [sessionId, setSessionId] = useState(0);
  const [running, setRunning] = useState(false);
  const [clusterOpen, setClusterOpen] = useState(false);
  const [requestedFile, setRequestedFile] = useState<{ filename: string; seq: number } | null>(
    null,
  );
  const [, forceUpdate] = useReducer((value: number) => value + 1, 0);
  const engineRef = useRef<SimEngine | null>(null);
  if (engineRef.current === null) {
    engineRef.current = createEngineForPreset(presetId);
  }

  const preset = sandboxPresets.find((item) => item.id === presetId) ?? sandboxPresets[0];
  const engine = engineRef.current;

  useEffect(() => {
    const unsubscribe = engine.clock.onTick(() => {
      forceUpdate();
    });
    return () => {
      unsubscribe();
      engine.pause();
    };
  }, [engine]);

  const loadPreset = useCallback((nextId: string) => {
    engineRef.current?.pause();
    setRunning(false);
    engineRef.current = createEngineForPreset(nextId);
    setPresetId(nextId);
    setRequestedFile(null);
    setSessionId((value) => value + 1);
    forceUpdate();
  }, []);

  const resetPreset = useCallback(() => {
    loadPreset(presetId);
  }, [loadPreset, presetId]);

  const toggleClock = () => {
    if (running) {
      engineRef.current?.pause();
      setRunning(false);
    } else {
      engineRef.current?.start();
      setRunning(true);
    }
  };

  const stepClock = () => {
    engineRef.current?.step();
    forceUpdate();
  };

  const execute = useCallback((input: string): string => {
    const current = engineRef.current;
    if (current === null) {
      return "";
    }
    const result = current.execute(input);
    if (result.editTarget !== undefined) {
      const filename = result.editTarget.filename;
      setRequestedFile((prev) => ({ filename, seq: (prev?.seq ?? 0) + 1 }));
    }
    forceUpdate();
    return result.output;
  }, []);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Unguided playground</p>
          <h1 className={styles.title}>Cluster sandbox</h1>
          <p className={styles.subtitle}>
            Experiment freely with kubectl, YAML manifests, and live cluster topology. Nothing here
            affects your lesson XP or streaks.
          </p>
        </div>
        <fieldset className={styles.presetRow}>
          <legend className="sr-only">Cluster presets</legend>
          {sandboxPresets.map((item) => (
            <button
              key={item.id}
              type="button"
              className={cx(styles.presetButton, item.id === presetId && styles.presetActive)}
              aria-pressed={item.id === presetId}
              data-testid={`sandbox-preset-${item.id}`}
              onClick={() => loadPreset(item.id)}
            >
              {item.name}
            </button>
          ))}
        </fieldset>
      </header>

      <section className={styles.workspace} aria-label="Sandbox workspace">
        <div className={styles.panel}>
          <div className={styles.controls}>
            <div className={styles.controlGroup}>
              <Button size="sm" variant="secondary" type="button" onClick={toggleClock}>
                {running ? "Pause clock" : "Run clock"}
              </Button>
              <Button size="sm" variant="secondary" type="button" onClick={stepClock}>
                Step tick
              </Button>
              <Button
                size="sm"
                variant="ghost"
                type="button"
                data-testid="sandbox-reset"
                onClick={resetPreset}
              >
                Reset cluster
              </Button>
              <span className={styles.tickBadge} data-testid="sandbox-tick">
                tick {engine.clock.tick}
              </span>
            </div>
            <ClusterMap
              engine={engine}
              nodes={engine.store.list<KubeNode>("Node")}
              deployments={engine.store.list<KubeDeployment>("Deployment")}
              replicaSets={engine.store.list<KubeReplicaSet>("ReplicaSet")}
              pods={engine.store.list<Pod>("Pod")}
              services={engine.store.list<KubeService>("Service")}
              ingresses={engine.store.list<KubeIngress>("Ingress")}
              gatewayClasses={engine.store.list<KubeGatewayClass>("GatewayClass")}
              gateways={engine.store.list<KubeGateway>("Gateway")}
              httpRoutes={engine.store.list<KubeHTTPRoute>("HTTPRoute")}
              configMaps={engine.store.list<KubeConfigMap>("ConfigMap")}
              secrets={engine.store.list<KubeSecret>("Secret")}
              open={clusterOpen}
              onOpenChange={setClusterOpen}
            />
          </div>

          {preset !== undefined ? (
            <div className={styles.suggestions}>
              <span>Try:</span>
              {preset.suggestedCommands.map((cmd) => (
                <code key={cmd}>{cmd}</code>
              ))}
            </div>
          ) : null}

          <div className={styles.terminalFrame}>
            <Terminal
              key={`terminal-${presetId}-${sessionId}`}
              execute={execute}
              follow={(input, write) => engineRef.current?.followLogs(input, write)}
              complete={(input, cursor) =>
                engineRef.current === null
                  ? { value: input, cursor, candidates: [] }
                  : completeInput(input, cursor, engineRef.current)
              }
              prompt={`kubelab@${presetId}:~$`}
            />
          </div>

          <ManifestEditor
            key={`manifest-${presetId}-${sessionId}`}
            engine={engine}
            onApply={execute}
            requestedFile={requestedFile}
            defaultOpen
          />
          <KubectlCheatsheet />
        </div>
      </section>
    </div>
  );
}
