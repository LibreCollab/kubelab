import { parse } from "yaml";

import { type CertificationDomain, certificationDomains } from "./certification-roadmaps";
import {
  type CertificationTrackDefinition,
  certificationTrackDefinitions,
  type UnitDefinition,
  unitDefinitions,
} from "./curriculum";
import { quizExplanations } from "./quiz-explanations";
import { type Lesson, type LessonCheck, type LessonSpec, lessonSpecSchema } from "./schema";

export interface Unit extends UnitDefinition {
  lessons: Lesson[];
}

export interface CertificationTrack extends CertificationTrackDefinition {
  lessons: Lesson[];
}

export interface CertificationExamMeta {
  id: string;
  name: string;
  description: string;
  format: "knowledge" | "hands-on";
  questionCount: number;
  taskCount: number;
  durationMinutes: number;
  passingScore: number;
}

export const taskCounts: Record<string, number> = { kcna: 0, kcsa: 0, cka: 15, ckad: 15, cks: 15 };
export const knowledgeQuestionCounts: Record<string, number> = { kcna: 60, kcsa: 60 };
export const passingScores: Record<string, number> = {
  kcna: 75,
  kcsa: 75,
  cka: 66,
  ckad: 66,
  cks: 67,
};
export const durationMinutes: Record<string, number> = {
  kcna: 90,
  kcsa: 90,
  cka: 120,
  ckad: 120,
  cks: 120,
};

const specSources = import.meta.glob("../lessons/*.yaml", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const theorySources = import.meta.glob("../lessons/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

function fileId(path: string, extension: string): string {
  const name = path.split("/").pop() ?? path;
  return name.slice(0, -extension.length);
}

const theoryById = new Map(
  Object.entries(theorySources).map(([path, markdown]) => [fileId(path, ".md"), markdown]),
);

export const lessons: Lesson[] = Object.entries(specSources)
  .map(([path, spec]) => {
    const parsed = lessonSpecSchema.parse(parse(spec) as unknown);
    const id = fileId(path, ".yaml");

    if (parsed.id !== id) {
      throw new Error(`Lesson file ${path} must match its id "${parsed.id}"`);
    }
    if (parsed.theory !== `./${parsed.id}.md`) {
      throw new Error(`Lesson "${parsed.id}" must point theory at ./${parsed.id}.md`);
    }

    const theoryMarkdown = theoryById.get(parsed.id);
    if (theoryMarkdown === undefined) {
      throw new Error(`Lesson "${parsed.id}" is missing ./${parsed.id}.md`);
    }

    const checks = parsed.checks.map((check) =>
      check.type === "quiz" && check.explanation === undefined
        ? {
            ...check,
            ...(quizExplanations[`${parsed.id}:${check.id}`] === undefined
              ? {}
              : { explanation: quizExplanations[`${parsed.id}:${check.id}`] }),
          }
        : check,
    );

    return { ...parsed, checks, theoryMarkdown };
  })
  .sort((left, right) => left.id.localeCompare(right.id));

const unitById = new Map(unitDefinitions.map((unit) => [unit.id, unit]));

for (const lesson of lessons) {
  if (!unitById.has(lesson.unit)) {
    throw new Error(`Lesson "${lesson.id}" references unknown unit "${lesson.unit}"`);
  }

  const labels = lesson.checks.map((check) => check.label);
  if (new Set(labels).size !== labels.length) {
    throw new Error(`Lesson "${lesson.id}" has duplicate check labels`);
  }

  const quizIds = lesson.checks.flatMap((check) => (check.type === "quiz" ? [check.id] : []));
  if (new Set(quizIds).size !== quizIds.length) {
    throw new Error(`Lesson "${lesson.id}" has duplicate quiz ids`);
  }
}

export const lessonsById = new Map(lessons.map((lesson) => [lesson.id, lesson]));

export function getLesson(id: string): Lesson | undefined {
  return lessonsById.get(id);
}

export const units: Unit[] = unitDefinitions.map((unit) => ({
  ...unit,
  lessons: lessons
    .filter((lesson) => lesson.unit === unit.id)
    .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id)),
}));

export const curriculumLessons: Lesson[] = units.flatMap((unit) => unit.lessons);

export const certificationTracks: CertificationTrack[] = certificationTrackDefinitions.map(
  (track) => ({
    ...track,
    lessons: track.lessonIds.flatMap((id) => {
      const lesson = lessonsById.get(id);
      if (lesson === undefined) {
        throw new Error(`Certification track "${track.id}" references unknown lesson "${id}"`);
      }
      return [lesson];
    }),
  }),
);

export const certificationExamMeta: CertificationExamMeta[] = certificationTracks.map((track) => ({
  id: track.id,
  name: track.name,
  description: track.description,
  format: track.format,
  questionCount: knowledgeQuestionCounts[track.id] ?? 0,
  taskCount: taskCounts[track.id] ?? 0,
  durationMinutes: durationMinutes[track.id] ?? 15,
  passingScore: passingScores[track.id] ?? 70,
}));

export function getCertificationExamMeta(id: string): CertificationExamMeta | undefined {
  return certificationExamMeta.find((exam) => exam.id === id);
}

export type { CertificationDomain, Lesson, LessonCheck, LessonSpec };
export { certificationDomains, lessonSpecSchema };
