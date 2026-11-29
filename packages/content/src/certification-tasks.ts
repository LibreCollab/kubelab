import { ckaTaskSeeds } from "./certification-tasks/cka";
import { ckadTaskSeeds } from "./certification-tasks/ckad";
import { cksTaskSeeds } from "./certification-tasks/cks";
import { kcnaTaskSeeds } from "./certification-tasks/kcna";
import { kcsaTaskSeeds } from "./certification-tasks/kcsa";
import type { CertificationTaskSeed } from "./certification-tasks/types";

export type { CertificationTaskSeed } from "./certification-tasks/types";

export const certificationTaskSeeds: Record<string, CertificationTaskSeed[]> = {
  kcna: kcnaTaskSeeds,
  kcsa: kcsaTaskSeeds,
  cka: ckaTaskSeeds,
  ckad: ckadTaskSeeds,
  cks: cksTaskSeeds,
};
