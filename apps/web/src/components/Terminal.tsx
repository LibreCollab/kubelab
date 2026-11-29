import { FitAddon } from "@xterm/addon-fit";
import { type ITheme, Terminal as XTerm } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useEffect, useRef } from "react";

import { CommandHistory } from "../lib/command-history";
import { LineEditor } from "../lib/line-editor";
import type { CompletionResult } from "../lib/tab-complete";
import styles from "./terminal.module.scss";

export interface TerminalProps {
  execute: (input: string) => string;
  follow?: (input: string, write: (line: string) => void) => (() => void) | undefined;
  complete?: (input: string, cursor: number) => CompletionResult;
  prompt?: string;
}

const FONT_FAMILY = '"JetBrains Mono", ui-monospace, "SFMono-Regular", Menlo, monospace';

const DARK_THEME: ITheme = {
  background: "#10131b",
  foreground: "#edf2f7",
  cursor: "#4ad99b",
  cursorAccent: "#10131b",
  selectionBackground: "#2d3748",
  black: "#171923",
  brightBlack: "#718096",
  green: "#4ad99b",
  yellow: "#f1c40f",
  red: "#ff2d55",
  blue: "#5ac8fa",
  magenta: "#bb86fc",
  cyan: "#5ac8fa",
  white: "#edf2f7",
};

const LIGHT_THEME: ITheme = {
  background: "#f3f7f4",
  foreground: "#141b17",
  cursor: "#08744b",
  cursorAccent: "#f3f7f4",
  selectionBackground: "#cbd8d0",
  selectionForeground: "#141b17",
  black: "#141b17",
  brightBlack: "#4b5d54",
  green: "#08744b",
  yellow: "#8a5400",
  red: "#c22f2f",
  blue: "#086e90",
  magenta: "#6b3fa0",
  cyan: "#086e90",
  white: "#4b5d54",
};

function currentTerminalTheme(): ITheme {
  if (typeof document !== "undefined" && document.documentElement.dataset.theme === "light") {
    return LIGHT_THEME;
  }
  return DARK_THEME;
}

function plainOutput(text: string): string {
  let output = "";

  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    if (
      code === 0x1b ||
      code === 0x7f ||
      (code < 0x20 && code !== 0x09) ||
      (code >= 0x80 && code <= 0x9f)
    ) {
      continue;
    }
    output += character;
  }

  return output;
}

export function Terminal({
  execute,
  follow,
  complete,
  prompt = "kubelab@cluster:~$",
}: TerminalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const executeRef = useRef(execute);
  const followRef = useRef(follow);
  const completeRef = useRef(complete);
  const promptRef = useRef(prompt);

  executeRef.current = execute;
  followRef.current = follow;
  completeRef.current = complete;
  promptRef.current = prompt;

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) {
      return;
    }

    const terminal = new XTerm({
      convertEol: true,
      cursorBlink: true,
      fontFamily: FONT_FAMILY,
      fontSize: 13,
      lineHeight: 1.4,
      scrollback: 2000,
      theme: currentTerminalTheme(),
    });

    const fitAddon = new FitAddon();
    terminal.loadAddon(fitAddon);
    terminal.open(container);

    let disposed = false;

    const safeFit = () => {
      if (disposed || container.clientWidth === 0 || container.clientHeight === 0) {
        return;
      }
      try {
        fitAddon.fit();
      } catch {
        // The terminal can be disposed between an observer callback and this call.
      }
    };

    requestAnimationFrame(safeFit);

    const history = new CommandHistory();
    const editor = new LineEditor();

    const promptText = () => `\x1b[32m${promptRef.current}\x1b[0m `;

    let stopFollow: (() => void) | undefined;

    const render = () => {
      if (stopFollow !== undefined) {
        return;
      }
      const remaining = editor.value.length - editor.cursor;
      terminal.write(
        `\r${promptText()}${editor.value}\x1b[K${remaining > 0 ? `\x1b[${remaining}D` : ""}`,
      );
    };

    const insert = (text: string) => {
      const printable = [...text]
        .filter((character) => {
          const code = character.codePointAt(0) ?? 0;
          return code >= 0x20 && code !== 0x7f && (code < 0x80 || code > 0x9f);
        })
        .join("");

      if (printable.length === 0) {
        return;
      }
      editor.insert(printable);
      render();
    };

    const recall = (value: string | undefined) => {
      if (value === undefined) {
        return;
      }
      editor.reset(value);
      render();
    };

    const submit = () => {
      const input = editor.value.trim();
      const trailing = editor.value.length - editor.cursor;

      if (trailing > 0) {
        terminal.write(`\x1b[${trailing}C`);
      }
      terminal.write("\r\n");

      history.push(input);
      editor.reset();

      if (input.length > 0) {
        const followStop = followRef.current?.(input, (line) => {
          terminal.writeln(plainOutput(line));
        });
        if (followStop !== undefined) {
          stopFollow = followStop;
          terminal.writeln(plainOutput("[following logs - Ctrl+C to stop]"));
          return;
        }

        let output: string;
        try {
          output = executeRef.current(input);
        } catch (error) {
          output = `error: ${error instanceof Error ? error.message : "command failed"}`;
        }
        for (const line of output.split("\n")) {
          terminal.writeln(plainOutput(line));
        }
      }

      render();
    };

    terminal.writeln("Kubelab simulated cluster - type `kubectl help` to begin.");
    render();

    const dataSubscription = terminal.onData((data) => {
      if (stopFollow !== undefined) {
        if (data === "\u0003") {
          stopFollow();
          stopFollow = undefined;
          terminal.write("^C\r\n");
          render();
        }
        return;
      }

      if (data === "\x1b[A" || data === "\x1bOA" || data === "\u0010") {
        recall(history.previous(editor.value));
        return;
      }

      if (data === "\x1b[B" || data === "\x1bOB" || data === "\u000e") {
        recall(history.next());
        return;
      }

      if (data === "\r") {
        submit();
        return;
      }

      if (data === "\t") {
        const result = completeRef.current?.(editor.value, editor.cursor);
        if (result !== undefined) {
          editor.set(result.value, result.cursor);
          if (result.candidates.length > 1) {
            terminal.write("\r\n");
            terminal.writeln(plainOutput(result.candidates.join("  ")));
          }
          render();
        }
        return;
      }

      if (data === "\x7f" || data === "\b") {
        editor.backspace();
        render();
        return;
      }

      if (data === "\x1b[3~") {
        editor.deleteForward();
        render();
        return;
      }

      if (data === "\x1b[D" || data === "\x1bOD" || data === "\u0002") {
        editor.moveLeft();
        render();
        return;
      }

      if (data === "\x1b[C" || data === "\x1bOC" || data === "\u0006") {
        editor.moveRight();
        render();
        return;
      }

      if (data === "\x1b[1;5D" || data === "\x1b[5D" || data === "\x1b[1;3D" || data === "\x1bb") {
        editor.moveWordLeft();
        render();
        return;
      }

      if (data === "\x1b[1;5C" || data === "\x1b[5C" || data === "\x1b[1;3C" || data === "\x1bf") {
        editor.moveWordRight();
        render();
        return;
      }

      if (data === "\x1b[H" || data === "\x1b[1~" || data === "\x1bOH" || data === "\u0001") {
        editor.moveHome();
        render();
        return;
      }

      if (data === "\x1b[F" || data === "\x1b[4~" || data === "\x1bOF" || data === "\u0005") {
        editor.moveEnd();
        render();
        return;
      }

      if (data === "\u0017" || data === "\x1b\x7f") {
        editor.deleteWordBefore();
        render();
        return;
      }

      if (data === "\u0015") {
        editor.deleteToStart();
        render();
        return;
      }

      if (data === "\u000b") {
        editor.deleteToEnd();
        render();
        return;
      }

      if (data === "\u0003") {
        editor.reset();
        terminal.write("^C\r\n");
        render();
        return;
      }

      if (data === "\u000c") {
        terminal.clear();
        render();
        return;
      }

      if (data.includes("\x1b[200~") || data.includes("\x1b[201~")) {
        const cleaned = data.replaceAll("\x1b[200~", "").replaceAll("\x1b[201~", "");
        if (cleaned.length > 0) {
          insert(cleaned);
        }
        return;
      }

      if (data.startsWith("\x1b")) {
        return;
      }

      insert(data);
    });

    const observer = new ResizeObserver(() => {
      safeFit();
    });
    observer.observe(container);

    const themeObserver = new MutationObserver(() => {
      if (!disposed) {
        terminal.options.theme = currentTerminalTheme();
      }
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    return () => {
      disposed = true;
      stopFollow?.();
      observer.disconnect();
      themeObserver.disconnect();
      dataSubscription.dispose();
      terminal.dispose();
      container.replaceChildren();
    };
  }, []);

  return <div ref={containerRef} className={styles.terminal} />;
}
