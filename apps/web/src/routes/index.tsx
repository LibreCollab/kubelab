import {
  certificationTracks,
  curriculumLessons,
  type Lesson,
  lessons,
  units,
} from "@kubelab/content/curriculum";
import { Button, cx } from "@kubelab/ui";
import { Link } from "@tanstack/react-router";
import { type ChangeEvent, useRef, useState } from "react";

import { buildLessonAccess, currentLessonId, type LessonAccess } from "../lib/progress";
import { exportProgressBackup, importProgressBackup } from "../lib/progress-backup";
import { useProgress } from "../lib/progress-context";
import styles from "./index.module.scss";

const coreUnits = units.filter((unit) => unit.number <= 12);
const firstLesson = coreUnits[0]?.lessons[0] ?? lessons[0];

function accessState(access: LessonAccess | undefined): string {
  if (access?.completed) {
    return "completed";
  }
  if (access?.current) {
    return "current";
  }
  if (access?.locked) {
    return "locked";
  }
  return "available";
}

function LessonRows({
  items,
  access,
  testId,
}: {
  items: Lesson[];
  access: Record<string, LessonAccess>;
  testId?: string;
}) {
  return (
    <div className={styles.lessonList} {...(testId === undefined ? {} : { "data-testid": testId })}>
      {items.map((lesson) => {
        const state = access[lesson.id];
        const stateName = accessState(state);
        const className = cx(
          styles.lessonLink,
          state?.completed && styles.lessonDone,
          state?.current && styles.lessonCurrent,
          state?.locked && styles.lessonLocked,
        );
        const content = (
          <>
            <span>{lesson.title}</span>
            <span className={styles.lessonXp}>{lesson.xp} XP</span>
          </>
        );

        return state?.locked ? (
          <div
            key={lesson.id}
            className={className}
            data-lesson-id={lesson.id}
            data-state={stateName}
          >
            <span className={styles.srOnly}>Locked: </span>
            {content}
          </div>
        ) : (
          <Link
            key={lesson.id}
            className={className}
            data-lesson-id={lesson.id}
            data-state={stateName}
            to="/lesson/$lessonId"
            params={{ lessonId: lesson.id }}
          >
            {content}
          </Link>
        );
      })}
    </div>
  );
}

export function HomePage() {
  const { rows, loading, xp, streak, completed, refresh, reset, lastLessonId } = useProgress();
  const importInputRef = useRef<HTMLInputElement>(null);
  const [backupMessage, setBackupMessage] = useState<{ text: string; error: boolean } | null>(null);
  const access = buildLessonAccess(curriculumLessons, rows);
  const currentId = currentLessonId(curriculumLessons, rows);
  const current = currentId ? lessons.find((lesson) => lesson.id === currentId) : undefined;
  const lastLesson = lastLessonId
    ? lessons.find((lesson) => lesson.id === lastLessonId)
    : undefined;
  const continueLesson = current ?? lastLesson;
  const progressPercent = (completed / curriculumLessons.length) * 100;

  const handleReset = async () => {
    if (window.confirm("Reset all local progress, XP, and streaks?")) {
      setBackupMessage(null);
      try {
        await reset();
      } catch (error) {
        setBackupMessage({
          text: error instanceof Error ? error.message : "Could not reset progress.",
          error: true,
        });
      }
    }
  };

  const handleExport = async () => {
    try {
      const backup = await exportProgressBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `kubelab-progress-${backup.exportedAt.slice(0, 10)}.json`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setBackupMessage({
        text: `Exported backup (${backup.lessons.length} lessons).`,
        error: false,
      });
    } catch (error) {
      setBackupMessage({
        text: error instanceof Error ? error.message : "Could not export backup.",
        error: true,
      });
    }
  };

  const handleImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file === undefined) {
      return;
    }
    try {
      const text = await file.text();
      const backup = await importProgressBackup(text);
      await refresh();
      setBackupMessage({
        text: `Restored backup (${backup.lessons.length} lessons).`,
        error: false,
      });
    } catch (error) {
      setBackupMessage({
        text: error instanceof Error ? error.message : "Could not import backup.",
        error: true,
      });
    }
  };

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroGrid}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>
              <span>Kubernetes</span>
              <span className={styles.kickerSep} aria-hidden="true">
                ·
              </span>
              <span>{coreUnits.length} Core Units</span>
              <span className={styles.kickerSep} aria-hidden="true">
                ·
              </span>
              <span>KCNA to CKS</span>
            </p>
            <h1 className={styles.title}>Learn Kubernetes by running it.</h1>
            <p className={styles.lede}>
              Concise theory, real kubectl commands against a deterministic in-browser cluster, and
              live topology inspection—from your first Pod to CKA-level troubleshooting.
            </p>
            <div className={styles.actions}>
              {firstLesson ? (
                <Link
                  className={styles.cta}
                  to="/lesson/$lessonId"
                  params={{ lessonId: firstLesson.id }}
                >
                  Start the first lesson
                </Link>
              ) : null}
              <span className={styles.meta}>No signup · runs locally in your browser</span>
            </div>
          </div>

          <aside className={styles.preview} aria-hidden="true">
            <div className={styles.previewBar}>
              <span className={styles.previewTitle}>cluster: kubelab</span>
              <span className={styles.previewKind}>kubectl</span>
            </div>
            <pre className={styles.previewCode}>
              <span className={styles.prompt}>$</span> kubectl create deploy web --image=nginx{"\n"}
              deployment.apps/web created{"\n"}
              <span className={styles.prompt}>$</span> kubectl get pods{"\n"}
              NAME{"           "}READY{"   "}STATUS{"\n"}
              web-7d8f9-a1{"   "}1/1{"     "}
              <span className={styles.ok}>Running</span>
              {"\n"}
              web-7d8f9-b4{"   "}1/1{"     "}
              <span className={styles.ok}>Running</span>
            </pre>
            <div className={styles.previewFooter}>
              <span>3 nodes · 2 pods ready</span>
              <span>deterministic simulator</span>
            </div>
          </aside>
        </div>
      </section>

      <section className={styles.stats} aria-label="Project facts">
        <div className={styles.stat}>
          <div className={styles.statLabel}>Core units</div>
          <div className={styles.statValue}>{coreUnits.length}</div>
        </div>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Lessons &amp; checks</div>
          <div className={styles.statValue}>{lessons.length}</div>
        </div>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Certification tracks</div>
          <div className={styles.statValue}>{certificationTracks.length}</div>
        </div>
      </section>

      <section
        className={styles.progressPanel}
        data-testid="progress-summary"
        data-completed={completed}
        data-xp={xp}
        data-streak={streak}
      >
        <div className={styles.progressHead}>
          <div>
            <span className={styles.unitLabel}>Local progress</span>
            <p className={styles.progressCopy}>
              <strong>{loading ? "…" : completed}</strong> / {curriculumLessons.length} lessons ·{" "}
              <strong>{xp}</strong> XP · <strong>{streak}</strong>-day streak
            </p>
          </div>
          <div className={styles.progressActions}>
            {continueLesson ? (
              <Link
                className={styles.continueLink}
                to="/lesson/$lessonId"
                params={{ lessonId: continueLesson.id }}
              >
                Continue: {continueLesson.title}
              </Link>
            ) : (
              <span className={styles.progressCopy}>All lessons complete</span>
            )}
            <Button
              variant="ghost"
              size="sm"
              data-testid="export-progress"
              onClick={() => void handleExport()}
            >
              Export JSON
            </Button>
            <Button
              variant="ghost"
              size="sm"
              data-testid="import-progress-trigger"
              onClick={() => importInputRef.current?.click()}
            >
              Import JSON
            </Button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              className={styles.srOnly}
              tabIndex={-1}
              aria-hidden="true"
              aria-label="Import progress backup JSON"
              data-testid="import-progress-input"
              onChange={(event) => void handleImport(event)}
            />
            <Button variant="ghost" size="sm" onClick={handleReset}>
              Reset progress
            </Button>
          </div>
        </div>
        {backupMessage !== null ? (
          <p
            className={cx(styles.backupStatus, backupMessage.error && styles.backupStatusError)}
            role="status"
            data-testid="backup-status"
          >
            {backupMessage.text}
          </p>
        ) : null}
        <div className={styles.progressBar} aria-hidden="true">
          <span className={styles.progressBarFill} style={{ width: `${progressPercent}%` }} />
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Core roadmap</h2>
          <span>
            {coreUnits.length} units · {lessons.length} lessons
          </span>
        </div>
        <div className={styles.grid}>
          {coreUnits.map((unit) => {
            const unitAccess = unit.lessons.map((lesson) => access[lesson.id]);
            const unitComplete =
              unitAccess.length > 0 && unitAccess.every((state) => state?.completed);
            const unitLocked = unitAccess.length > 0 && unitAccess.every((state) => state?.locked);

            return (
              <article
                key={unit.id}
                className={cx(
                  styles.unitCard,
                  unitComplete && styles.unitComplete,
                  unitLocked && styles.unitLocked,
                )}
                aria-label={`Unit ${unit.number}: ${unit.title}`}
              >
                <div className={styles.unitMeta}>
                  <span className={styles.unitNumber}>{String(unit.number).padStart(2, "0")}</span>
                  <span className={styles.unitLabel}>Unit</span>
                  <span className={styles.unitState}>
                    {unitComplete ? "Complete" : unitLocked ? "Locked" : "Active"}
                  </span>
                </div>
                <h3>{unit.title}</h3>
                <p>{unit.description}</p>
                <LessonRows
                  items={unit.lessons}
                  access={access}
                  testId={`unit-lessons-${unit.id}`}
                />
              </article>
            );
          })}
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Certification tracks</h2>
          <span>Readiness checks for the CNCF path</span>
        </div>
        <div className={styles.trackGrid}>
          {certificationTracks.map((track, index) => {
            const trackAccess = track.lessons.map((lesson) => access[lesson.id]);
            const trackComplete =
              trackAccess.length > 0 && trackAccess.every((state) => state?.completed);
            const trackLocked =
              trackAccess.length > 0 && trackAccess.every((state) => state?.locked);

            return (
              <article
                key={track.id}
                className={cx(
                  styles.unitCard,
                  styles.trackCard,
                  trackComplete && styles.unitComplete,
                  trackLocked && styles.unitLocked,
                )}
                aria-label={`${track.name} certification track`}
              >
                <div className={styles.unitMeta}>
                  <span className={styles.unitNumber}>{String(index + 1).padStart(2, "0")}</span>
                  <span className={styles.unitLabel}>Certification</span>
                  <span className={styles.unitState}>
                    {trackComplete ? "Complete" : trackLocked ? "Locked" : "Active"}
                  </span>
                </div>
                <h3>{track.name}</h3>
                <p>{track.description}</p>
                <LessonRows items={track.lessons} access={access} />
                <div className={styles.trackActions}>
                  <Link
                    className={styles.trackExam}
                    to="/certification/$trackId"
                    params={{ trackId: track.id }}
                  >
                    Certification roadmap →
                  </Link>
                  {track.format === "knowledge" ? (
                    <Link
                      className={styles.trackExam}
                      to="/exam/$trackId"
                      params={{ trackId: track.id }}
                    >
                      Knowledge exam →
                    </Link>
                  ) : (
                    <Link
                      className={styles.trackExam}
                      to="/lab-exam/$trackId"
                      params={{ trackId: track.id }}
                    >
                      Hands-on exam →
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
