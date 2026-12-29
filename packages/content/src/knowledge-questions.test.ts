import { describe, expect, it } from "vitest";

import {
  certificationDomains,
  certificationExams,
  examQuestionsForRun,
  lessonsById,
} from "./index";
import { knowledgeByTrack } from "./knowledge-questions";

describe("knowledge question banks", () => {
  for (const track of ["kcna", "kcsa"] as const) {
    const bank = knowledgeByTrack[track];

    it(`${track} has 150 validated questions`, () => {
      expect(bank).toHaveLength(150);
      expect(new Set(bank.map((question) => question.id)).size).toBe(150);
      expect(new Set(bank.map((question) => question.prompt)).size).toBe(150);
      const normalizedPrompts = bank.map((question) =>
        question.prompt
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, " ")
          .trim(),
      );
      expect(new Set(normalizedPrompts).size).toBe(150);

      const scenarioCount = bank.filter(
        (question) =>
          question.prompt.includes("Given ") ||
          question.prompt.includes("Scenario:") ||
          question.prompt.includes("kubectl "),
      ).length;
      expect(scenarioCount).toBeGreaterThanOrEqual(25);

      const validUnits = new Set([...lessonsById.values()].map((lesson) => lesson.unit));
      for (const question of bank) {
        expect(question.options).toHaveLength(4);
        expect(new Set(question.options).size).toBe(4);
        expect(question.answer).toBeGreaterThanOrEqual(0);
        expect(question.answer).toBeLessThan(4);
        expect(question.explanation.length).toBeGreaterThan(20);
        expect(lessonsById.has(question.lessonId)).toBe(true);
        expect(validUnits.has(question.unit), `${question.id}: unit ${question.unit}`).toBe(true);
      }
    });

    it(`${track} matches domain quotas and answer balance`, () => {
      const domains = certificationDomains.filter((domain) => domain.trackId === track);
      for (const domain of domains) {
        expect(
          bank.filter((question) => question.domainId === domain.id),
          domain.id,
        ).toHaveLength(domain.weight * 1.5);
      }

      const answers = [0, 1, 2, 3].map(
        (answer) => bank.filter((question) => question.answer === answer).length,
      );
      expect(Math.max(...answers) - Math.min(...answers)).toBeLessThanOrEqual(2);

      // Verify answer positions are not a rigid 0,1,2,3 repeating cycle inside a domain
      const firstDomain = domains[0];
      if (firstDomain !== undefined) {
        const domainAnswers = bank
          .filter((question) => question.domainId === firstDomain.id)
          .map((question) => question.answer);
        const cyclic = domainAnswers.map((_, index) => index % 4);
        expect(domainAnswers).not.toEqual(cyclic);
      }
    });

    it(`${track} exam draws 60 questions with weighted domains`, () => {
      const exam = certificationExams.find((candidate) => candidate.id === track);
      expect(exam).toBeDefined();
      if (exam === undefined) {
        return;
      }

      expect(exam.questionPool).toHaveLength(150);
      for (const question of exam.questionPool) {
        expect(question.lessonTitle, question.id).toBe(lessonsById.get(question.lessonId)?.title);
      }
      expect(exam.questions).toHaveLength(60);
      expect(exam.questions.every((question) => question.explanation !== undefined)).toBe(true);
      expect(new Set(exam.questions.map((question) => question.id)).size).toBe(60);
      const domainCounts = certificationDomains
        .filter((domain) => domain.trackId === track)
        .map((domain) => ({
          domain,
          count: exam.questions.filter((question) => question.domainId === domain.id).length,
        }));
      for (const { domain, count } of domainCounts) {
        expect(Math.abs(count - (domain.weight / 100) * 60), domain.id).toBeLessThanOrEqual(1);
      }
      const answers = [0, 1, 2, 3].map(
        (answer) => exam.questions.filter((question) => question.answer === answer).length,
      );
      expect(Math.max(...answers) - Math.min(...answers)).toBeLessThanOrEqual(2);

      // Verify questions are interleaved across domains rather than contiguous domain blocks
      let domainTransitions = 0;
      for (let i = 1; i < exam.questions.length; i += 1) {
        if (exam.questions[i]?.domainId !== exam.questions[i - 1]?.domainId) {
          domainTransitions += 1;
        }
      }
      expect(domainTransitions).toBeGreaterThan(domainCounts.length * 2);
    });

    it(`${track} rotates questions between runs`, () => {
      const exam = certificationExams.find((candidate) => candidate.id === track);
      expect(exam).toBeDefined();
      if (exam === undefined) {
        return;
      }

      const runs = [0, 1, 2, 3].map((runKey) => examQuestionsForRun(exam, runKey));
      expect(runs[0]).toHaveLength(60);
      expect(runs[1]).toHaveLength(60);
      expect(runs[0]?.map((question) => question.id)).not.toEqual(
        runs[1]?.map((question) => question.id),
      );
      for (const questions of runs) {
        const domainCounts = certificationDomains
          .filter((domain) => domain.trackId === track)
          .map((domain) => questions.filter((question) => question.domainId === domain.id).length);
        expect(domainCounts.reduce((sum, count) => sum + count, 0)).toBe(60);
        const answers = [0, 1, 2, 3].map(
          (answer) => questions.filter((question) => question.answer === answer).length,
        );
        expect(Math.max(...answers) - Math.min(...answers)).toBeLessThanOrEqual(2);
      }
    });
  }
});
