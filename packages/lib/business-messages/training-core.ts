// Training (owner, 2026-12-03): the facts a business teaches Alexis. Pure,
// browser-safe. The guided survey doubles as profile completion: an item with
// a `field` writes a tenants column, the rest become assistant_knowledge rows.
// Served into her prompt by ./sales.ts via knowledgeFor (./training.ts).
//
// Questions are grouped into named surveys, each its own card + one-question
// wizard; more surveys are just more entries here (owner, 2026-12-03: "more
// will come ... in future allow admins to manage them"). A "location" item
// also carries a map pin (tenants.latitude/longitude) beside its address.

/** Survey items whose answer is a real profile column, not a knowledge row. */
export type SurveyField = "address" | "instagram_url" | "facebook_url";

/** How an item is answered: free text, a URL, or an address with a map pin. */
export type QType = "text" | "url" | "location";

export interface SurveyQ {
  id: string;
  prompt: string;
  hint?: string;
  field?: SurveyField;
  type?: QType; // default "text"
}

export interface Survey {
  id: string;
  title: string;
  description: string;
  questions: SurveyQ[];
}

/** A point on the map, kept apart from @repo/ui's MapPoint (lib can't import ui). */
export interface GeoPoint {
  lat: number;
  lng: number;
}

/** The surveys, in asking order. Knowledge prompts are the match key for their
 * saved rows, so keep them stable when editing. */
export const SURVEYS: Survey[] = [
  {
    id: "studio-location",
    title: "Studio & location",
    description: "Where you are and where you shoot.",
    questions: [
      { id: "location", type: "location", field: "address", prompt: "Where are you? Set your location.", hint: "Drop the pin and write the address — clients get live directions to it." },
      { id: "studio", prompt: "Do you have a studio clients can come to? Describe it.", hint: "e.g. a backdrop studio on Buganda Road." },
      { id: "locations", prompt: "Where can shoots happen, and do you travel (any travel fee)?" },
    ],
  },
  {
    id: "shoots-pricing",
    title: "Shoots, pricing & turnaround",
    description: "How shoots run and what clients get.",
    questions: [
      { id: "durations", prompt: "How long does each kind of shoot usually take?" },
      { id: "addons", prompt: "Do you offer hair & makeup or other add-ons, and what do they cost?" },
      { id: "turnaround", prompt: "How soon do clients get their edited photos?" },
    ],
  },
  {
    id: "style-social",
    title: "Your style & social links",
    description: "Your look and where to see your work.",
    questions: [
      { id: "standout", prompt: "What makes your work stand out? Any house style?" },
      { id: "instagram_url", type: "url", field: "instagram_url", prompt: "Your Instagram link?", hint: "Alexis shares it as proof of your work." },
      { id: "facebook_url", type: "url", field: "facebook_url", prompt: "Your Facebook link?" },
    ],
  },
  {
    id: "payments",
    title: "Payments & booking policy",
    description: "What leads ask before they pay.",
    questions: [
      { id: "deposit", prompt: "Do you take a deposit to hold a date? How much?" },
      { id: "payment_methods", prompt: "How can clients pay you? (Mobile money, bank, cash…)" },
      { id: "booking_policy", prompt: "What's your reschedule and refund policy?" },
    ],
  },
];

/** Every question across the surveys, flattened. */
export const QUESTIONS: SurveyQ[] = SURVEYS.flatMap((s) => s.questions);

export const surveyQuestion = (id: string): string => QUESTIONS.find((q) => q.id === id)?.prompt ?? id;

/** A business's training as the Training Room shows it. */
export interface TrainingView {
  assistantName: string | null;
  answers: Record<string, string>;
  location: GeoPoint | null;
  faqs: { id: string; question: string; answer: string }[];
}

/** Whether a question counts as answered, given the saved answers and pin. */
export function isAnswered(q: SurveyQ, answers: Record<string, string>, location: GeoPoint | null): boolean {
  if (q.type === "location") return !!answers[q.id]?.trim() || !!location;
  return !!answers[q.id]?.trim();
}

/** How full the whole profile/training is, across every survey. */
export function completeness(answered: Record<string, boolean>): { score: number; done: number; total: number } {
  const done = QUESTIONS.filter((q) => answered[q.id]).length;
  return { score: Math.round((done / QUESTIONS.length) * 100), done, total: QUESTIONS.length };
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
