import "server-only";

// Alexis writes short marketing text for a business (social captions, replies, ad
// headlines and text). Aming pays; each run is recorded like the business chat's.

import { costUsd, findModel, type TokenUsage } from "@repo/lib/assistant/core/rules";
import { hasAiKey, panelSettings } from "@repo/lib/assistant/panel/server";
import { askModel } from "@repo/lib/assistant/server/providers";
import { spentToday } from "@repo/lib/assistant/server/store";
import { createAdminClient } from "@repo/lib/supabase/admin";

import { SocialError } from "./core";

const WRITER_PROMPT = `You write social media text for a small business in Uganda (often photographers and printers), in the business's voice: warm, clear, plain English, no hype words. Reply with the text only: no quotes, no explanation, no options. Keep to what you are told; never invent prices, dates or offers.`;

/** Alexis writes `what` for the caller's business; Pro pays (Aming's cost, recorded like the business chat's). */
export async function alexisWrites(studioId: string, studioName: string, what: string): Promise<string> {
  const settings = await panelSettings();
  const model = findModel(settings.model);
  if (!model || !hasAiKey(model.provider)) throw new SocialError("Alexis isn't available just now.");
  if ((await spentToday()) >= settings.dailyCapUsd) throw new SocialError("Alexis is resting until tomorrow.");
  let totals: TokenUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  let text: string | null = null;
  let failure: string | null = null;
  try {
    const a = await askModel({ model, system: WRITER_PROMPT, context: `The business: ${studioName}.`, tools: [], messages: [{ role: "user", content: what }], maxTokens: 1200, onUsage: (u) => (totals = u) });
    text = a.refused ? null : (a.text?.trim() ?? null);
    if (!text) failure = a.refused ? "declined" : "no text";
  } catch (err) {
    failure = err instanceof Error ? err.message : "unreachable";
  }
  const { error } = await createAdminClient().from("assistant_runs").insert({
    reply: text,
    error: failure,
    actions: ["social: write"],
    input_tokens: totals.input,
    output_tokens: totals.output,
    cache_read_tokens: totals.cacheRead,
    cache_write_tokens: totals.cacheWrite,
    cost_usd: costUsd(model, totals),
    payer_type: "studio",
    payer_id: studioId,
    multiplier: 1,
    // Part of Pro: Aming pays.
    charge_usd: 0,
    waived: true,
  });
  if (error) console.error("social: recording Alexis's run failed:", error);
  if (!text) throw new SocialError("Alexis couldn't write that just now. Try again.");
  return text;
}
