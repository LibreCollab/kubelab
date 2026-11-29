import { certificationTaskSeeds } from "./certification-tasks";
import {
  buildCertificationExam,
  type CertificationExam,
  type ExamQuestion,
  type ExamTask,
  examQuestionsForRun,
  toExamQuestion,
} from "./exam-selection";
import { knowledgeByTrack } from "./knowledge-questions";
import { certificationTracks } from "./lessons-index";

const labTaskPools: Record<string, string[]> = {
  cka: ["cka"],
  ckad: ["ckad"],
  cks: ["cks"],
};

export const certificationExams: CertificationExam[] = certificationTracks.map((track) => {
  const questionPool =
    track.format === "knowledge"
      ? (knowledgeByTrack[track.id as keyof typeof knowledgeByTrack] ?? []).map(toExamQuestion)
      : [];
  const taskSeeds = (labTaskPools[track.id] ?? []).flatMap(
    (poolTrack) => certificationTaskSeeds[poolTrack] ?? [],
  );
  return buildCertificationExam(track, questionPool, taskSeeds);
});

export const examQuestionsById = new Map(
  [...knowledgeByTrack.kcna, ...knowledgeByTrack.kcsa].map(
    (question) => [question.id, toExamQuestion(question)] as const,
  ),
);

export function getCertificationExam(id: string): CertificationExam | undefined {
  return certificationExams.find((exam) => exam.id === id);
}

export {
  type CertificationDomain,
  type CertificationExamMeta,
  type CertificationTrack,
  certificationDomains,
  certificationExamMeta,
  certificationTracks,
  curriculumLessons,
  getCertificationExamMeta,
  getLesson,
  type Lesson,
  type LessonCheck,
  type LessonSpec,
  lessonSpecSchema,
  lessons,
  lessonsById,
  type Unit,
  units,
} from "./lessons-index";
export type { CertificationExam, ExamQuestion, ExamTask };
export { examQuestionsForRun };
