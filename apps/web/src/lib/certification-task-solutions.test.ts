import { certificationDomains, certificationExams, getCertificationExam } from "@kubelab/content";
import {
  type KubeConfigMap,
  type KubeDeployment,
  type KubeHTTPRoute,
  type KubeIngress,
  type KubeNode,
  type KubeSecret,
  type KubeService,
  type ParsedCommand,
  type Pod,
  SimEngine,
} from "@kubelab/sim";
import { describe, expect, it } from "vitest";

import { type CheckContext, evaluateChecks } from "./checks";

function namespaceFlag(namespace: string): string {
  return namespace === "default" ? "" : ` -n ${namespace}`;
}

function execTarget(engine: SimEngine, namespace: string, command: string): string {
  if (command === "nslookup" || command === "getent") {
    const service = engine.store.list<KubeService>("Service", namespace)[0];
    const query = service?.metadata.name ?? "web";
    return command === "getent" ? `getent hosts ${query}` : `nslookup ${query}`;
  }
  const ingress = engine.store.list<KubeIngress>("Ingress", namespace)[0];
  const rule = ingress?.spec.rules[0];
  if (ingress !== undefined && rule !== undefined) {
    const secure = ingress.spec.tls?.some((tls) => tls.hosts.includes(rule.host)) === true;
    const scheme = secure ? "https" : "http";
    return `curl -H "Host: ${rule.host}" ${scheme}://${rule.host}/`;
  }
  const httpRoute = engine.store.list<KubeHTTPRoute>("HTTPRoute", namespace)[0];
  if (httpRoute !== undefined) {
    const host = httpRoute.spec.hostnames?.[0] ?? "app.example.com";
    const path = httpRoute.spec.rules[0]?.matches?.[0]?.path?.value ?? "/";
    return `curl http://${host}${path}`;
  }
  const service = engine.store.list<KubeService>("Service", namespace)[0];
  return `curl ${`http://${service?.metadata.name ?? "web"}`}`;
}

const BROKEN_MANIFEST_REPAIRS: Record<string, (content: string) => string> = {
  "cka-gateway-path-split": (content) => content.replace("port: 8080", "port: 80"),
  "cka-storage-pv-selector": (content) =>
    content.replace("storageClassName: wrong-class", "storageClassName: standard"),
  "ckad-svc-targetport-fix": (content) => content.replace("app: wrong", "app: web"),
  "ckad-netpol-egress-allow": (content) => content.replace("port: 9090", "port: 80"),
  "cks-setup-ingress-netpol": (content) =>
    content.replace(
      "readOnlyRootFilesystem: true",
      "allowPrivilegeEscalation: false\n        readOnlyRootFilesystem: true",
    ),
  "cks-supply-image-policy": (content) => content.replace("nginx:latest", "nginx:1.27"),
};

function solutionCommand(
  check: Extract<CheckContext["commands"][number], { verb: string }>,
  engine: SimEngine,
  raw: Record<string, unknown>,
): string | undefined {
  const resource = String(raw.resource ?? "");
  const name = String(raw.name ?? "");
  const namespace = typeof raw.namespace === "string" ? raw.namespace : "default";
  const ns = namespaceFlag(namespace);

  if (check.verb === "get") {
    const outputFlag =
      raw.output === "jsonpath"
        ? " -o jsonpath='{.items[*].metadata.name}'"
        : raw.output === "custom-columns"
          ? " -o custom-columns=NAME:.metadata.name"
          : "";
    return `kubectl get ${resource}${name === "" ? "" : ` ${name}`}${ns}${outputFlag}`;
  }
  if (check.verb === "describe") {
    return `kubectl describe ${resource}${name === "" ? "" : ` ${name}`}${ns}`;
  }
  if (check.verb === "logs") {
    const container = typeof raw.container === "string" ? ` -c ${raw.container}` : "";
    return `kubectl logs ${name}${container}${ns}`;
  }
  if (check.verb === "exec") {
    const inner = execTarget(engine, namespace, String(raw.command ?? ""));
    const withFail =
      raw.command === "curl" && raw.target === "-f" ? inner.replace(/^curl /, "curl -f ") : inner;
    return `kubectl exec ${name}${ns} -- ${withFail}`;
  }
  if (check.verb === "auth") {
    return `kubectl auth can-i ${String(raw.subjectVerb)} ${String(raw.subjectResource)} --as=${String(raw.as)}`;
  }
  if (check.verb === "rollout") {
    return `kubectl rollout ${String(raw.action)} ${resource}/${name}${ns}`;
  }
  if (check.verb === "scale") {
    return `kubectl scale ${resource} ${name} --replicas=${String(raw.replicas)}${ns}`;
  }
  if (check.verb === "set") {
    return `kubectl set image ${resource}/${name} ${String(raw.container)}=${String(raw.image)}${ns}`;
  }
  if (check.verb === "cordon" || check.verb === "uncordon") {
    return `kubectl ${check.verb} ${String(raw.node)}`;
  }
  if (check.verb === "drain") {
    return `kubectl drain ${String(raw.node)} --ignore-daemonsets`;
  }
  if (check.verb === "etcdctl") {
    const file = String(raw.file ?? "/tmp/etcd.db");
    if (raw.action === "snapshot-save") {
      return `etcdctl snapshot save ${file}`;
    }
    if (raw.action === "snapshot-status") {
      return `etcdctl snapshot status ${file}`;
    }
    return `etcdctl snapshot restore ${file} --data-dir=${String(raw.dataDir ?? "/var/lib/etcd-restored")}`;
  }
  if (check.verb === "kubeadm") {
    if (raw.action === "version") {
      return "kubeadm version";
    }
    if (raw.action === "upgrade-plan") {
      return "kubeadm upgrade plan";
    }
    if (raw.action === "upgrade-apply") {
      return `kubeadm upgrade apply ${String(raw.version ?? "v1.31.2")}`;
    }
    return "kubeadm upgrade node";
  }
  if (check.verb === "crictl") {
    if (raw.action === "ps") {
      return "crictl ps";
    }
    const firstPod = engine.store.list<Pod>("Pod")[0]?.metadata.name ?? "payment";
    return `crictl ${String(raw.action)} ${String(raw.target ?? firstPod)}`;
  }
  return undefined;
}

function context(engine: SimEngine): CheckContext {
  return {
    pods: engine.store.list<Pod>("Pod"),
    nodes: engine.store.list<KubeNode>("Node"),
    deployments: engine.store.list<KubeDeployment>("Deployment"),
    services: engine.store.list<KubeService>("Service"),
    ingresses: engine.store.list<KubeIngress>("Ingress"),
    configMaps: engine.store.list<KubeConfigMap>("ConfigMap"),
    secrets: engine.store.list<KubeSecret>("Secret"),
    commands: engine.commands,
  };
}

function settle(engine: SimEngine): void {
  for (let tick = 0; tick < 10; tick += 1) {
    engine.step();
  }
}

describe("certification task pools", () => {
  for (const track of ["cka", "ckad", "cks"] as const) {
    it(`${track} uses only its own tasks`, () => {
      const exam = getCertificationExam(track);
      expect(exam).toBeDefined();
      if (exam === undefined) {
        return;
      }

      expect(exam.taskPool.length).toBeGreaterThanOrEqual(30);
      expect(exam.taskPool.length).toBeGreaterThan(exam.taskCount);
      const capstones = exam.taskPool.filter((task) => task.id.includes("capstone"));
      expect(capstones).toHaveLength(5);
      expect(capstones.every((task) => task.checks.length >= 4)).toBe(true);
      expect(exam.taskPool.every((task) => task.id.startsWith(`${track}-`))).toBe(true);
      expect(new Set(exam.taskPool.map((task) => task.id)).size).toBe(exam.taskPool.length);
      const mapped = new Set(
        certificationDomains
          .filter((domain) => domain.trackId === track)
          .flatMap((domain) => domain.taskIds),
      );
      expect(exam.taskPool.every((task) => mapped.has(task.id))).toBe(true);
    });
  }
});

describe("certification task solutions", () => {
  for (const exam of certificationExams) {
    for (const task of exam.taskPool) {
      it(`${task.id} completes with its manifests and checks`, () => {
        const engine = new SimEngine({ intervalMs: 1_000 });
        engine.seed({
          nodes: task.scenario.nodes.map((node) => ({
            name: node.name,
            ...(node.cpu === undefined ? {} : { cpu: node.cpu }),
            ...(node.memory === undefined ? {} : { memory: node.memory }),
            ...(node.labels === undefined ? {} : { labels: node.labels }),
            ...(node.taints === undefined
              ? {}
              : {
                  taints: node.taints.map((taint) => ({
                    key: taint.key,
                    effect: taint.effect,
                    ...(taint.value === undefined ? {} : { value: taint.value }),
                  })),
                }),
            ...(node.unschedulable === undefined ? {} : { unschedulable: node.unschedulable }),
          })),
          objects: task.scenario.objects,
          files: task.scenario.files,
        });
        expect(
          evaluateChecks(task.checks, context(engine)).filter((result) => result.pass),
          task.id,
        ).toEqual([]);

        const repair = BROKEN_MANIFEST_REPAIRS[task.id];
        if (repair !== undefined) {
          const broken = engine.readFile("broken.yaml") ?? "";
          expect(broken.length, `${task.id}: broken.yaml`).toBeGreaterThan(0);
          const untouched = new SimEngine({ intervalMs: 1_000 });
          untouched.seed({
            nodes: task.scenario.nodes.map((node) => ({
              name: node.name,
              ...(node.cpu === undefined ? {} : { cpu: node.cpu }),
              ...(node.memory === undefined ? {} : { memory: node.memory }),
              ...(node.labels === undefined ? {} : { labels: node.labels }),
              ...(node.taints === undefined
                ? {}
                : {
                    taints: node.taints.map((taint) => ({
                      key: taint.key,
                      effect: taint.effect,
                      ...(taint.value === undefined ? {} : { value: taint.value }),
                    })),
                  }),
              ...(node.unschedulable === undefined ? {} : { unschedulable: node.unschedulable }),
            })),
            objects: task.scenario.objects,
            files: task.scenario.files,
          });
          untouched.execute("kubectl apply -f broken.yaml");
          settle(untouched);
          for (const check of task.checks) {
            if (check.type !== "command") {
              continue;
            }
            const command = solutionCommand(
              check as Extract<ParsedCommand, { verb: string }>,
              untouched,
              check as unknown as Record<string, unknown>,
            );
            if (command !== undefined) {
              untouched.execute(command);
            }
            settle(untouched);
          }
          expect(
            evaluateChecks(task.checks, context(untouched)).some((result) => !result.pass),
            `${task.id}: untouched broken.yaml should not pass all checks even after verification commands`,
          ).toBe(true);

          engine.writeFile("broken.yaml", repair(broken));
          expect(engine.execute("kubectl apply -f broken.yaml").ok, "broken.yaml repaired").toBe(
            true,
          );
        } else {
          for (const file of Object.keys(task.scenario.files)) {
            expect(engine.execute(`kubectl apply -f ${file}`).ok, file).toBe(true);
          }
        }
        settle(engine);

        for (const check of task.checks) {
          if (check.type !== "deployment") {
            continue;
          }
          if (check.replicas !== undefined) {
            engine.execute(
              `kubectl scale deployment ${check.name} --replicas=${check.replicas}${namespaceFlag(check.namespace)}`,
            );
          }
          if (check.image !== undefined) {
            engine.execute(
              `kubectl set image deployment/${check.name} ${check.name}=${check.image}${namespaceFlag(check.namespace)}`,
            );
          }
        }
        settle(engine);

        for (const check of task.checks) {
          if (check.type === "dns") {
            const podName = check.pod ?? "client";
            const result = engine.execute(
              `kubectl exec ${podName}${namespaceFlag(check.namespace)} -- nslookup ${check.name}`,
            );
            expect(result.ok, `${task.id}: dns ${check.name}`).toBe(true);
            settle(engine);
            continue;
          }
          if (check.type !== "command") {
            continue;
          }
          const command = solutionCommand(
            check as Extract<ParsedCommand, { verb: string }>,
            engine,
            check as unknown as Record<string, unknown>,
          );
          if (command !== undefined) {
            const result = engine.execute(command);
            expect(result.ok, `${task.id}: ${command}`).toBe(true);
          }
          settle(engine);
        }
        settle(engine);

        const pending = evaluateChecks(task.checks, context(engine)).filter(
          (result) => !result.pass,
        );
        expect(
          pending.map((result) => result.label),
          task.id,
        ).toEqual([]);
      });
    }
  }
});
