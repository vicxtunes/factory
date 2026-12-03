"use client";

// My Business → Train Alexis (packages/lib/business-messages/training.ts):
// one tabbed room to rename the assistant, answer the guided surveys (one
// question at a time; the location question drops a map pin), test her as a
// lead and teach better answers, learn from a PDF, and keep FAQs. All of it
// feeds Alexis's replies to leads.

import { useEffect, useRef, useState } from "react";

import { Button } from "@repo/ui/Button";
import { Tabs } from "@repo/ui/Tabs";
import { toast } from "@repo/ui/Toaster";
import { LocationPicker } from "@repo/ui/maps/LocationPicker";
import { QUESTIONS, SURVEYS, completeness, isAnswered, type GeoPoint, type SurveyQ, type TrainingView } from "@repo/lib/business-messages/training-core";
import { bizAnswerQuestion, bizDismissQuestion, bizLearnDoc, bizOpenQuestions, bizRemoveFaq, bizRenameAssistant, bizSaveFaq, bizSaveSurvey, bizTestAlexis, bizTraining } from "@repo/lib/business-messages/actions";

type Turn = { role: "user" | "assistant"; content: string };
type Gap = { id: string; customerName: string | null; question: string; createdAt: string };
type TabKey = "overview" | "surveys" | "test" | "questions" | "docs" | "faqs";

const card = "rounded-[var(--radius)] border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03]";
const inputCls = "w-full rounded-[var(--radius)] border border-gray-300 bg-transparent px-3 py-2 text-sm dark:border-gray-700";

/** A PDF's text, read in the browser (the same pdf.js legacy build the preview uses). */
async function pdfText(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc ||= new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  let out = "";
  for (let n = 1; n <= doc.numPages && out.length < 30000; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    out += content.items.map((i) => (typeof (i as { str?: string }).str === "string" ? (i as { str: string }).str : "")).join(" ") + "\n";
  }
  return out;
}

function Bar({ score }: { score: number }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-white/10">
      <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${score}%` }} />
    </div>
  );
}

export function TrainingRoom({ initial }: { initial: TrainingView }) {
  const [tab, setTab] = useState<TabKey>("overview");
  const [name, setName] = useState(initial.assistantName ?? "");
  const [answers, setAnswers] = useState<Record<string, string>>(initial.answers);
  const [location, setLocation] = useState<GeoPoint | null>(initial.location);
  const [faqs, setFaqs] = useState(initial.faqs);
  const [busy, setBusy] = useState(false);
  const [learning, setLearning] = useState(false);
  const [open, setOpen] = useState<{ survey: number; step: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // Test chat
  const [turns, setTurns] = useState<Turn[]>([]);
  const [tInput, setTInput] = useState("");
  const [tSending, setTSending] = useState(false);
  const [teach, setTeach] = useState<{ at: number; question: string; answer: string } | null>(null);
  // FAQs
  const [faqAdd, setFaqAdd] = useState<{ question: string; answer: string } | null>(null);
  const [faqEdit, setFaqEdit] = useState<{ id: string; question: string; answer: string } | null>(null);
  // Questions leads asked that Alexis couldn't answer
  const [gaps, setGaps] = useState<Gap[]>([]);
  const [gapAnswers, setGapAnswers] = useState<Record<string, string>>({});

  useEffect(() => {
    bizOpenQuestions().then((r) => {
      if (r.ok) setGaps(r.data);
    });
  }, []);

  async function answerGap(id: string) {
    const a = (gapAnswers[id] ?? "").trim();
    if (!a) return;
    if (await run(bizAnswerQuestion(id, a), "Sent to the lead and saved.", true)) setGaps((g) => g.filter((q) => q.id !== id));
  }
  async function dismissGap(id: string) {
    if (await run(bizDismissQuestion(id), "Dismissed")) setGaps((g) => g.filter((q) => q.id !== id));
  }

  const answered = Object.fromEntries(QUESTIONS.map((q) => [q.id, isAnswered(q, answers, location)]));
  const score = completeness(answered).score;
  const doneIn = (i: number) => SURVEYS[i].questions.filter((q) => answered[q.id]).length;

  async function run(p: Promise<{ ok: boolean; error?: string }>, ok?: string, reloadFaqs = false) {
    setBusy(true);
    const res = await p;
    if (res.ok) {
      if (ok) toast.success(ok);
      if (reloadFaqs) {
        const t = await bizTraining();
        if (t.ok) setFaqs(t.data.faqs);
      }
    } else toast.error(res.error ?? "Something went wrong.");
    setBusy(false);
    return res.ok;
  }

  function saveQuestion(q: SurveyQ) {
    const value = answers[q.id] ?? "";
    return run(bizSaveSurvey({ [q.id]: value }, q.type === "location" ? location : undefined));
  }

  async function learnFrom(file: File) {
    if (file.type !== "application/pdf") return toast.error("Please choose a PDF file.");
    setLearning(true);
    try {
      const res = await bizLearnDoc(file.name, await pdfText(file));
      if (res.ok) {
        setFaqs((f) => [...f, ...res.data]);
        toast.success(`Alexis learned ${res.data.length} fact${res.data.length === 1 ? "" : "s"} from ${file.name}.`);
        setTab("faqs");
      } else toast.error(res.error ?? "Couldn't learn from that document.");
    } catch {
      toast.error("Couldn't read that PDF. Make sure it isn't a scan of images.");
    }
    setLearning(false);
  }

  async function sendTest() {
    const text = tInput.trim();
    if (!text || tSending) return;
    const next: Turn[] = [...turns, { role: "user", content: text }];
    setTurns(next);
    setTInput("");
    setTSending(true);
    const res = await bizTestAlexis(next);
    if (res.ok) setTurns([...next, { role: "assistant", content: res.data }]);
    else toast.error(res.error ?? "Alexis couldn't answer.");
    setTSending(false);
  }

  async function saveTeach() {
    if (!teach) return;
    if (await run(bizSaveFaq({ question: teach.question, answer: teach.answer }), "Saved. Alexis will use it.", true)) setTeach(null);
  }

  // ── Survey wizard (takes over the room) ──────────────────────────────────
  if (open) {
    const survey = SURVEYS[open.survey];
    const q = survey.questions[open.step];
    const last = open.step === survey.questions.length - 1;
    const go = async (next: number | null) => {
      if (!(await saveQuestion(q))) return;
      setOpen(next === null ? null : { survey: open.survey, step: next });
    };
    return (
      <div className="mx-auto flex max-w-2xl flex-col gap-5 p-4 pb-28">
        <div className="flex items-center justify-between text-sm">
          <button className="text-gray-500 hover:underline" onClick={() => void go(null)}>← Save & close</button>
          <span className="text-gray-500">{survey.title} · {open.step + 1} of {survey.questions.length}</span>
        </div>
        <Bar score={Math.round((open.step / survey.questions.length) * 100)} />
        <div className={card}>
          <h2 className="text-base font-medium">{q.prompt}</h2>
          {q.hint ? <p className="mt-1 text-xs text-gray-500">{q.hint}</p> : null}
          <div className="mt-4 flex flex-col gap-3">
            {q.type === "location" ? (
              <>
                <input className={inputCls} placeholder="Written address, e.g. Plot 12 Kampala Road" value={answers[q.id] ?? ""} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} />
                <LocationPicker value={location} onChange={setLocation} />
              </>
            ) : q.type === "url" ? (
              <input className={inputCls} inputMode="url" placeholder="https://…" value={answers[q.id] ?? ""} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} />
            ) : (
              <textarea className={inputCls} rows={4} value={answers[q.id] ?? ""} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} />
            )}
          </div>
        </div>
        <div className="flex items-center justify-between">
          <Button variant="secondary" disabled={busy || open.step === 0} onClick={() => void go(open.step - 1)}>Back</Button>
          <Button disabled={busy} onClick={() => void go(last ? null : open.step + 1)}>{last ? "Finish" : "Next"}</Button>
        </div>
      </div>
    );
  }

  const tabs = [
    { key: "overview" as const, label: "Overview" },
    { key: "surveys" as const, label: "Surveys" },
    { key: "test" as const, label: "Test chat" },
    { key: "questions" as const, label: "Questions", count: gaps.length, tone: gaps.length ? ("warning" as const) : undefined },
    { key: "docs" as const, label: "Documents" },
    { key: "faqs" as const, label: "FAQs", count: faqs.length },
  ];

  return (
    <div className="mx-auto max-w-3xl p-4 pb-28">
      <Tabs label="Training" value={tab} onChange={setTab} tabs={tabs} className="mb-5" />

      {tab === "overview" ? (
        <div className="flex flex-col gap-5">
          <div className={card}>
            <div className="mb-2 flex items-center justify-between text-sm font-medium">
              <span>Profile & training</span>
              <span>{score}%</span>
            </div>
            <Bar score={score} />
            <p className="mt-2 text-xs text-gray-500">The more you fill in, the better Alexis answers your leads instead of saying “the team will reply”. Fill the surveys, test her, and teach her from a document or FAQ.</p>
          </div>
          <div className={card}>
            <label className="mb-1 block text-sm font-medium">Assistant name</label>
            <p className="mb-2 text-xs text-gray-500">What your assistant calls herself to clients. Leave blank for “Alexis”.</p>
            <div className="flex gap-2">
              <input className={inputCls} value={name} maxLength={40} placeholder="Alexis" onChange={(e) => setName(e.target.value)} />
              <Button disabled={busy} onClick={() => run(bizRenameAssistant(name.trim() || null), "Name saved")}>Save</Button>
            </div>
          </div>
        </div>
      ) : null}

      {tab === "surveys" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {SURVEYS.map((s, i) => {
            const done = doneIn(i);
            return (
              <button key={s.id} className={`${card} text-left transition hover:border-brand-300 dark:hover:border-brand-500/40`} onClick={() => setOpen({ survey: i, step: 0 })}>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold">{s.title}</h3>
                  <span className="shrink-0 text-xs text-gray-500">{done}/{s.questions.length}</span>
                </div>
                <p className="mb-3 mt-1 text-xs text-gray-500">{s.description}</p>
                <Bar score={Math.round((done / s.questions.length) * 100)} />
                <span className="mt-3 inline-block text-xs font-semibold text-brand-600 dark:text-brand-300">{done === s.questions.length ? "Review →" : done ? "Continue →" : "Start →"}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {tab === "test" ? (
        <div className={card}>
          <p className="mb-3 text-xs text-gray-500">Ask her anything as if you were a client. If she answers wrong, use “Teach a better answer” — it&apos;s saved as an FAQ she&apos;ll use next time. Uses your Alexis credits.</p>
          {turns.length ? (
            <div className="mb-3 flex max-h-96 flex-col gap-3 overflow-y-auto">
              {turns.map((t, i) => (
                <div key={i} className={`max-w-[85%] ${t.role === "user" ? "self-end" : "self-start"}`}>
                  <div className={`rounded-2xl px-3 py-2 text-sm ${t.role === "user" ? "bg-brand-500 text-white" : "bg-gray-100 dark:bg-white/10"}`}>{t.content}</div>
                  {t.role === "assistant" && teach?.at !== i ? (
                    <button className="mt-1 text-xs text-brand-600 hover:underline dark:text-brand-300" onClick={() => setTeach({ at: i, question: turns[i - 1]?.content ?? "", answer: "" })}>Teach a better answer</button>
                  ) : null}
                  {teach?.at === i ? (
                    <div className="mt-2 w-full rounded-[var(--radius)] border border-dashed border-gray-300 p-3 dark:border-gray-700">
                      <p className="mb-1 text-xs font-medium">Teach the right answer</p>
                      <input className={inputCls} placeholder="Question" value={teach.question} onChange={(e) => setTeach({ ...teach, question: e.target.value })} />
                      <textarea className={`${inputCls} mt-2`} rows={2} placeholder="What she should say" value={teach.answer} onChange={(e) => setTeach({ ...teach, answer: e.target.value })} />
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" disabled={busy || !teach.question.trim() || !teach.answer.trim()} onClick={saveTeach}>Save</Button>
                        <Button size="sm" variant="secondary" disabled={busy} onClick={() => setTeach(null)}>Cancel</Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ))}
              {tSending ? <div className="self-start rounded-2xl bg-gray-100 px-3 py-2 text-sm text-gray-400 dark:bg-white/10">…</div> : null}
            </div>
          ) : null}
          <div className="flex gap-2">
            <input className={inputCls} placeholder="Ask as a client, e.g. do you shoot weddings?" value={tInput} onChange={(e) => setTInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void sendTest(); }} />
            <Button disabled={tSending || !tInput.trim()} loading={tSending} onClick={() => void sendTest()}>Send</Button>
          </div>
        </div>
      ) : null}

      {tab === "questions" ? (
        <div className="flex flex-col gap-4">
          <p className="text-xs text-gray-500">Things leads asked that Alexis couldn&apos;t answer. Your reply goes back to the lead in their chat, and is saved so she answers it herself next time.</p>
          {gaps.length === 0 ? (
            <p className="rounded-[var(--radius)] border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500 dark:border-gray-700">Nothing waiting. When a lead asks Alexis something she doesn&apos;t know, it shows up here.</p>
          ) : null}
          {gaps.map((q) => (
            <div key={q.id} className={card}>
              <p className="text-xs text-gray-400">{q.customerName ?? "A lead"} asked</p>
              <p className="text-sm font-medium">{q.question}</p>
              <textarea className={`${inputCls} mt-2`} rows={2} placeholder="Your answer — Alexis sends this to the lead" value={gapAnswers[q.id] ?? ""} onChange={(e) => setGapAnswers({ ...gapAnswers, [q.id]: e.target.value })} />
              <div className="mt-2 flex gap-2">
                <Button size="sm" disabled={busy || !(gapAnswers[q.id] ?? "").trim()} onClick={() => answerGap(q.id)}>Send &amp; save</Button>
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => dismissGap(q.id)}>Dismiss</Button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {tab === "docs" ? (
        <div className={card}>
          <p className="mb-3 text-xs text-gray-500">Upload a PDF — a price list, package guide or brochure. Alexis reads it and turns it into FAQs for you to review. Uses your Alexis credits.</p>
          <input ref={fileRef} type="file" accept="application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void learnFrom(f); }} />
          <Button loading={learning} disabled={busy} onClick={() => fileRef.current?.click()}>Upload a PDF</Button>
        </div>
      ) : null}

      {tab === "faqs" ? (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-gray-500">Questions and answers Alexis uses with leads. Facts she learns from your documents show up here too.</p>
            <Button size="sm" disabled={busy} onClick={() => { setFaqAdd({ question: "", answer: "" }); setFaqEdit(null); }}>Add FAQ</Button>
          </div>

          {faqAdd ? (
            <div className={`${card} border-dashed`}>
              <input className={inputCls} placeholder="Question" value={faqAdd.question} onChange={(e) => setFaqAdd({ ...faqAdd, question: e.target.value })} />
              <textarea className={`${inputCls} mt-2`} rows={2} placeholder="Answer" value={faqAdd.answer} onChange={(e) => setFaqAdd({ ...faqAdd, answer: e.target.value })} />
              <div className="mt-2 flex gap-2">
                <Button size="sm" disabled={busy || !faqAdd.question.trim() || !faqAdd.answer.trim()} onClick={async () => { if (await run(bizSaveFaq(faqAdd), "FAQ added", true)) setFaqAdd(null); }}>Add</Button>
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => setFaqAdd(null)}>Cancel</Button>
              </div>
            </div>
          ) : null}

          {faqs.length === 0 && !faqAdd ? (
            <p className="rounded-[var(--radius)] border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500 dark:border-gray-700">No FAQs yet. Add one, upload a document, or answer the surveys.</p>
          ) : null}

          {faqs.map((f) =>
            faqEdit?.id === f.id ? (
              <div key={f.id} className={card}>
                <input className={inputCls} value={faqEdit.question} onChange={(e) => setFaqEdit({ ...faqEdit, question: e.target.value })} />
                <textarea className={`${inputCls} mt-2`} rows={3} value={faqEdit.answer} onChange={(e) => setFaqEdit({ ...faqEdit, answer: e.target.value })} />
                <div className="mt-2 flex gap-2">
                  <Button size="sm" disabled={busy || !faqEdit.question.trim() || !faqEdit.answer.trim()} onClick={async () => { if (await run(bizSaveFaq(faqEdit), "FAQ saved", true)) setFaqEdit(null); }}>Save</Button>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => setFaqEdit(null)}>Cancel</Button>
                </div>
              </div>
            ) : (
              <div key={f.id} className={card}>
                <p className="text-sm font-medium">{f.question}</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-gray-500">{f.answer}</p>
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => { setFaqEdit({ id: f.id, question: f.question, answer: f.answer }); setFaqAdd(null); }}>Edit</Button>
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => run(bizRemoveFaq(f.id), "FAQ removed", true)}>Delete</Button>
                </div>
              </div>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
