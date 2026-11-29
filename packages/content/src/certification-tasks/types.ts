import type { LessonSpec } from "../schema";

export interface CertificationTaskSeed {
  id: string;
  title: string;
  unit: string;
  instruction: string;
  scenario: LessonSpec["scenario"];
  checks: Array<Record<string, unknown>>;
}

export const node = { name: "node-1", cpu: "4", memory: "8Gi" };
export const scenario = (
  files: Record<string, string> = {},
  objects: unknown[] = [],
  nodes: LessonSpec["scenario"]["nodes"] = [node],
): LessonSpec["scenario"] => ({
  nodes,
  objects: objects as LessonSpec["scenario"]["objects"],
  files,
});

export const get = (label: string, resource: string, name?: string): Record<string, unknown> => ({
  type: "command",
  label,
  verb: "get",
  resource,
  ...(name === undefined ? {} : { name }),
});

export const describe = (
  label: string,
  resource: string,
  name: string,
  namespace?: string,
): Record<string, unknown> => ({
  type: "command",
  label,
  verb: "describe",
  resource,
  name,
  ...(namespace === undefined ? {} : { namespace }),
});

export const deploymentManifest = (
  name: string,
  replicas: number,
  image = "nginx",
): string => `apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${name}
spec:
  replicas: ${replicas}
  template:
    labels:
      app: ${name}
    containers:
      - name: ${name}
        image: ${image}
`;

export const serviceManifest = (name: string): string => `apiVersion: v1
kind: Service
metadata:
  name: ${name}
spec:
  selector:
    app: ${name}
  ports:
    - port: 80
      targetPort: 80
`;

export const pod = (
  name: string,
  labels: Record<string, string>,
  ip: string,
  ready = true,
): unknown => ({
  kind: "Pod",
  metadata: { name, labels },
  spec: { nodeName: "node-1", containers: [{ name, image: "nginx" }] },
  status: {
    phase: "Running",
    podIP: ip,
    conditions: [{ type: "Ready", status: ready ? "True" : "False" }],
  },
});

export const service = (name: string, selector: Record<string, string>, ip: string): unknown => ({
  kind: "Service",
  metadata: { name },
  spec: { type: "ClusterIP", selector, ports: [{ port: 80, targetPort: 80 }], clusterIP: ip },
});
