import { describe, expect, it } from "vitest";
import { parse } from "yaml";

import pods101Spec from "../lessons/pods-101.yaml?raw";
import {
  certificationDomains,
  certificationExams,
  certificationTracks,
  curriculumLessons,
  getLesson,
  lessons,
  units,
} from "./index";
import { checkSchema, lessonSpecSchema } from "./schema";

describe("content", () => {
  it("loads the sample lesson with theory", () => {
    const lesson = getLesson("pods-101");
    expect(lesson?.title).toBe("Your first Pod");
    expect(lesson?.theoryMarkdown).toContain("A Pod is the smallest deployable unit");
  });

  it("validates the raw YAML spec", () => {
    expect(() => lessonSpecSchema.parse(parse(pods101Spec) as unknown)).not.toThrow();
  });

  it("has unique lesson ids", () => {
    const ids = new Set(lessons.map((lesson) => lesson.id));
    expect(ids.size).toBe(lessons.length);
  });

  it("has unique check labels per lesson", () => {
    for (const lesson of lessons) {
      const labels = lesson.checks.map((check) => check.label);
      expect(new Set(labels).size).toBe(labels.length);
    }
  });

  it("covers every core unit and certification track", () => {
    const coreUnits = units.filter((unit) => unit.number <= 12);
    expect(coreUnits.every((unit) => unit.lessons.length > 0)).toBe(true);
    expect(certificationTracks.every((track) => track.lessons.length > 0)).toBe(true);
    expect(
      lessons
        .flatMap((lesson) => lesson.checks)
        .filter((check) => check.type === "quiz")
        .every((check) => check.explanation !== undefined),
    ).toBe(true);
    expect(
      certificationExams.some((exam) =>
        exam.questions.some((question) => question.explanation !== undefined),
      ),
    ).toBe(true);
    expect(lessons.length).toBeGreaterThanOrEqual(40);
    for (const lesson of lessons) {
      for (const prereq of lesson.prereqs) {
        expect(prereq).not.toBe(lesson.id);
        expect(lessons.some((candidate) => candidate.id === prereq)).toBe(true);
      }
    }
    const lessonIds = new Set(lessons.map((lesson) => lesson.id));
    const taskIds = new Set(
      certificationExams.flatMap((exam) => exam.taskPool.map((task) => task.id)),
    );
    expect(new Set(certificationDomains.map((domain) => domain.id)).size).toBe(
      certificationDomains.length,
    );
    for (const track of certificationTracks) {
      const domains = certificationDomains.filter((domain) => domain.trackId === track.id);
      expect(domains.length).toBeGreaterThan(0);
      expect(domains.reduce((sum, domain) => sum + domain.weight, 0)).toBe(100);
      for (const domain of domains) {
        expect(domain.lessonIds.every((id) => lessonIds.has(id))).toBe(true);
        const exam = certificationExams.find((item) => item.id === track.id);
        const poolIds = new Set(exam?.taskPool.map((task) => task.id) ?? []);
        expect(
          domain.taskIds.every((id) => poolIds.has(id) || taskIds.has(id)),
          `${domain.id}: ${domain.taskIds.filter((id) => !poolIds.has(id) && !taskIds.has(id)).join(", ")}`,
        ).toBe(true);
        if (track.format === "hands-on") {
          expect(
            domain.taskIds.length,
            `${domain.id} should map at least 5 hands-on tasks`,
          ).toBeGreaterThanOrEqual(5);
        }
      }
    }
    for (const track of certificationTracks) {
      const exam = certificationExams.find((candidate) => candidate.id === track.id);
      expect(exam).toBeDefined();
      if (exam === undefined) {
        continue;
      }
      if (exam.taskCount > 0) {
        expect(exam.taskPool.length).toBeGreaterThan(exam.taskCount);
      }
      expect(new Set(exam.taskPool.map((task) => task.id)).size).toBe(exam.taskPool.length);
      expect(exam.taskPool.every((task) => task.lessonId === "certification")).toBe(true);
      const validUnits = new Set(units.map((unit) => unit.id));
      for (const task of exam.taskPool) {
        expect(validUnits.has(task.unit), `${task.id} has unknown unit "${task.unit}"`).toBe(true);
        for (const check of task.checks) {
          expect(checkSchema.safeParse(check).success, `${task.id}: ${check.label}`).toBe(true);
        }
      }
    }
    expect(
      lessons
        .filter((lesson) => lesson.unit !== "certification")
        .every((lesson) => lesson.checks.some((check) => check.type !== "quiz")),
    ).toBe(true);
  });

  it("distributes lesson quiz answers across option positions without streaks", () => {
    const curriculumQuizzes = curriculumLessons.flatMap((lesson) =>
      lesson.checks.flatMap((check) =>
        check.type === "quiz" ? [{ lessonId: lesson.id, check }] : [],
      ),
    );
    expect(curriculumQuizzes.length).toBeGreaterThanOrEqual(60);

    const counts = [0, 1, 2].map(
      (index) => curriculumQuizzes.filter((entry) => entry.check.answer === index).length,
    );
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(2);

    // Prevent long streaks of identical answer letters in curriculum order
    for (let i = 2; i < curriculumQuizzes.length; i += 1) {
      const a = curriculumQuizzes[i - 2]?.check.answer;
      const b = curriculumQuizzes[i - 1]?.check.answer;
      const c = curriculumQuizzes[i]?.check.answer;
      expect(a === b && b === c, `streak at index ${i} (${curriculumQuizzes[i]?.lessonId})`).toBe(
        false,
      );
    }

    // Multi-quiz lessons must not reuse the same answer slot across all their questions
    for (const lesson of lessons) {
      const quizAnswers = lesson.checks.flatMap((check) =>
        check.type === "quiz" ? [check.answer] : [],
      );
      if (quizAnswers.length > 1) {
        expect(new Set(quizAnswers).size, lesson.id).toBe(quizAnswers.length);
      }
    }
  });
});
