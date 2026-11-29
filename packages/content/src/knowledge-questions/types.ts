export interface KnowledgeQuestionSeed {
  id: string;
  domainId: string;
  prompt: string;
  correct: string;
  wrong: [string, string, string];
  explanation: string;
  lessonId: string;
  lessonTitle: string;
  unit: string;
  label: string;
}

export interface KnowledgeQuestion {
  id: string;
  domainId: string;
  prompt: string;
  options: string[];
  answer: number;
  explanation: string;
  lessonId: string;
  lessonTitle: string;
  unit: string;
  label: string;
}
