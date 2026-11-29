import { buildKnowledgeQuestions } from "./knowledge-questions/builder";
import { kcnaKnowledgeSeeds } from "./knowledge-questions/kcna";
import { kcsaKnowledgeSeeds } from "./knowledge-questions/kcsa";

export { kcnaKnowledgeSeeds } from "./knowledge-questions/kcna";
export { kcsaKnowledgeSeeds } from "./knowledge-questions/kcsa";
export type { KnowledgeQuestion, KnowledgeQuestionSeed } from "./knowledge-questions/types";

export const kcnaKnowledge = buildKnowledgeQuestions(kcnaKnowledgeSeeds);
export const kcsaKnowledge = buildKnowledgeQuestions(kcsaKnowledgeSeeds);
export const knowledgeByTrack = {
  kcna: kcnaKnowledge,
  kcsa: kcsaKnowledge,
};
