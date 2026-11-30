import { SimEngine } from "@kubelab/sim";
import { describe, expect, it } from "vitest";

import { captureSnapshot, snapshotChanged } from "./cluster-snapshot";

describe("cluster snapshot", () => {
  it("tracks GatewayClass, Gateway, and HTTPRoute mutations", () => {
    const engine = new SimEngine({ intervalMs: 1_000 });
    engine.seed({
      nodes: [{ name: "node-1" }],
      files: {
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
      objects: [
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
      ],
    });

    const before = captureSnapshot(engine);
    expect(before.gatewayClasses).toHaveLength(1);
    expect(before.gateways).toHaveLength(1);
    expect(before.httpRoutes).toHaveLength(0);

    expect(engine.execute("kubectl apply -f route.yaml").ok).toBe(true);
    const afterApply = captureSnapshot(engine);
    expect(afterApply.httpRoutes).toHaveLength(1);
    expect(snapshotChanged(before, afterApply)).toBe(true);

    expect(engine.execute("kubectl delete gateway web-gw").ok).toBe(true);
    const afterDelete = captureSnapshot(engine);
    expect(afterDelete.gateways).toHaveLength(0);
    expect(snapshotChanged(afterApply, afterDelete)).toBe(true);
  });
});
