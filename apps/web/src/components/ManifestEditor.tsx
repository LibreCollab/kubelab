import type { SimEngine } from "@kubelab/sim";
import { Button, cx } from "@kubelab/ui";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { diffLines } from "../lib/line-diff";
import styles from "./manifest-editor.module.scss";

const DEFAULT_FILENAME = "manifest.yaml";
const DEFAULT_MANIFEST = `apiVersion: v1
kind: Pod
metadata:
  name: demo
  labels:
    app: demo
spec:
  containers:
    - name: demo
      image: nginx
`;

export interface ManifestEditorProps {
  engine: SimEngine;
  onApply: (command: string) => string;
  defaultOpen?: boolean;
  requestedFile?: { filename: string; seq: number } | null;
}

export function ManifestEditor({
  engine,
  onApply,
  defaultOpen = false,
  requestedFile = null,
}: ManifestEditorProps) {
  const selectId = useId();
  const textareaId = useId();
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(defaultOpen);
  const [files, setFiles] = useState<string[]>([]);
  const [activeFile, setActiveFile] = useState<string>(DEFAULT_FILENAME);
  const [draft, setDraft] = useState<string>(DEFAULT_MANIFEST);
  const [mode, setMode] = useState<"edit" | "diff">("edit");
  const [newName, setNewName] = useState("");
  const [addingFile, setAddingFile] = useState(false);
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    const existing = engine.listFiles();
    if (existing.length > 0) {
      const first = existing[0] ?? DEFAULT_FILENAME;
      setFiles(existing);
      setActiveFile(first);
      setDraft(engine.readFile(first) ?? "");
    } else {
      setFiles([DEFAULT_FILENAME]);
      setActiveFile(DEFAULT_FILENAME);
      setDraft(DEFAULT_MANIFEST);
    }
    setMode("edit");
    setAddingFile(false);
    setNewName("");
    setStatus(null);
  }, [engine]);

  useEffect(() => {
    if (requestedFile === null) {
      return;
    }
    const content = engine.readFile(requestedFile.filename);
    if (content === undefined) {
      return;
    }
    const nextFiles = [...new Set([...engine.listFiles(), requestedFile.filename])].sort();
    setFiles(nextFiles);
    setActiveFile(requestedFile.filename);
    setDraft(content);
    setMode("edit");
    setOpen(true);
    setStatus({ text: `Loaded ${requestedFile.filename} from kubectl edit`, error: false });
  }, [engine, requestedFile]);

  const savedContent = engine.readFile(activeFile) ?? "";
  const diff = useMemo(() => diffLines(savedContent, draft), [savedContent, draft]);
  const hasChanges = savedContent !== draft;
  const lineCount = Math.max(1, draft.split("\n").length);

  const selectFile = (name: string) => {
    engine.writeFile(activeFile, draft);
    setActiveFile(name);
    setDraft(engine.readFile(name) ?? "");
    setStatus(null);
  };

  const createFile = () => {
    const sanitized = newName.trim().replace(/\s+/g, "-");
    if (sanitized.length === 0) {
      return;
    }
    if (
      !/^[A-Za-z0-9._-]+$/.test(sanitized) ||
      sanitized.startsWith("-") ||
      sanitized.includes("..")
    ) {
      setStatus({
        text: "Filename may only contain letters, numbers, dots, dashes, and underscores.",
        error: true,
      });
      return;
    }
    const filename =
      sanitized.endsWith(".yaml") || sanitized.endsWith(".yml") ? sanitized : `${sanitized}.yaml`;
    engine.writeFile(activeFile, draft);
    const alreadyExists = engine.readFile(filename) !== undefined;
    if (!alreadyExists) {
      engine.writeFile(filename, DEFAULT_MANIFEST);
    }
    const nextFiles = [...new Set([...engine.listFiles(), filename])].sort();
    setFiles(nextFiles);
    setActiveFile(filename);
    setDraft(engine.readFile(filename) ?? DEFAULT_MANIFEST);
    setNewName("");
    setAddingFile(false);
    setStatus({
      text: alreadyExists ? `Opened existing ${filename}` : `Created ${filename}`,
      error: false,
    });
  };

  const saveDraft = () => {
    engine.writeFile(activeFile, draft);
    const nextFiles = [...new Set([...engine.listFiles(), activeFile])].sort();
    setFiles(nextFiles);
    setStatus({ text: `Saved ${activeFile}`, error: false });
  };

  const applyDraft = () => {
    engine.writeFile(activeFile, draft);
    const nextFiles = [...new Set([...engine.listFiles(), activeFile])].sort();
    setFiles(nextFiles);
    const output = onApply(`kubectl apply -f ${activeFile}`);
    setStatus({
      text: output,
      error: output.toLowerCase().startsWith("error:"),
    });
  };

  return (
    <div className={styles.drawer} data-testid="manifest-editor">
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        data-testid="manifest-editor-toggle"
        onClick={() => setOpen((value) => !value)}
      >
        <span>YAML manifests</span>
        <span className={styles.toggleMeta}>
          {files.length} {files.length === 1 ? "file" : "files"} · {open ? "Hide" : "Edit"}
        </span>
      </button>

      {open ? (
        <div className={styles.body}>
          <div className={styles.toolbar}>
            <label htmlFor={selectId} className="sr-only">
              Manifest file
            </label>
            <select
              id={selectId}
              className={styles.select}
              aria-label="Manifest file"
              value={activeFile}
              onChange={(event) => selectFile(event.target.value)}
            >
              {files.map((file) => (
                <option key={file} value={file}>
                  {file}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              variant="secondary"
              type="button"
              onClick={() => setAddingFile((value) => !value)}
            >
              {addingFile ? "Cancel" : "New file"}
            </Button>
            <Button
              size="sm"
              variant={mode === "diff" ? "primary" : "secondary"}
              type="button"
              data-testid="manifest-diff-toggle"
              aria-pressed={mode === "diff"}
              onClick={() => setMode((value) => (value === "edit" ? "diff" : "edit"))}
            >
              {mode === "diff" ? "Back to edit" : hasChanges ? "Diff *" : "Diff"}
            </Button>
          </div>

          {addingFile ? (
            <div className={styles.newFileRow}>
              <input
                type="text"
                className={styles.input}
                aria-label="New manifest filename"
                placeholder="service.yaml"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    createFile();
                  }
                }}
              />
              <Button size="sm" type="button" onClick={createFile}>
                Create
              </Button>
            </div>
          ) : null}

          {mode === "edit" ? (
            <div className={styles.editorFrame}>
              <div ref={gutterRef} className={styles.gutter} aria-hidden="true">
                {Array.from({ length: lineCount }, (_, idx) => idx + 1).map((lineNumber) => (
                  <span key={`line-${lineNumber}`}>{lineNumber}</span>
                ))}
              </div>
              <label htmlFor={textareaId} className="sr-only">
                YAML manifest content
              </label>
              <textarea
                id={textareaId}
                className={styles.textarea}
                aria-label="YAML manifest content"
                data-testid="manifest-textarea"
                spellCheck={false}
                value={draft}
                onScroll={(event) => {
                  if (gutterRef.current !== null) {
                    gutterRef.current.scrollTop = event.currentTarget.scrollTop;
                  }
                }}
                onChange={(event) => setDraft(event.target.value)}
              />
            </div>
          ) : (
            <section
              className={styles.diffView}
              data-testid="manifest-diff"
              aria-label="YAML diff preview"
              /* biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable diff region must be keyboard-focusable */
              tabIndex={0}
            >
              {!hasChanges ? (
                <p className={styles.diffEmpty}>No unsaved changes in {activeFile}.</p>
              ) : (
                diff.map((line) => (
                  <div
                    key={`${line.kind}-${line.oldLine ?? "x"}-${line.newLine ?? "x"}`}
                    className={cx(
                      styles.diffLine,
                      line.kind === "added" && styles.diffAdded,
                      line.kind === "removed" && styles.diffRemoved,
                    )}
                  >
                    <span className={styles.diffPrefix} aria-hidden="true">
                      {line.kind === "added" ? "+" : line.kind === "removed" ? "-" : " "}
                    </span>
                    <span>{line.text.length === 0 ? " " : line.text}</span>
                  </div>
                ))
              )}
            </section>
          )}

          <div className={styles.actions}>
            <div className={styles.toolbar}>
              <Button size="sm" variant="secondary" type="button" onClick={saveDraft}>
                Save file
              </Button>
              <Button size="sm" type="button" data-testid="manifest-apply" onClick={applyDraft}>
                Apply ({activeFile})
              </Button>
            </div>
            {status !== null ? (
              <p
                className={cx(styles.status, status.error && styles.statusError)}
                role="status"
                data-testid="manifest-status"
              >
                {status.text}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
