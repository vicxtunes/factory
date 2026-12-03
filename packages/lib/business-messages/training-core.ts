// Training (owner, 2026-12-03): the facts a business teaches Alexis. Pure,
// browser-safe. The guided survey doubles as profile completion: an item with
// a `field` writes a tenants column, the rest become assistant_knowledge rows.
// Served into her prompt by ./sales.ts via knowledgeFor (./training.ts).

/** Survey items whose answer is a real profile column, not a knowledge row. */
export type SurveyField = "address" | "instagram_url" | "facebook_url";

export interface SurveyQ {
  id: string;
  prompt: string;
  hint?: string;
  field?: SurveyField;
}

/** The gaps Alexis loses leads on today, in asking order. */
export const SURVEY: SurveyQ[] = [
  { id: "address", field: "address", prompt: "What is your physical address?", hint: "Where clients find you." },
  { id: "instagram_url", field: "instagram_url", prompt: "Your Instagram link?", hint: "Alexis shares it as proof of your work." },
  { id: "facebook_url", field: "facebook_url", prompt: "Your Facebook link?" },
  { id: "studio", prompt: "Do you have a studio clients can come to? Describe it.", hint: "e.g. a backdrop studio on Buganda Road." },
  { id: "locations", prompt: "Where can shoots happen, and do you travel (any travel fee)?" },
  { id: "addons", prompt: "Do you offer hair & makeup or other add-ons, and what do they cost?" },
  { id: "durations", prompt: "How long does each kind of shoot usually take?" },
  { id: "turnaround", prompt: "How soon do clients get their edited photos?" },
  { id: "standout", prompt: "What makes your work stand out? Any house style?" },
];

export const surveyQuestion = (id: string): string => SURVEY.find((q) => q.id === id)?.prompt ?? id;

/** A business's training as the Training Room shows it. */
export interface TrainingView {
  assistantName: string | null;
  answers: Record<string, string>;
  faqs: { id: string; question: string; answer: string }[];
}

/** How full the profile/training is, from which survey items are answered. */
export function completeness(answered: Record<string, boolean>): { score: number; done: number; total: number; missing: SurveyQ[] } {
  const missing = SURVEY.filter((q) => !answered[q.id]);
  const done = SURVEY.length - missing.length;
  return { score: Math.round((done / SURVEY.length) * 100), done, total: SURVEY.length, missing };
}

const MAX = 2500;

/** FAQ + survey facts as one bounded block for Alexis's prompt; "" when empty. */
export function knowledgeText(entries: { question: string; answer: string }[]): string {
  if (!entries.length) return "";
  const lines: string[] = ["What the business has told you (answer from this; if the answer is here, never say “the team will reply”):"];
  let used = lines[0].length;
  for (const e of entries) {
    const line = `- ${e.question.trim()} — ${e.answer.trim()}`;
    if (used + line.length > MAX) break;
    lines.push(line);
    used += line.length;
  }
  return lines.join("\n");
}
