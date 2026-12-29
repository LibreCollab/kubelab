import { certificationDomains } from "./certification-roadmaps";
import type { CertificationTaskSeed } from "./certification-tasks/types";
import type { KnowledgeQuestion } from "./knowledge-questions/types";
import {
  type CertificationTrack,
  durationMinutes,
  knowledgeQuestionCounts,
  lessonsById,
  passingScores,
  taskCounts,
} from "./lessons-index";
import type { LessonCheck, LessonSpec } from "./schema";

export interface ExamQuestion {
  id: string;
  prompt: string;
  options: string[];
  answer: number;
  lessonId: string;
  lessonTitle: string;
  unit: string;
  label: string;
  explanation?: string;
  domainId?: string;
}

export interface ExamTask {
  id: string;
  title: string;
  instruction: string;
  lessonId: string;
  unit: string;
  scenario: LessonSpec["scenario"];
  checks: LessonCheck[];
}

export interface CertificationExam {
  id: string;
  name: string;
  description: string;
  format: "knowledge" | "hands-on";
  questionCount: number;
  durationMinutes: number;
  passingScore: number;
  questions: ExamQuestion[];
  labs: Array<{ lessonId: string; lessonTitle: string }>;
  taskCount: number;
  taskPool: ExamTask[];
  tasks: ExamTask[];
  questionPool: ExamQuestion[];
}

export function normalizeTaskCheck(raw: Record<string, unknown>): LessonCheck {
  if (raw.type === "pod" || raw.type === "deployment") {
    return {
      ...raw,
      namespace: raw.namespace ?? "default",
      labels: raw.labels ?? {},
    } as LessonCheck;
  }
  if (raw.type === "configmap") {
    return { ...raw, namespace: raw.namespace ?? "default", data: raw.data ?? {} } as LessonCheck;
  }
  if (raw.type === "secret") {
    return { ...raw, namespace: raw.namespace ?? "default", keys: raw.keys ?? [] } as LessonCheck;
  }
  if (
    raw.type === "env" ||
    raw.type === "service" ||
    raw.type === "dns" ||
    raw.type === "ingress" ||
    raw.type === "command"
  ) {
    return { ...raw, namespace: raw.namespace ?? "default" } as LessonCheck;
  }
  return raw as LessonCheck;
}

function questionSortKey(trackId: string, questionId: string): number {
  let hash = 2166136261;
  for (const value of `${trackId}:${questionId}`) {
    hash ^= value.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function allocateQuestions(weights: number[], count: number): number[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0 || count <= 0) {
    return weights.map(() => 0);
  }
  const exact = weights.map((weight) => (weight / total) * count);
  const counts = exact.map((value) => Math.floor(value));
  let remaining = count - counts.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((left, right) => right.remainder - left.remainder || left.index - right.index);
  for (const entry of order) {
    if (remaining <= 0) {
      break;
    }
    counts[entry.index] = (counts[entry.index] ?? 0) + 1;
    remaining -= 1;
  }
  return counts;
}

export function toExamQuestion(question: KnowledgeQuestion): ExamQuestion {
  const lesson = lessonsById.get(question.lessonId);
  return {
    id: question.id,
    prompt: question.prompt,
    options: question.options,
    answer: question.answer,
    lessonId: question.lessonId,
    lessonTitle: lesson?.title ?? question.lessonTitle,
    unit: question.unit,
    label: question.label,
    explanation: question.explanation,
    domainId: question.domainId,
  };
}

export function selectKnowledgeQuestionsFromPool(
  trackId: string,
  pool: ExamQuestion[],
  count: number,
  runKey = 0,
): ExamQuestion[] {
  const domains = certificationDomains.filter((domain) => domain.trackId === trackId);
  if (pool.length === 0 || domains.length === 0 || count <= 0) {
    return [];
  }
  const quotas = allocateQuestions(
    domains.map((domain) => domain.weight),
    count,
  );
  let bucketOffset = ((runKey % 4) + 4) % 4;
  const chosen = domains.flatMap((domain, index) => {
    const quota = quotas[index] ?? 0;
    const sorted = pool
      .filter((question) => question.domainId === domain.id)
      .sort(
        (left, right) =>
          questionSortKey(`${trackId}:${runKey}`, left.id) -
          questionSortKey(`${trackId}:${runKey}`, right.id),
      );
    const bucketOrder = [0, 1, 2, 3].map((answer) => (answer + bucketOffset) % 4);
    bucketOffset = (bucketOffset + quota) % 4;
    const buckets = bucketOrder.map((answer) =>
      sorted.filter((question) => question.answer === answer),
    );
    const selected: ExamQuestion[] = [];
    let remaining = quota;
    while (remaining > 0) {
      let progressed = false;
      for (const bucket of buckets) {
        const next = bucket.shift();
        if (next !== undefined && remaining > 0) {
          selected.push(next);
          remaining -= 1;
          progressed = true;
        }
      }
      if (!progressed) {
        break;
      }
    }
    return selected;
  });

  return chosen.sort(
    (left, right) =>
      questionSortKey(`${trackId}:${runKey}:order`, left.id) -
      questionSortKey(`${trackId}:${runKey}:order`, right.id),
  );
}

export function buildCertificationExam(
  track: CertificationTrack,
  questionPool: ExamQuestion[],
  taskSeeds: CertificationTaskSeed[],
): CertificationExam {
  const questionCount = knowledgeQuestionCounts[track.id] ?? 0;
  const questions =
    questionCount === 0
      ? []
      : selectKnowledgeQuestionsFromPool(track.id, questionPool, questionCount);
  const taskPool: ExamTask[] = taskSeeds.map((seed) => ({
    id: seed.id,
    title: seed.title,
    instruction: seed.instruction,
    lessonId: "certification",
    unit: seed.unit,
    scenario: seed.scenario,
    checks: seed.checks.map(normalizeTaskCheck),
  }));
  const taskCount = taskCounts[track.id] ?? 0;

  return {
    id: track.id,
    name: track.name,
    description: track.description,
    format: track.format,
    questionCount,
    durationMinutes: durationMinutes[track.id] ?? 15,
    passingScore: passingScores[track.id] ?? 70,
    questions,
    labs: [...new Map(questions.map((question) => [question.lessonId, question])).values()]
      .slice(0, 4)
      .map((question) => ({
        lessonId: question.lessonId,
        lessonTitle: question.lessonTitle,
      })),
    taskCount,
    taskPool,
    tasks: taskPool.slice(0, taskCount),
    questionPool: track.format === "knowledge" ? questionPool : [],
  };
}

export function examQuestionsForRun(exam: CertificationExam, runKey: number): ExamQuestion[] {
  if (exam.format !== "knowledge") {
    return exam.questions;
  }
  return selectKnowledgeQuestionsFromPool(exam.id, exam.questionPool, exam.questionCount, runKey);
}
