import type { ExamAttempt, LabExamAttempt, ReviewCard } from "./certification";
import type { ReadinessSnapshot } from "./certification-roadmap";
import type { LessonProgress } from "./progress";
import { progressDb } from "./progress-db";

export const BACKUP_SCHEMA_VERSION = 1;

export interface MetaBackupRow {
  key: string;
  value: unknown;
}

export interface ProgressBackup {
  version: typeof BACKUP_SCHEMA_VERSION;
  exportedAt: string;
  lessons: LessonProgress[];
  meta: MetaBackupRow[];
  examAttempts: ExamAttempt[];
  labExamAttempts: LabExamAttempt[];
  reviewCards: ReviewCard[];
  readinessSnapshots: ReadinessSnapshot[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOptionalFiniteNumber(value: unknown): boolean {
  return value === undefined || (typeof value === "number" && Number.isFinite(value));
}

function isLessonRow(value: unknown): value is LessonProgress {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.lessonId === "string" &&
    (value.status === "in_progress" || value.status === "completed") &&
    isNumberRecord(value.answers) &&
    typeof value.xp === "number" &&
    Number.isFinite(value.xp) &&
    typeof value.updatedAt === "number" &&
    Number.isFinite(value.updatedAt) &&
    isOptionalFiniteNumber(value.completedAt)
  );
}

function isMetaRow(value: unknown): value is MetaBackupRow {
  return isRecord(value) && typeof value.key === "string" && "value" in value;
}

function isNumberRecord(value: unknown): value is Record<string, number> {
  return (
    isRecord(value) &&
    Object.values(value).every((entry) => typeof entry === "number" && Number.isFinite(entry))
  );
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function isLabTaskResult(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.taskId === "string" &&
    typeof value.title === "string" &&
    typeof value.unit === "string" &&
    typeof value.passed === "boolean" &&
    typeof value.passedChecks === "number" &&
    Number.isFinite(value.passedChecks) &&
    typeof value.totalChecks === "number" &&
    Number.isFinite(value.totalChecks)
  );
}

function isReviewCard(value: unknown): value is ReviewCard {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.trackId === "string" &&
    typeof value.questionId === "string" &&
    typeof value.dueAt === "number" &&
    Number.isFinite(value.dueAt) &&
    typeof value.intervalDays === "number" &&
    Number.isFinite(value.intervalDays) &&
    typeof value.lapses === "number" &&
    Number.isFinite(value.lapses) &&
    isOptionalFiniteNumber(value.reps)
  );
}

function isExamAttempt(value: unknown): value is ExamAttempt {
  return (
    isRecord(value) &&
    isOptionalFiniteNumber(value.id) &&
    typeof value.trackId === "string" &&
    typeof value.completedAt === "number" &&
    Number.isFinite(value.completedAt) &&
    typeof value.score === "number" &&
    Number.isFinite(value.score) &&
    typeof value.total === "number" &&
    Number.isFinite(value.total) &&
    typeof value.passed === "boolean" &&
    isNumberRecord(value.answers) &&
    isStringArray(value.weakUnits)
  );
}

function isLabExamAttempt(value: unknown): value is LabExamAttempt {
  return (
    isRecord(value) &&
    isOptionalFiniteNumber(value.id) &&
    typeof value.trackId === "string" &&
    typeof value.completedAt === "number" &&
    Number.isFinite(value.completedAt) &&
    typeof value.score === "number" &&
    Number.isFinite(value.score) &&
    typeof value.total === "number" &&
    Number.isFinite(value.total) &&
    typeof value.percent === "number" &&
    Number.isFinite(value.percent) &&
    typeof value.passed === "boolean" &&
    Array.isArray(value.taskResults) &&
    value.taskResults.every(isLabTaskResult)
  );
}

function isReadinessSnapshot(value: unknown): value is ReadinessSnapshot {
  return (
    isRecord(value) &&
    isOptionalFiniteNumber(value.id) &&
    typeof value.trackId === "string" &&
    typeof value.dateKey === "string" &&
    typeof value.score === "number" &&
    Number.isFinite(value.score) &&
    typeof value.createdAt === "number" &&
    Number.isFinite(value.createdAt)
  );
}

export function parseProgressBackup(raw: string): ProgressBackup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Invalid JSON file.");
  }

  if (!isRecord(parsed)) {
    throw new Error("Backup must be a JSON object.");
  }

  if (parsed.version !== BACKUP_SCHEMA_VERSION) {
    throw new Error(`Unsupported backup version: ${String(parsed.version ?? "missing")}.`);
  }

  if (typeof parsed.exportedAt !== "string") {
    throw new Error("Backup is missing exportedAt timestamp.");
  }

  const requiredArrays = [
    "lessons",
    "meta",
    "examAttempts",
    "labExamAttempts",
    "reviewCards",
    "readinessSnapshots",
  ] as const;

  for (const key of requiredArrays) {
    if (!Array.isArray(parsed[key])) {
      throw new Error(`Backup field "${key}" must be an array.`);
    }
  }

  if (!(parsed.lessons as unknown[]).every(isLessonRow)) {
    throw new Error("Backup contains invalid lesson progress records.");
  }
  if (!(parsed.meta as unknown[]).every(isMetaRow)) {
    throw new Error("Backup contains invalid metadata records.");
  }
  if (!(parsed.examAttempts as unknown[]).every(isExamAttempt)) {
    throw new Error("Backup contains invalid exam attempt records.");
  }
  if (!(parsed.labExamAttempts as unknown[]).every(isLabExamAttempt)) {
    throw new Error("Backup contains invalid lab exam attempt records.");
  }
  if (!(parsed.reviewCards as unknown[]).every(isReviewCard)) {
    throw new Error("Backup contains invalid review card records.");
  }
  if (!(parsed.readinessSnapshots as unknown[]).every(isReadinessSnapshot)) {
    throw new Error("Backup contains invalid readiness snapshot records.");
  }

  return {
    version: BACKUP_SCHEMA_VERSION,
    exportedAt: parsed.exportedAt,
    lessons: parsed.lessons as LessonProgress[],
    meta: parsed.meta as MetaBackupRow[],
    examAttempts: parsed.examAttempts as ExamAttempt[],
    labExamAttempts: parsed.labExamAttempts as LabExamAttempt[],
    reviewCards: parsed.reviewCards as ReviewCard[],
    readinessSnapshots: parsed.readinessSnapshots as ReadinessSnapshot[],
  };
}

export async function exportProgressBackup(now = new Date()): Promise<ProgressBackup> {
  const [lessons, meta, examAttempts, labExamAttempts, reviewCards, readinessSnapshots] =
    await progressDb.transaction(
      "r",
      [
        progressDb.lessons,
        progressDb.meta,
        progressDb.examAttempts,
        progressDb.labExamAttempts,
        progressDb.reviewCards,
        progressDb.readinessSnapshots,
      ],
      async () =>
        Promise.all([
          progressDb.lessons.toArray(),
          progressDb.meta.toArray(),
          progressDb.examAttempts.toArray(),
          progressDb.labExamAttempts.toArray(),
          progressDb.reviewCards.toArray(),
          progressDb.readinessSnapshots.toArray(),
        ]),
    );

  return {
    version: BACKUP_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    lessons,
    meta,
    examAttempts,
    labExamAttempts,
    reviewCards,
    readinessSnapshots,
  };
}

export async function importProgressBackup(raw: string): Promise<ProgressBackup> {
  const backup = parseProgressBackup(raw);

  await progressDb.transaction(
    "rw",
    [
      progressDb.lessons,
      progressDb.meta,
      progressDb.examAttempts,
      progressDb.labExamAttempts,
      progressDb.reviewCards,
      progressDb.readinessSnapshots,
    ],
    async () => {
      await progressDb.lessons.clear();
      await progressDb.meta.clear();
      await progressDb.examAttempts.clear();
      await progressDb.labExamAttempts.clear();
      await progressDb.reviewCards.clear();
      await progressDb.readinessSnapshots.clear();

      if (backup.lessons.length > 0) {
        await progressDb.lessons.bulkPut(backup.lessons);
      }
      if (backup.meta.length > 0) {
        await progressDb.meta.bulkPut(backup.meta);
      }
      if (backup.examAttempts.length > 0) {
        await progressDb.examAttempts.bulkPut(backup.examAttempts);
      }
      if (backup.labExamAttempts.length > 0) {
        await progressDb.labExamAttempts.bulkPut(backup.labExamAttempts);
      }
      if (backup.reviewCards.length > 0) {
        await progressDb.reviewCards.bulkPut(backup.reviewCards);
      }
      if (backup.readinessSnapshots.length > 0) {
        await progressDb.readinessSnapshots.bulkPut(backup.readinessSnapshots);
      }
    },
  );

  return backup;
}
