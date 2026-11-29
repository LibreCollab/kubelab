import { describe, expect, it } from "vitest";

import { loadCertificationExam, loadExamQuestionsById } from "./exam-loaders";
import { selectKnowledgeQuestionsFromPool } from "./exam-selection";
import { examQuestionsById, getCertificationExam } from "./index";

describe("async per-track exam loaders", () => {
  it("matches synchronous certification exams for all five tracks", async () => {
    for (const trackId of ["kcna", "kcsa", "cka", "ckad", "cks"]) {
      const syncExam = getCertificationExam(trackId);
      const asyncExam = await loadCertificationExam(trackId);
      expect(asyncExam).toEqual(syncExam);
    }
    expect(await loadCertificationExam("unknown")).toBeUndefined();
  });

  it("matches synchronous examQuestionsById map", async () => {
    const loaded = await loadExamQuestionsById();
    expect(loaded.size).toBe(examQuestionsById.size);
    for (const [id, question] of examQuestionsById) {
      expect(loaded.get(id)).toEqual(question);
    }
  });

  it("handles negative runKey, negative count, and oversized quotas without hanging", () => {
    const kcna = getCertificationExam("kcna");
    expect(kcna).toBeDefined();
    if (kcna === undefined) {
      return;
    }
    expect(selectKnowledgeQuestionsFromPool("kcna", kcna.questionPool, -5, 0)).toEqual([]);
    expect(selectKnowledgeQuestionsFromPool("kcna", kcna.questionPool, 60, -3)).toHaveLength(60);
    expect(
      selectKnowledgeQuestionsFromPool("kcna", kcna.questionPool.slice(0, 5), 60, 0).length,
    ).toBeLessThanOrEqual(5);
  });
});
