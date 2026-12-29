import type { KnowledgeQuestion, KnowledgeQuestionSeed } from "./types";

function hashString(input: string): number {
  let hash = 2166136261;
  for (const char of input) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function deterministicShuffle<T>(items: readonly T[], seed: string): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = hashString(`${seed}:${index}`) % (index + 1);
    const current = copy[index];
    const target = copy[swapIndex];
    if (current !== undefined && target !== undefined) {
      copy[index] = target;
      copy[swapIndex] = current;
    }
  }
  return copy;
}

export function q(
  id: string,
  domainId: string,
  prompt: string,
  correct: string,
  wrong: [string, string, string],
  explanation: string,
  lessonId: string,
  lessonTitle: string,
  unit: string,
  label: string,
): KnowledgeQuestionSeed {
  return { id, domainId, prompt, correct, wrong, explanation, lessonId, lessonTitle, unit, label };
}

export function buildKnowledgeQuestions(seeds: KnowledgeQuestionSeed[]): KnowledgeQuestion[] {
  const domainCounts = new Map<string, number>();
  for (const seed of seeds) {
    domainCounts.set(seed.domainId, (domainCounts.get(seed.domainId) ?? 0) + 1);
  }

  // Assign a balanced, non-cyclic answer slot (0..3) per domain with a running offset
  // so bank-wide totals stay balanced within ±1 even when domain counts aren't multiples of 4.
  const domainSlots = new Map<string, number[]>();
  let globalOffset = 0;
  for (const [domainId, count] of domainCounts) {
    const slots = Array.from({ length: count }, (_, idx) => (globalOffset + idx) % 4);
    globalOffset = (globalOffset + count) % 4;
    domainSlots.set(domainId, deterministicShuffle(slots, `slots:${domainId}`));
  }

  const cursors = new Map<string, number>();
  return seeds.map((seed) => {
    const position = cursors.get(seed.domainId) ?? 0;
    cursors.set(seed.domainId, position + 1);
    const answerSlot = domainSlots.get(seed.domainId)?.[position] ?? position % 4;
    const options = deterministicShuffle(seed.wrong, `wrong:${seed.id}`);
    options.splice(answerSlot, 0, seed.correct);
    return {
      id: seed.id,
      domainId: seed.domainId,
      prompt: seed.prompt,
      options,
      answer: answerSlot,
      explanation: seed.explanation,
      lessonId: seed.lessonId,
      lessonTitle: seed.lessonTitle,
      unit: seed.unit,
      label: seed.label,
    };
  });
}
