import {
  type CertificationExam,
  type ExamQuestion,
  examQuestionsForRun,
  loadCertificationExam,
} from "@kubelab/content/exams";
import { Button, cx } from "@kubelab/ui";
import { Link, useParams } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { InlineCodeText } from "../components/InlineCodeText";
import { type ExamResult, gradeExam, saveExamAttempt } from "../lib/certification";
import styles from "./certification.module.scss";

type ExamPhase = "intro" | "running" | "review";

function formatTime(seconds: number): string {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  const remainder = Math.max(0, seconds) % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function ExamQuestionCard({
  question,
  index,
  answer,
  onAnswer,
}: {
  question: ExamQuestion;
  index: number;
  answer: number | undefined;
  onAnswer: (answer: number) => void;
}) {
  const headingId = `exam-question-${question.id}`;

  return (
    <section className={styles.question} aria-labelledby={headingId}>
      <div className={styles.questionHead}>
        <span className={styles.questionNumber}>Q{index + 1}</span>
        <h3 id={headingId}>
          <InlineCodeText text={question.prompt} />
        </h3>
      </div>
      <div className={styles.options} role="radiogroup" aria-labelledby={headingId}>
        {question.options.map((option, optionIndex) => (
          <label
            key={option}
            className={cx(styles.option, answer === optionIndex && styles.selected)}
          >
            <input
              type="radio"
              name={question.id}
              checked={answer === optionIndex}
              onChange={() => onAnswer(optionIndex)}
            />
            <span className={styles.key} aria-hidden="true">
              {String.fromCharCode(65 + optionIndex)}
            </span>
            <span>
              <InlineCodeText text={option} />
            </span>
          </label>
        ))}
      </div>
    </section>
  );
}

const PAGE_SIZE = 10;

function ExamRunner({
  exam,
  onFinish,
}: {
  exam: CertificationExam;
  onFinish: (answers: Record<string, number>) => void | Promise<void>;
}) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [page, setPage] = useState(0);
  const [remaining, setRemaining] = useState(exam.durationMinutes * 60);
  const [startedAt] = useState(() => Date.now());
  const totalPages = Math.max(1, Math.ceil(exam.questions.length / PAGE_SIZE));
  const pageQuestions = exam.questions.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const submit = useCallback(() => onFinishRef.current(answersRef.current), []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      const next = exam.durationMinutes * 60 - elapsed;
      setRemaining(next);
      if (next <= 0) {
        window.clearInterval(timer);
        submit();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [exam.durationMinutes, startedAt, submit]);

  const answered = Object.keys(answers).length;

  const changePage = (nextPage: number) => {
    setPage(nextPage);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  return (
    <div className={styles.runner}>
      <h2 className="sr-only">Exam questions</h2>
      <div className={styles.runnerHead}>
        <span>
          Answered <strong>{answered}</strong> / {exam.questions.length}
        </span>
        <span
          className={styles.timer}
          data-low={remaining <= 120 ? "true" : undefined}
          role="timer"
          aria-label="Time remaining"
        >
          {formatTime(remaining)}
        </span>
      </div>
      <div className={styles.questions}>
        {pageQuestions.map((question, index) => (
          <ExamQuestionCard
            key={question.id}
            question={question}
            index={page * PAGE_SIZE + index}
            answer={answers[question.id]}
            onAnswer={(answer) => setAnswers((current) => ({ ...current, [question.id]: answer }))}
          />
        ))}
      </div>
      <div className={styles.runnerFoot}>
        <span>
          Page {page + 1} of {totalPages} · {exam.questions.length - answered} unanswered
        </span>
        <div className={styles.pager}>
          <Button
            variant="secondary"
            disabled={page === 0}
            onClick={() => changePage(Math.max(0, page - 1))}
          >
            Previous
          </Button>
          {page < totalPages - 1 ? (
            <Button onClick={() => changePage(Math.min(totalPages - 1, page + 1))}>
              Next page
            </Button>
          ) : (
            <Button onClick={submit}>Submit exam</Button>
          )}
        </div>
      </div>
    </div>
  );
}

function ExamReview({
  exam,
  answers,
  result,
  onRetake,
}: {
  exam: CertificationExam;
  answers: Record<string, number>;
  result: ExamResult;
  onRetake: () => void;
}) {
  const [page, setPage] = useState(0);
  const totalPages = Math.max(1, Math.ceil(exam.questions.length / PAGE_SIZE));
  const pageQuestions = exam.questions.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  const changeReviewPage = (nextPage: number) => {
    setPage(nextPage);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  return (
    <div className={styles.review}>
      <h2 className="sr-only">Exam review</h2>
      <section
        className={cx(styles.resultCard, result.passed ? styles.pass : styles.fail)}
        aria-live="polite"
      >
        <div>
          <span className={styles.eyebrow}>{result.passed ? "Passed" : "Not passed"}</span>
          <strong>{result.percent}%</strong>
          <p>
            {result.score}/{result.total} correct · pass mark {exam.passingScore}%
          </p>
        </div>
        <div className={styles.resultActions}>
          <Button variant="secondary" onClick={onRetake}>
            Retake exam
          </Button>
          <Link className={styles.secondaryLink} to="/practice">
            Practice missed questions
          </Link>
        </div>
      </section>

      {result.weakUnits.length > 0 ? (
        <p className={styles.weak}>
          Focus next on: {result.weakUnits.map((unit) => `#${unit}`).join(", ")}
        </p>
      ) : (
        <p className={styles.strong}>No weak areas detected. Strong run.</p>
      )}

      <div className={styles.reviewList}>
        {pageQuestions.map((question, index) => {
          const questionIndex = page * PAGE_SIZE + index;
          const selected = answers[question.id];
          const correct = selected === question.answer;
          return (
            <article key={question.id} className={styles.reviewItem} data-correct={correct}>
              <div className={styles.reviewHead}>
                <span>{correct ? "Correct" : "Review"}</span>
                <span>{String(questionIndex + 1).padStart(2, "0")}</span>
              </div>
              <h3>
                <InlineCodeText text={question.prompt} />
              </h3>
              <p>
                Answer:{" "}
                <strong>
                  <InlineCodeText text={question.options[question.answer] ?? ""} />
                </strong>
                {!correct ? (
                  <>
                    {" "}
                    · You chose{" "}
                    <em>
                      {selected === undefined ? (
                        "nothing"
                      ) : (
                        <InlineCodeText text={question.options[selected] ?? ""} />
                      )}
                    </em>
                  </>
                ) : null}
              </p>
              {question.explanation === undefined ? null : (
                <p className={styles.explanation}>
                  <InlineCodeText text={question.explanation} />
                </p>
              )}
              <Link to="/lesson/$lessonId" params={{ lessonId: question.lessonId }}>
                Review lesson: {question.lessonTitle}
              </Link>
            </article>
          );
        })}
      </div>
      <div className={styles.runnerFoot}>
        <span>
          Page {page + 1} of {totalPages}
        </span>
        <div className={styles.pager}>
          <Button
            variant="secondary"
            disabled={page === 0}
            onClick={() => changeReviewPage(Math.max(0, page - 1))}
          >
            Previous
          </Button>
          <Button
            disabled={page === totalPages - 1}
            onClick={() => changeReviewPage(Math.min(totalPages - 1, page + 1))}
          >
            Next page
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ExamPage() {
  const { trackId } = useParams({ from: "/exam/$trackId" });
  return <ExamSession key={trackId} trackId={trackId} />;
}

function ExamSession({ trackId }: { trackId: string }) {
  const [exam, setExam] = useState<CertificationExam | undefined>(undefined);
  const [loadingExam, setLoadingExam] = useState(true);
  const [phase, setPhase] = useState<ExamPhase>("intro");
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<ExamResult | null>(null);
  const [runKey, setRunKey] = useState(0);
  const submittingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoadingExam(true);
    void loadCertificationExam(trackId)
      .then((loaded) => {
        if (active) {
          setExam(loaded);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) {
          setLoadingExam(false);
        }
      });
    return () => {
      active = false;
    };
  }, [trackId]);

  const sessionExam = useMemo(
    () =>
      exam === undefined ? undefined : { ...exam, questions: examQuestionsForRun(exam, runKey) },
    [exam, runKey],
  );

  if (loadingExam) {
    return (
      <div className={styles.page}>
        <p className={styles.muted}>Loading exam…</p>
      </div>
    );
  }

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

  const activeExam = sessionExam ?? exam;
  const labs = [
    ...new Map(activeExam.questions.map((question) => [question.lessonId, question])).values(),
  ]
    .slice(0, 4)
    .map((question) => ({
      lessonId: question.lessonId,
      lessonTitle: question.lessonTitle,
    }));
  const finish = async (nextAnswers: Record<string, number>) => {
    if (submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    try {
      const graded = gradeExam(activeExam, nextAnswers);
      await saveExamAttempt(activeExam, nextAnswers, graded).catch(() => undefined);
      if (!mountedRef.current) {
        return;
      }
      setAnswers(nextAnswers);
      setResult(graded);
      setPhase("review");
      window.scrollTo({ top: 0, behavior: "instant" });
    } finally {
      submittingRef.current = false;
    }
  };

  const retake = () => {
    setRunKey((value) => value + 1);
    setAnswers({});
    setResult(null);
    setPhase("intro");
  };

  return (
    <div className={styles.page}>
      <Link to="/" className={styles.back}>
        ← Roadmap
      </Link>
      <div className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>Mock exam</p>
          <h1>{exam.name}</h1>
          <p>{exam.description}</p>
        </div>
        <div className={styles.examMeta}>
          <span>
            {exam.format === "hands-on" ? "Hands-on only" : `${exam.questionCount} questions`}
          </span>
          <span>{exam.durationMinutes} min</span>
          <span>{exam.passingScore}% to pass</span>
        </div>
      </div>

      {phase === "intro" ? (
        <section className={styles.introCard}>
          {exam.format === "hands-on" ? (
            <>
              <h2>Hands-on certification exam</h2>
              <p>
                {exam.name} has no multiple-choice section. Start the timed lab exam with{" "}
                {exam.taskCount} tasks and {exam.durationMinutes} minutes.
              </p>
              <Link
                className={styles.secondaryLink}
                to="/lab-exam/$trackId"
                params={{ trackId: exam.id }}
              >
                Start hands-on exam
              </Link>
            </>
          ) : (
            <>
              <h2>Timed knowledge exam</h2>
              <p>
                {exam.questionCount} questions · {exam.durationMinutes} minutes ·{" "}
                {exam.passingScore}% to pass. No feedback until you submit.
              </p>
              <Button onClick={() => setPhase("running")}>Start exam</Button>
            </>
          )}
          {labs.length > 0 ? (
            <div className={styles.labs}>
              <span className={styles.labLabel}>Hands-on labs</span>
              {labs.map((lab) => (
                <Link key={lab.lessonId} to="/lesson/$lessonId" params={{ lessonId: lab.lessonId }}>
                  {lab.lessonTitle}
                </Link>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {phase === "running" && exam.format === "knowledge" ? (
        <ExamRunner key={runKey} exam={activeExam} onFinish={finish} />
      ) : null}

      {phase === "review" && result !== null ? (
        <ExamReview exam={activeExam} answers={answers} result={result} onRetake={retake} />
      ) : null}
    </div>
  );
}
