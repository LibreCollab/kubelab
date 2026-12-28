import {
  certificationDomains,
  getCertificationExamMeta,
  getLesson,
} from "@kubelab/content/curriculum";
import { type CertificationExam, loadCertificationExam } from "@kubelab/content/exams";
import { Link, useParams } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";

import {
  type ExamAttempt,
  type LabExamAttempt,
  latestExamAttempts,
  latestLabExamAttempts,
} from "../lib/certification";
import {
  calculateReadiness,
  latestReadinessSnapshots,
  type ReadinessSnapshot,
  saveReadinessSnapshot,
} from "../lib/certification-roadmap";
import { dateKey } from "../lib/progress";
import { useProgress } from "../lib/progress-context";
import styles from "./certification.module.scss";

export function CertificationRoadmapPage() {
  const { trackId } = useParams({ from: "/certification/$trackId" });
  return <CertificationRoadmapView key={trackId} trackId={trackId} />;
}

function CertificationRoadmapView({ trackId }: { trackId: string }) {
  const examMeta = getCertificationExamMeta(trackId);
  const [loadedExam, setLoadedExam] = useState<CertificationExam | undefined>(undefined);
  const { rows, loading } = useProgress();
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [labAttempts, setLabAttempts] = useState<LabExamAttempt[]>([]);
  const [snapshots, setSnapshots] = useState<ReadinessSnapshot[]>([]);
  const [loadedTrackId, setLoadedTrackId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadedTrackId(null);
    void Promise.all([
      latestExamAttempts(trackId),
      latestLabExamAttempts(trackId),
      latestReadinessSnapshots(trackId),
      examMeta?.format === "knowledge"
        ? loadCertificationExam(trackId)
        : Promise.resolve(undefined),
    ])
      .then(([knowledge, labs, history, fullExam]) => {
        if (!active) {
          return;
        }
        setAttempts(knowledge);
        setLabAttempts(labs);
        setSnapshots(history);
        setLoadedExam(fullExam);
        setLoadedTrackId(trackId);
      })
      .catch(() => {
        if (active) {
          setLoadedTrackId(trackId);
        }
      });
    return () => {
      active = false;
    };
  }, [examMeta?.format, trackId]);

  const exam = examMeta;
  const domains = useMemo(
    () => certificationDomains.filter((domain) => domain.trackId === trackId),
    [trackId],
  );
  const readiness = useMemo(
    () => calculateReadiness(trackId, rows, attempts, labAttempts, domains, loadedExam),
    [attempts, domains, labAttempts, loadedExam, rows, trackId],
  );

  useEffect(() => {
    if (loading || loadedTrackId !== trackId || exam === undefined) {
      return;
    }
    let active = true;
    void saveReadinessSnapshot(trackId, dateKey(), readiness.score)
      .then(() => latestReadinessSnapshots(trackId))
      .then((nextSnapshots) => {
        if (active) {
          setSnapshots(nextSnapshots);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [exam, loadedTrackId, loading, readiness.score, trackId]);

  if (exam === undefined) {
    return (
      <div className={styles.page}>
        <section className={styles.introCard}>
          <p className={styles.eyebrow}>404 · Certification</p>
          <h1>Certification track not found</h1>
          <Link className={styles.primaryLink} to="/">
            Back to the roadmap
          </Link>
        </section>
      </div>
    );
  }

  const recentKnowledge = attempts.filter((attempt) => attempt.trackId === trackId).slice(0, 3);
  const recentLabs = labAttempts.filter((attempt) => attempt.trackId === trackId).slice(0, 3);
  const trend = snapshots.slice(-5);
  const latestSnapshot = trend[trend.length - 1];

  return (
    <div className={styles.page}>
      <Link to="/" className={styles.back}>
        ← Roadmap
      </Link>

      <div className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>Certification roadmap</p>
          <h1>{exam.name}</h1>
          <p>{exam.description}</p>
        </div>
        <div className={styles.examMeta}>
          <span>{exam.format === "knowledge" ? "Knowledge exam" : "Hands-on exam"}</span>
          <span>
            {exam.format === "knowledge"
              ? `${exam.questionCount} questions`
              : `${exam.taskCount} tasks`}
          </span>
          <span>{exam.durationMinutes} min</span>
          <span>{exam.passingScore}% to pass</span>
        </div>
      </div>

      <section className={styles.readinessCard}>
        <div>
          <span className={styles.eyebrow}>Readiness</span>
          <strong className={styles.readinessScore}>{readiness.score}%</strong>
          <p>{readiness.band}</p>
          <p className={styles.muted}>
            {readiness.confidence} confidence · {readiness.evidenceAttempts} recent{" "}
            {readiness.evidenceAttempts === 1 ? "attempt" : "attempts"}
          </p>
        </div>
        <div className={styles.readinessBody}>
          <p>
            Weighted from mapped lesson coverage and recent local exam evidence. This is practice
            guidance, not an official certification prediction.
          </p>
          {readiness.scoreChange === undefined ? null : (
            <p className={styles.muted}>
              Latest attempt {readiness.scoreChange >= 0 ? "+" : ""}
              {readiness.scoreChange} points versus the previous attempt.
            </p>
          )}
          {readiness.nextAction === undefined ? null : readiness.nextAction.type === "lesson" ? (
            <Link
              className={styles.primaryLink}
              to="/lesson/$lessonId"
              params={{ lessonId: readiness.nextAction.lessonId ?? "" }}
            >
              {readiness.nextAction.label} →
            </Link>
          ) : exam.format === "hands-on" ? (
            <Link className={styles.primaryLink} to="/lab-exam/$trackId" params={{ trackId }}>
              {readiness.nextAction.label} →
            </Link>
          ) : (
            <Link className={styles.primaryLink} to="/exam/$trackId" params={{ trackId }}>
              {readiness.nextAction.label} →
            </Link>
          )}
        </div>
      </section>

      <section className={styles.history}>
        <h2>Domains</h2>
        <div className={styles.domainGrid}>
          {readiness.domains.map((item) => {
            const domain = item.domain;
            const nextLesson = item.nextLessonId ? getLesson(item.nextLessonId) : undefined;
            return (
              <article
                key={domain.id}
                className={styles.domainCard}
                data-state={item.weak ? "weak" : item.strong ? "strong" : "developing"}
              >
                <div className={styles.domainHead}>
                  <span>{domain.weight}% of exam</span>
                  <span>{item.score}%</span>
                </div>
                <h3>{domain.title}</h3>
                <p>
                  {item.completedLessons}/{item.totalLessons} lessons complete
                  {item.evidence === undefined
                    ? " · no exam evidence yet"
                    : ` · ${Math.round(item.evidence * 100)}% recent evidence`}
                </p>
                <div className={styles.progressBar} aria-hidden="true">
                  <span
                    className={styles.progressBarFill}
                    style={{ width: `${item.coverage * 100}%` }}
                  />
                </div>
                <div className={styles.domainFoot}>
                  <span>{item.weak ? "Weak" : item.strong ? "Strong" : "Developing"}</span>
                  {nextLesson === undefined ? null : (
                    <Link to="/lesson/$lessonId" params={{ lessonId: nextLesson.id }}>
                      Next: {nextLesson.title}
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className={styles.history}>
        <h2>Recent evidence</h2>
        {recentKnowledge.length + recentLabs.length === 0 ? (
          <p className={styles.muted}>No exam attempts yet. Your domain evidence starts at zero.</p>
        ) : (
          <>
            {recentKnowledge.map((attempt) => (
              <div key={`knowledge-${attempt.id}`} className={styles.historyRow}>
                <span>Knowledge</span>
                <span>
                  {attempt.score}/{attempt.total}
                </span>
                <span data-passed={attempt.passed}>{attempt.passed ? "Passed" : "Not passed"}</span>
                <span>{new Date(attempt.completedAt).toLocaleDateString()}</span>
              </div>
            ))}
            {recentLabs.map((attempt) => (
              <div key={`lab-${attempt.id}`} className={styles.historyRow}>
                <span>Hands-on</span>
                <span>
                  {attempt.score}/{attempt.total}
                </span>
                <span data-passed={attempt.passed}>{attempt.passed ? "Passed" : "Not passed"}</span>
                <span>{new Date(attempt.completedAt).toLocaleDateString()}</span>
              </div>
            ))}
          </>
        )}
        <div className={styles.trend}>
          <span>Readiness trend</span>
          {latestSnapshot === undefined ? (
            <small>No readiness snapshots yet</small>
          ) : trend.length === 1 ? (
            <div className={styles.trendSummary}>
              <strong>{latestSnapshot.score}% today</strong>
              <small>Trend starts after your next session</small>
            </div>
          ) : (
            <div className={styles.trendChart}>
              <div
                className={styles.trendBars}
                role="img"
                aria-label={`Readiness from ${trend[0]?.score ?? 0}% on ${trend[0]?.dateKey ?? "the first day"} to ${latestSnapshot.score}% today`}
              >
                {trend.map((snapshot) => (
                  <i
                    key={`${snapshot.dateKey}-${snapshot.id ?? snapshot.createdAt}`}
                    style={{ height: `${Math.max(8, snapshot.score)}%` }}
                    title={`${snapshot.dateKey}: ${snapshot.score}%`}
                  />
                ))}
              </div>
              <small>{latestSnapshot.score}% today</small>
            </div>
          )}
        </div>
      </section>

      <div className={styles.resultActions}>
        {exam.format === "knowledge" ? (
          <Link className={styles.primaryLink} to="/exam/$trackId" params={{ trackId }}>
            Start knowledge exam →
          </Link>
        ) : (
          <Link className={styles.primaryLink} to="/lab-exam/$trackId" params={{ trackId }}>
            Start hands-on exam →
          </Link>
        )}
        <Link className={styles.secondaryLink} to="/practice">
          Review weak areas →
        </Link>
      </div>
    </div>
  );
}
