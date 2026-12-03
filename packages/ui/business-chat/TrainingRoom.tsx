"use client";

// My Business → Train Alexis (packages/lib/business-messages/training.ts):
// rename the assistant, answer the guided survey (which also fills the
// profile) and keep FAQs. All of it feeds Alexis's replies to leads.

import { useState } from "react";

import { Button } from "@repo/ui/Button";
import { toast } from "@repo/ui/Toaster";
import { SURVEY, completeness, type TrainingView } from "@repo/lib/business-messages/training-core";
import { bizRemoveFaq, bizRenameAssistant, bizSaveFaq, bizSaveSurvey, bizTraining } from "@repo/lib/business-messages/actions";

const card = "rounded-[var(--radius)] border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03]";
const inputCls = "w-full rounded-[var(--radius)] border border-gray-300 bg-transparent px-3 py-2 text-sm dark:border-gray-700";

export function TrainingRoom({ initial }: { initial: TrainingView }) {
  const [name, setName] = useState(initial.assistantName ?? "");
  const [answers, setAnswers] = useState<Record<string, string>>(initial.answers);
  const [faqs, setFaqs] = useState(initial.faqs);
  const [nf, setNf] = useState({ question: "", answer: "" });
  const [busy, setBusy] = useState(false);

  const score = completeness(Object.fromEntries(SURVEY.map((q) => [q.id, !!answers[q.id]?.trim()]))).score;

  async function run(p: Promise<{ ok: boolean; error?: string }>, ok: string, reloadFaqs = false) {
    setBusy(true);
    const res = await p;
    if (res.ok) {
      toast.success(ok);
      if (reloadFaqs) {
        const t = await bizTraining();
        if (t.ok) setFaqs(t.data.faqs);
      }
    } else toast.error(res.error ?? "Something went wrong.");
    setBusy(false);
    return res.ok;
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 p-4">
      <div className={card}>
        <div className="mb-2 flex items-center justify-between text-sm font-medium">
          <span>Profile & training</span>
          <span>{score}%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-white/10">
          <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${score}%` }} />
        </div>
        <p className="mt-2 text-xs text-gray-500">The more you fill in, the better Alexis answers your leads instead of saying “the team will reply”.</p>
      </div>

      <div className={card}>
        <label className="mb-1 block text-sm font-medium">Assistant name</label>
        <p className="mb-2 text-xs text-gray-500">What your assistant calls herself to clients. Leave blank for “Alexis”.</p>
        <div className="flex gap-2">
          <input className={inputCls} value={name} maxLength={40} placeholder="Alexis" onChange={(e) => setName(e.target.value)} />
          <Button disabled={busy} onClick={() => run(bizRenameAssistant(name.trim() || null), "Name saved")}>Save</Button>
        </div>
      </div>

      <div className={card}>
        <h2 className="mb-1 text-sm font-medium">Tell Alexis about your business</h2>
        <p className="mb-3 text-xs text-gray-500">These are the questions leads ask most. Your answers also fill your profile.</p>
        <div className="flex flex-col gap-4">
          {SURVEY.map((q) => (
            <div key={q.id}>
              <label className="block text-sm">{q.prompt}</label>
              {q.hint ? <p className="text-xs text-gray-400">{q.hint}</p> : null}
              <textarea className={`${inputCls} mt-1`} rows={2} value={answers[q.id] ?? ""} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} />
            </div>
          ))}
        </div>
        <div className="mt-3">
          <Button disabled={busy} onClick={() => run(bizSaveSurvey(answers), "Saved")}>Save answers</Button>
        </div>
      </div>

      <div className={card}>
        <h2 className="mb-1 text-sm font-medium">FAQs</h2>
        <p className="mb-3 text-xs text-gray-500">Extra questions and answers Alexis should know.</p>
        <div className="flex flex-col gap-4">
          {faqs.map((f, i) => (
            <div key={f.id} className="rounded-[var(--radius)] border border-gray-200 p-3 dark:border-gray-800">
              <input className={inputCls} value={f.question} onChange={(e) => setFaqs(faqs.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)))} />
              <textarea className={`${inputCls} mt-2`} rows={2} value={f.answer} onChange={(e) => setFaqs(faqs.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)))} />
              <div className="mt-2 flex gap-2">
                <Button size="sm" disabled={busy} onClick={() => run(bizSaveFaq({ id: f.id, question: f.question, answer: f.answer }), "FAQ saved")}>Save</Button>
                <Button size="sm" variant="danger" disabled={busy} onClick={() => run(bizRemoveFaq(f.id), "FAQ removed", true)}>Delete</Button>
              </div>
            </div>
          ))}
          <div className="rounded-[var(--radius)] border border-dashed border-gray-300 p-3 dark:border-gray-700">
            <input className={inputCls} placeholder="New question" value={nf.question} onChange={(e) => setNf({ ...nf, question: e.target.value })} />
            <textarea className={`${inputCls} mt-2`} rows={2} placeholder="Answer" value={nf.answer} onChange={(e) => setNf({ ...nf, answer: e.target.value })} />
            <div className="mt-2">
              <Button
                size="sm"
                disabled={busy || !nf.question.trim() || !nf.answer.trim()}
                onClick={async () => {
                  if (await run(bizSaveFaq(nf), "FAQ added", true)) setNf({ question: "", answer: "" });
                }}
              >
                Add FAQ
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
