import type {
  KubePersistentVolume,
  KubePersistentVolumeClaim,
  KubeStorageClass,
  Pod,
} from "../types";
import type { EngineContext } from "./context";
import { parseMemoryBytes } from "./helpers";

export function reconcileStorage(ctx: EngineContext): void {
  for (const claim of ctx.store.list<KubePersistentVolumeClaim>("PersistentVolumeClaim")) {
    if (claim.status.phase !== "Pending") {
      continue;
    }
    const request = claim.spec.resources.requests.storage;
    const requestBytes = parseMemoryBytes(request);
    const accessModes = claim.spec.accessModes;
    const storageClass =
      claim.spec.storageClassName === undefined
        ? undefined
        : ctx.store.get<KubeStorageClass>("StorageClass", claim.spec.storageClassName, "");
    if (storageClass?.volumeBindingMode === "WaitForFirstConsumer" && !claimInUse(ctx, claim)) {
      continue;
    }

    const volume = ctx.store
      .list<KubePersistentVolume>("PersistentVolume")
      .find(
        (candidate) =>
          candidate.status.phase === "Available" &&
          parseMemoryBytes(candidate.spec.capacity.storage) >= requestBytes &&
          accessModes.every((mode) => candidate.spec.accessModes.includes(mode)) &&
          (claim.spec.storageClassName === undefined ||
            candidate.spec.storageClassName === claim.spec.storageClassName),
      );

    if (volume !== undefined) {
      ctx.store.upsert({
        ...volume,
        spec: {
          ...volume.spec,
          claimRef: { namespace: claim.metadata.namespace, name: claim.metadata.name },
        },
        status: { phase: "Bound" },
      });
      ctx.store.upsert({
        ...claim,
        spec: { ...claim.spec, volumeName: volume.metadata.name },
        status: { phase: "Bound", capacity: volume.spec.capacity.storage },
      });
      continue;
    }

    if (storageClass === undefined || storageClass.provisioner === "kubernetes.io/no-provisioner") {
      continue;
    }

    const volumeName = `pvc-${claim.metadata.uid.toLowerCase()}`;
    ctx.store.upsert<KubePersistentVolume>({
      apiVersion: "v1",
      kind: "PersistentVolume",
      metadata: {
        name: volumeName,
        namespace: "",
        labels: {},
        uid: ctx.nextUid("pv"),
        resourceVersion: 0,
        creationTick: ctx.clock.tick,
      },
      spec: {
        capacity: { storage: request },
        accessModes,
        ...(storageClass.reclaimPolicy === undefined
          ? {}
          : { reclaimPolicy: storageClass.reclaimPolicy }),
        ...(claim.spec.storageClassName === undefined
          ? {}
          : { storageClassName: claim.spec.storageClassName }),
        claimRef: { namespace: claim.metadata.namespace, name: claim.metadata.name },
      },
      status: { phase: "Bound" },
    });
    ctx.store.upsert({
      ...claim,
      spec: { ...claim.spec, volumeName },
      status: { phase: "Bound", capacity: request },
    });
  }
}

function claimInUse(ctx: EngineContext, claim: KubePersistentVolumeClaim): boolean {
  return ctx.store
    .list<Pod>("Pod", claim.metadata.namespace)
    .some((pod) =>
      (pod.spec.volumes ?? []).some(
        (volume) => volume.persistentVolumeClaim?.claimName === claim.metadata.name,
      ),
    );
}
