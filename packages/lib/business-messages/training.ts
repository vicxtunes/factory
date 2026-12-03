import "server-only";

// Training store (owner, 2026-12-03): reads/writes a business's knowledge
// (assistant_knowledge) and Alexis's name (tenants.assistant_name). The guided
// survey (./training-core.ts) fills profile columns where it can, knowledge
// rows otherwise, and a "location" item also sets the map pin
// (tenants.latitude/longitude). knowledgeFor feeds ./sales.ts.

import { createAdminClient } from "@repo/lib/supabase/admin";
import { costUsd, findModel, type TokenUsage } from "@repo/lib/assistant/core/rules";
import { hasAiKey, panelSettings } from "@repo/lib/assistant/panel/server";
import { askModel } from "@repo/lib/assistant/server/providers";

import { QUESTIONS, completeness, surveyQuestion, type GeoPoint, type TrainingView } from "./training-core";
import { creditBalance, spendCredits } from "./credits";
import { BizChatError, type Viewer } from "./server";

const db = () => createAdminClient();
type Biz = Viewer & { side: "business" };

export type { TrainingView };

const FIELDS = QUESTIONS.filter((q) => q.field).map((q) => q.field!) as string[];

export async function getTraining(v: Biz): Promise<TrainingView> {
  const [{ data: t }, { data: rows }] = await Promise.all([
    db().from("tenants").select(["assistant_name", "latitude", "longitude", ...FIELDS].join(",")).eq("id", v.studio.id).maybeSingle<Record<string, string | number | null>>(),
    db().from("assistant_knowledge").select("id, kind, question, answer").eq("tenant_id", v.studio.id).eq("active", true).order("created_at"),
  ]);
  const answers: Record<string, string> = {};
  for (const q of QUESTIONS) if (q.field && t?.[q.field]) answers[q.id] = String(t[q.field]);
  const faqs: TrainingView["faqs"] = [];
  for (const r of (rows ?? []) as { id: string; kind: string; question: string; answer: string }[]) {
    if (r.kind === "survey") {
      const q = QUESTIONS.find((s) => s.prompt === r.question);
      if (q) answers[q.id] = r.answer;
    } else faqs.push({ id: r.id, question: r.question, answer: r.answer });
  }
  const lat = t?.latitude as number | null;
  const lng = t?.longitude as number | null;
  return { assistantName: (t?.assistant_name as string | null) ?? null, answers, location: lat != null && lng != null ? { lat, lng } : null, faqs };
}

/** Save any subset of survey answers (empty string clears one); `location`
 * undefined leaves the pin, null clears it, a point sets it. */
export async function saveSurvey(v: Biz, answers: Record<string, string>, location?: GeoPoint | null): Promise<void> {
  const cols: Record<string, string | number | null> = {};
  for (const [id, raw] of Object.entries(answers)) {
    const q = QUESTIONS.find((s) => s.id === id);
    if (!q) continue;
    const value = raw.trim().slice(0, 2000);
    if (q.field) {
      cols[q.field] = value || null;
    } else {
      await db().from("assistant_knowledge").delete().eq("tenant_id", v.studio.id).eq("kind", "survey").eq("question", q.prompt);
      if (value) await db().from("assistant_knowledge").insert({ tenant_id: v.studio.id, kind: "survey", question: q.prompt, answer: value });
    }
  }
  if (location !== undefined) {
    cols.latitude = location?.lat ?? null;
    cols.longitude = location?.lng ?? null;
  }
  if (Object.keys(cols).length) {
    const { error } = await db().from("tenants").update(cols).eq("id", v.studio.id);
    if (error) throw new BizChatError("Couldn't save. Try again.");
  }
}

export async function saveFaq(v: Biz, input: { id?: string | null; question: string; answer: string }): Promise<void> {
  const question = input.question.trim().slice(0, 300);
  const answer = input.answer.trim().slice(0, 2000);
  if (!question || !answer) throw new BizChatError("A question and an answer are both needed.");
  if (input.id) {
    const { error } = await db().from("assistant_knowledge").update({ question, answer, updated_at: new Date().toISOString() }).eq("id", input.id).eq("tenant_id", v.studio.id).eq("kind", "faq");
    if (error) throw new BizChatError("Couldn't save the FAQ.");
  } else {
    const { error } = await db().from("assistant_knowledge").insert({ tenant_id: v.studio.id, kind: "faq", question, answer });
    if (error) throw new BizChatError("Couldn't add the FAQ.");
  }
}

export async function removeFaq(v: Biz, id: string): Promise<void> {
  await db().from("assistant_knowledge").delete().eq("id", id).eq("tenant_id", v.studio.id).eq("kind", "faq");
}

const DISTILL = `You turn a business's own document into short facts its sales assistant uses to answer leads. Reply with ONLY a JSON array of {"question","answer"} objects: at most 8, each a question a client might ask and a factual answer taken strictly from the document (prices, packages, locations, timelines, policies). Keep each answer under 240 characters. Skip anything not useful to a buyer. If there are no useful facts, reply [].`;

/** The {question,answer} facts in the model's reply, forgiving of fences/prose. */
function parseFacts(text: string | null): { question: string; answer: string }[] {
  const match = text?.match(/\[[\s\S]*\]/);
  if (!match) return [];
  try {
    const arr: unknown = JSON.parse(match[0]);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((x): x is { question: string; answer: string } => !!x && typeof x.question === "string" && typeof x.answer === "string" && !!x.question.trim() && !!x.answer.trim())
      .map((x) => ({ question: x.question.trim().slice(0, 300), answer: x.answer.trim().slice(0, 2000) }))
      .slice(0, 8);
  } catch {
    return [];
  }
}

/** Reads a document's text (extracted in the browser), distils it into FAQ
 * rows Alexis can use, and charges the business's AI credits. Returns the rows. */
export async function learnFromDocument(v: Biz, fileName: string, text: string): Promise<TrainingView["faqs"]> {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, 24000);
  if (clean.length < 20) throw new BizChatError("That document had no readable text. If it's a scan, type the key facts in by hand.");
  const settings = await panelSettings();
  const model = findModel(settings.model);
  if (!model || !hasAiKey(model.provider)) throw new BizChatError("The assistant isn't set up yet.");
  if ((await creditBalance(v.studio.id)) <= 0) throw new BizChatError("You're out of Alexis credits. Add credits on Leads, then try again.");

  const usage: TokenUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  const answer = await askModel({
    model,
    system: DISTILL,
    context: `Document "${fileName.slice(0, 120)}":\n\n${clean}`,
    tools: [],
    messages: [{ role: "user", content: "Distil this document into sales facts." }],
    onUsage: (u) => Object.assign(usage, u),
    maxTokens: 1200,
  });
  const cost = costUsd(model, usage);
  if (cost > 0) await spendCredits(v.studio.id, cost, `Learning from ${fileName.slice(0, 80)}`);

  const facts = parseFacts(answer.text);
  if (!facts.length) throw new BizChatError("Alexis couldn't find useful facts in that document. Try a clearer one, or add FAQs by hand.");
  const { data, error } = await db()
    .from("assistant_knowledge")
    .insert(facts.map((f) => ({ tenant_id: v.studio.id, kind: "faq", question: f.question, answer: f.answer })))
    .select("id, question, answer");
  if (error) throw new BizChatError("Couldn't save what Alexis learned.");
  return (data ?? []) as TrainingView["faqs"];
}

// ── Questions a lead asked that Alexis couldn't answer (sales.ts ask_studio) ──

export interface GapQuestion {
  id: string;
  customerName: string | null;
  question: string;
  createdAt: string;
}

export async function openQuestions(tenantId: string): Promise<GapQuestion[]> {
  const { data } = await db().from("assistant_questions").select("id, customer_name, question, created_at").eq("tenant_id", tenantId).eq("status", "open").order("created_at");
  return (data ?? []).map((r) => ({ id: r.id, customerName: r.customer_name, question: r.question, createdAt: r.created_at }));
}

/** The owner answers a gap: save it as knowledge and mark it answered. Returns the lead's chat so the answer can be relayed there. */
export async function answerGap(v: Biz, id: string, answer: string): Promise<{ chatId: string | null }> {
  const clean = answer.trim().slice(0, 2000);
  if (!clean) throw new BizChatError("Write an answer first.");
  const { data: q } = await db().from("assistant_questions").select("question, chat_id, status").eq("id", id).eq("tenant_id", v.studio.id).maybeSingle<{ question: string; chat_id: string | null; status: string }>();
  if (!q || q.status !== "open") throw new BizChatError("That question is no longer open.");
  await saveFaq(v, { question: q.question.slice(0, 300), answer: clean });
  await db().from("assistant_questions").update({ answer: clean, status: "answered", answered_at: new Date().toISOString() }).eq("id", id).eq("tenant_id", v.studio.id);
  return { chatId: q.chat_id };
}

export async function dismissQuestion(v: Biz, id: string): Promise<void> {
  await db().from("assistant_questions").update({ status: "dismissed" }).eq("id", id).eq("tenant_id", v.studio.id).eq("status", "open");
}

export async function setAssistantName(v: Biz, name: string | null): Promise<void> {
  const clean = name?.trim().slice(0, 40) || null;
  const { error } = await db().from("tenants").update({ assistant_name: clean }).eq("id", v.studio.id);
  if (error) throw new BizChatError("Couldn't rename.");
}

/** Her name for this business, or null for the default. */
export async function assistantNameFor(tenantId: string): Promise<string | null> {
  const { data } = await db().from("tenants").select("assistant_name").eq("id", tenantId).maybeSingle<{ assistant_name: string | null }>();
  return data?.assistant_name ?? null;
}

/** How complete the profile/training is, 0–100, for the home nudge. */
export async function trainingScore(tenantId: string): Promise<number> {
  const [{ data: t }, { data: rows }] = await Promise.all([
    db().from("tenants").select(FIELDS.join(",")).eq("id", tenantId).maybeSingle<Record<string, string | null>>(),
    db().from("assistant_knowledge").select("question").eq("tenant_id", tenantId).eq("kind", "survey").eq("active", true),
  ]);
  const answered: Record<string, boolean> = {};
  for (const q of QUESTIONS) answered[q.id] = q.field ? !!t?.[q.field] : (rows ?? []).some((r) => r.question === q.prompt);
  return completeness(answered).score;
}

/** FAQ + survey facts for Alexis's prompt. */
export async function knowledgeFor(tenantId: string): Promise<{ question: string; answer: string }[]> {
  const { data } = await db().from("assistant_knowledge").select("question, answer").eq("tenant_id", tenantId).eq("active", true).order("kind").order("created_at");
  return data ?? [];
}

export { surveyQuestion };
