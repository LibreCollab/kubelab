import type { CertificationTaskSeed } from "./certification-tasks/types";
import {
  buildCertificationExam,
  type CertificationExam,
  type ExamQuestion,
  type ExamTask,
  examQuestionsForRun,
  toExamQuestion,
} from "./exam-selection";
import { buildKnowledgeQuestions } from "./knowledge-questions/builder";
import { certificationTracks } from "./lessons-index";

async function loadTrackQuestions(trackId: string): Promise<ExamQuestion[]> {
  if (trackId === "kcna") {
    const { kcnaKnowledgeSeeds } = await import("./knowledge-questions/kcna");
    return buildKnowledgeQuestions(kcnaKnowledgeSeeds).map(toExamQuestion);
  }
  if (trackId === "kcsa") {
    const { kcsaKnowledgeSeeds } = await import("./knowledge-questions/kcsa");
    return buildKnowledgeQuestions(kcsaKnowledgeSeeds).map(toExamQuestion);
  }
  return [];
}

async function loadTrackTasks(trackId: string): Promise<CertificationTaskSeed[]> {
  if (trackId === "cka") {
    const { ckaTaskSeeds } = await import("./certification-tasks/cka");
    return ckaTaskSeeds;
  }
  if (trackId === "ckad") {
    const { ckadTaskSeeds } = await import("./certification-tasks/ckad");
    return ckadTaskSeeds;
  }
  if (trackId === "cks") {
    const { cksTaskSeeds } = await import("./certification-tasks/cks");
    return cksTaskSeeds;
  }
  return [];
}

export async function loadCertificationExam(
  trackId: string,
): Promise<CertificationExam | undefined> {
  const track = certificationTracks.find((candidate) => candidate.id === trackId);
  if (track === undefined) {
    return undefined;
  }
  const [questionPool, taskSeeds] = await Promise.all([
    track.format === "knowledge" ? loadTrackQuestions(track.id) : Promise.resolve([]),
    track.format === "hands-on" ? loadTrackTasks(track.id) : Promise.resolve([]),
  ]);
  return buildCertificationExam(track, questionPool, taskSeeds);
}

export async function loadExamQuestionsById(): Promise<Map<string, ExamQuestion>> {
  const [kcna, kcsa] = await Promise.all([loadTrackQuestions("kcna"), loadTrackQuestions("kcsa")]);
  return new Map([...kcna, ...kcsa].map((question) => [question.id, question] as const));
}

export type { CertificationExam, ExamQuestion, ExamTask };
export { examQuestionsForRun };
