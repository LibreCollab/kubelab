import { Fragment } from "react";

const INLINE_CODE_PATTERN = /(`[^`]+`)/g;

export function InlineCodeText({ text }: { text: string }) {
  const tokens: Array<{ key: string; content: string; code: boolean }> = [];
  let offset = 0;

  for (const part of text.split(INLINE_CODE_PATTERN)) {
    if (part.length > 0) {
      const code = part.length >= 2 && part.startsWith("`") && part.endsWith("`");
      tokens.push({
        key: `${offset}:${part}`,
        content: code ? part.slice(1, -1) : part,
        code,
      });
      offset += part.length;
    }
  }

  return (
    <>
      {tokens.map((token) =>
        token.code ? (
          <code key={token.key}>{token.content}</code>
        ) : (
          <Fragment key={token.key}>{token.content}</Fragment>
        ),
      )}
    </>
  );
}
