import "server-only";

// Training store (owner, 2026-12-03): reads/writes a business's knowledge
// (assistant_knowledge) and Alexis's name (tenants.assistant_name). The guided
// survey (./training-core.ts) fills profile columns where it can, knowledge
// rows otherwise. knowledgeFor feeds ./sales.ts.

import { createAdminClient } from "@repo/lib/supabase/admin";

import { SURVEY, completeness, surveyQuestion, type TrainingView } from "./training-core";
import { BizChatError, type Viewer } from "./server";

const db = () => createAdminClient();
type Biz = Viewer & { side: "business" };

export type { TrainingView };

const FIELDS = SURVEY.filter((q) => q.field).map((q) => q.field!) as string[];

export async function getTraining(v: Biz): Promise<TrainingView> {
  const [{ data: t }, { data: rows }] = await Promise.all([
    db().from("tenants").select(["assistant_name", ...FIELDS].join(",")).eq("id", v.studio.id).maybeSingle<Record<string, string | null>>(),
    db().from("assistant_knowledge").select("id, kind, question, answer").eq("tenant_id", v.studio.id).eq("active", true).order("created_at"),
  ]);
  const answers: Record<string, string> = {};
  for (const q of SURVEY) if (q.field && t?.[q.field]) answers[q.id] = t[q.field]!;
  const faqs: TrainingView["faqs"] = [];
  for (const r of rows ?? []) {
    if (r.kind === "survey") {
      const q = SURVEY.find((s) => s.prompt === r.question);
      if (q) answers[q.id] = r.answer;
    } else faqs.push({ id: r.id, question: r.question, answer: r.answer });
  }
  return { assistantName: t?.assistant_name ?? null, answers, faqs };
}

/** Save any subset of survey answers; empty string clears one. */
export async function saveSurvey(v: Biz, answers: Record<string, string>): Promise<void> {
  const cols: Record<string, string | null> = {};
  for (const [id, raw] of Object.entries(answers)) {
    const q = SURVEY.find((s) => s.id === id);
    if (!q) continue;
    const value = raw.trim().slice(0, 2000);
    if (q.field) {
      cols[q.field] = value || null;
    } else {
      await db().from("assistant_knowledge").delete().eq("tenant_id", v.studio.id).eq("kind", "survey").eq("question", q.prompt);
      if (value) await db().from("assistant_knowledge").insert({ tenant_id: v.studio.id, kind: "survey", question: q.prompt, answer: value });
    }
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
  for (const q of SURVEY) answered[q.id] = q.field ? !!t?.[q.field] : (rows ?? []).some((r) => r.question === q.prompt);
  return completeness(answered).score;
}

/** FAQ + survey facts for Alexis's prompt. */
export async function knowledgeFor(tenantId: string): Promise<{ question: string; answer: string }[]> {
  const { data } = await db().from("assistant_knowledge").select("question, answer").eq("tenant_id", tenantId).eq("active", true).order("kind").order("created_at");
  return data ?? [];
}

export { surveyQuestion };
