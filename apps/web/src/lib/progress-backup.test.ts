import { describe, expect, it } from "vitest";

import { BACKUP_SCHEMA_VERSION, parseProgressBackup } from "./progress-backup";

describe("parseProgressBackup", () => {
  it("parses a valid versioned backup with all tables", () => {
    const raw = JSON.stringify({
      version: BACKUP_SCHEMA_VERSION,
      exportedAt: "2026-11-29T00:00:00.000Z",
      lessons: [
        {
          lessonId: "containers-101",
          status: "completed",
          answers: { q1: 0 },
          xp: 50,
          completedAt: 1700000000000,
          updatedAt: 1700000000000,
        },
      ],
      meta: [{ key: "activityDates", value: ["2026-11-29"] }],
      examAttempts: [
        {
          trackId: "kcna",
          completedAt: 1700000000000,
          score: 48,
          total: 60,
          passed: true,
          answers: { q1: 0 },
          weakUnits: [],
        },
      ],
      labExamAttempts: [],
      reviewCards: [
        {
          id: "kcna:q1",
          trackId: "kcna",
          questionId: "q1",
          dueAt: 1700000000000,
          intervalDays: 1,
          lapses: 0,
          reps: 0,
        },
      ],
      readinessSnapshots: [
        {
          trackId: "kcna",
          dateKey: "2026-11-29",
          score: 72,
          createdAt: 1700000000000,
        },
      ],
    });

    const parsed = parseProgressBackup(raw);
    expect(parsed.version).toBe(1);
    expect(parsed.lessons).toHaveLength(1);
    expect(parsed.lessons[0]?.lessonId).toBe("containers-101");
    expect(parsed.reviewCards).toHaveLength(1);
  });

  it("rejects malformed JSON", () => {
    expect(() => parseProgressBackup("{not-json")).toThrow("Invalid JSON file.");
  });

  it("rejects unsupported schema versions", () => {
    const raw = JSON.stringify({
      version: 99,
      exportedAt: "2026-11-29T00:00:00.000Z",
      lessons: [],
      meta: [],
      examAttempts: [],
      labExamAttempts: [],
      reviewCards: [],
      readinessSnapshots: [],
    });
    expect(() => parseProgressBackup(raw)).toThrow("Unsupported backup version");
  });

  it("rejects invalid lesson row shapes", () => {
    const raw = JSON.stringify({
      version: 1,
      exportedAt: "2026-11-29T00:00:00.000Z",
      lessons: [{ lessonId: 123 }],
      meta: [],
      examAttempts: [],
      labExamAttempts: [],
      reviewCards: [],
      readinessSnapshots: [],
    });
    expect(() => parseProgressBackup(raw)).toThrow("invalid lesson progress");
  });

  it("rejects exam and lab-exam rows missing required fields", () => {
    const badExam = JSON.stringify({
      version: 1,
      exportedAt: "2026-11-29T00:00:00.000Z",
      lessons: [],
      meta: [],
      examAttempts: [{ id: "1", trackId: "kcna", score: 10, total: 20, passed: false }],
      labExamAttempts: [],
      reviewCards: [],
      readinessSnapshots: [],
    });
    expect(() => parseProgressBackup(badExam)).toThrow("invalid exam attempt");

    const badLabExam = JSON.stringify({
      version: 1,
      exportedAt: "2026-11-29T00:00:00.000Z",
      lessons: [],
      meta: [],
      examAttempts: [],
      labExamAttempts: [{ id: "1", trackId: "cka", completedAt: 100 }],
      reviewCards: [],
      readinessSnapshots: [],
    });
    expect(() => parseProgressBackup(badLabExam)).toThrow("invalid lab exam attempt");

    const badExamId = JSON.stringify({
      version: 1,
      exportedAt: "2026-11-29T00:00:00.000Z",
      lessons: [],
      meta: [],
      examAttempts: [
        {
          id: "not-a-number",
          trackId: "kcna",
          completedAt: 100,
          score: 10,
          total: 20,
          passed: false,
          answers: {},
          weakUnits: [],
        },
      ],
      labExamAttempts: [],
      reviewCards: [],
      readinessSnapshots: [],
    });
    expect(() => parseProgressBackup(badExamId)).toThrow("invalid exam attempt");
  });
});
