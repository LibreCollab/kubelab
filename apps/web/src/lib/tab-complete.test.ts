import { SimEngine } from "@kubelab/sim";
import { describe, expect, it } from "vitest";

import { completeInput } from "./tab-complete";

function seededEngine(): SimEngine {
  const engine = new SimEngine();
  engine.seed({
    nodes: [{ name: "node-1" }],
    objects: [
      {
        kind: "Pod",
        metadata: { name: "web-alpha", namespace: "default", labels: { app: "web" } },
        spec: { containers: [{ name: "web", image: "nginx" }] },
      },
      {
        kind: "Pod",
        metadata: { name: "web-beta", namespace: "default", labels: { app: "web" } },
        spec: { containers: [{ name: "web", image: "nginx" }] },
      },
      {
        kind: "Pod",
        metadata: { name: "api-1", namespace: "prod", labels: { app: "api" } },
        spec: { containers: [{ name: "api", image: "nginx" }] },
      },
    ],
    files: {
      "deploy.yaml": "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\n",
      "service.yaml": "apiVersion: v1\nkind: Service\nmetadata:\n  name: web\n",
    },
  });
  return engine;
}

describe("completeInput", () => {
  it("completes unique kubectl verbs inline", () => {
    const engine = seededEngine();
    const result = completeInput("kubectl des", 11, engine);
    expect(result.value).toBe("kubectl describe ");
    expect(result.cursor).toBe(result.value.length);
    expect(result.candidates).toEqual([]);
  });

  it("completes unique resource types inline", () => {
    const engine = seededEngine();
    const result = completeInput("kubectl get dep", 15, engine);
    expect(result.value).toBe("kubectl get deployments ");
    expect(result.candidates).toEqual([]);
  });

  it("extends common prefix and lists candidates when multiple Pods match", () => {
    const engine = seededEngine();
    const result = completeInput("kubectl describe pod w", 22, engine);
    expect(result.value).toBe("kubectl describe pod web-");
    expect(result.candidates).toEqual(["web-alpha", "web-beta"]);
  });

  it("respects -n namespace when completing object names", () => {
    const engine = seededEngine();
    const result = completeInput("kubectl logs -n prod a", 22, engine);
    expect(result.value).toBe("kubectl logs -n prod api-1 ");
    expect(result.candidates).toEqual([]);
  });

  it("completes virtual manifest filenames after -f", () => {
    const engine = seededEngine();
    const result = completeInput("kubectl apply -f d", 18, engine);
    expect(result.value).toBe("kubectl apply -f deploy.yaml ");
    expect(result.candidates).toEqual([]);
  });

  it("leaves input unchanged when nothing matches", () => {
    const engine = seededEngine();
    const result = completeInput("kubectl get zzz", 15, engine);
    expect(result.value).toBe("kubectl get zzz");
    expect(result.cursor).toBe(15);
    expect(result.candidates).toEqual([]);
  });

  it("completes verbs when flags precede the verb and stops suggesting pods after --", () => {
    const engine = seededEngine();
    const verbResult = completeInput("kubectl -n prod g", 17, engine);
    expect(verbResult.value).toBe("kubectl -n prod get ");

    const afterDash = completeInput("kubectl exec web-1 -- ", 22, engine);
    expect(afterDash.value).toBe("kubectl exec web-1 -- ");
    expect(afterDash.candidates).toEqual([]);

    const editVerb = completeInput("kubectl ed", 10, engine);
    expect(editVerb.value).toBe("kubectl edit ");
    const createJob = completeInput("kubectl create j", 16, engine);
    expect(createJob.value).toBe("kubectl create job ");
    const patchTarget = completeInput("kubectl patch --type json pod w", 31, engine);
    expect(patchTarget.value).toBe("kubectl patch --type json pod web-");
    expect(patchTarget.candidates).toEqual(["web-alpha", "web-beta"]);

    const setImageArg = completeInput("kubectl set image deployment web ", 33, engine);
    expect(setImageArg.candidates).toEqual([]);
  });
});
