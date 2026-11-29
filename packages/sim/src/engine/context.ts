import type { VirtualClock } from "../clock";
import type { EventBus } from "../events";
import type { ClusterStore } from "../store";

export interface EngineContext {
  readonly store: ClusterStore;
  readonly clock: VirtualClock;
  readonly events: EventBus;
  readonly files: Record<string, string>;
  nextUid(prefix: string): string;
  nextPodIp(): string;
  nextServiceIp(): string;
  nextNodePort(): number;
  customKind(resource: string): string;
  seedObject(raw: unknown): void;
  reconcile(): void;
}
