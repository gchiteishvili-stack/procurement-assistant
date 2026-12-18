"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DOCS, STAGES, type DocKind } from "@/lib/stages";
import { patchTender, removeQuestion, removeTender, saveAnswer, saveDocText, type Patch } from "../actions";

type Bid = { name: string; price: string; note: string };
export type WorkspaceTender = {
  id: string;
  name: string;
  org_type: "gov" | "b2b";
  org_name: string | null;
  category: string;
  description: string | null;
  cpv_code: string | null;
  cpv_name: string | null;
  estimated_value: number | null;
  delivery_term: string | null;
  place: string | null;
  procedure_name: string | null;
  min_days: number | null;
  stage: number;
  checklist: Record<string, boolean>;
  fields: Record<string, string>;
  bids: Bid[];
};
type Question = { id: string; question: string; answer: string };

const fmt = (v: number | null | undefined, d = 0) =>
  v === null || v === undefined || Number.isNaN(v)
    ? "—"
    : v.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d }).replace(/,/g, " ");
const btn = "rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-50";
const btnMain = `${btn} bg-blue-700 text-white hover:bg-blue-800`;
const btnGhost = `${btn} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`;
const field = "mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600";

/** AI-ს სტრიმის წაკითხვა: ტექსტი + ბოლოში ნიშნები \0ERR: / \0ID: */
async function streamAI(
  url: string,
  body: object,
  onText: (full: string) => void,
): Promise<{ text: string; error?: string; id?: string }> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok || !res.body) return { text: "", error: (await res.text().catch(() => "")) || "მოთხოვნა ვერ შესრულდა." };
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let raw = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += dec.decode(value, { stream: true });
    onText(raw.split("\u0000")[0]);
  }
  raw += dec.decode();
  const [text, ...marks] = raw.split("\u0000");
  const error = marks.find((m) => m.startsWith("ERR:"))?.slice(4);
  const id = marks.find((m) => m.startsWith("ID:"))?.slice(3);
  return { text, error, id };
}

export function Workspace({
  tender,
  docs: initialDocs,
  questions: initialQuestions,
  aiReady,
}: {
  tender: WorkspaceTender;
  docs: Record<string, string>;
  questions: Question[];
  aiReady: boolean;
}) {
  const [stage, setStage] = useState(tender.stage);
  const [checklist, setChecklist] = useState(tender.checklist);
  const [fields, setFields] = useState(tender.fields);
  const [bids, setBids] = useState<Bid[]>(tender.bids);
  const [docs, setDocs] = useState<Record<string, string>>(initialDocs);
  const [questions, setQuestions] = useState<Question[]>(initialQuestions);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState<string | null>(null); // რომელი დოკუმენტი/პასუხი დგება
  const [docMsg, setDocMsg] = useState<Record<string, string>>({});
  const [question, setQuestion] = useState("");
  const [draftAnswer, setDraftAnswer] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const pending = useRef<Record<string, () => Promise<unknown>>>({});

  // დაგვიანებული შენახვა: ერთი გასაღებით ბოლო ცვლილება ინახება 700 მწ-ში
  const saveLater = useCallback((key: string, fn: () => Promise<unknown>, delay = 700) => {
    clearTimeout(timers.current[key]);
    pending.current[key] = fn;
    setStatus("ინახება…");
    timers.current[key] = setTimeout(async () => {
      delete pending.current[key];
      try {
        await fn();
        if (Object.keys(pending.current).length === 0) setStatus("შენახულია");
      } catch {
        setStatus("შენახვა ვერ მოხერხდა; შეამოწმე კავშირი.");
      }
    }, delay);
  }, []);

  const flush = useCallback(async () => {
    const fns = Object.entries(pending.current);
    for (const [k] of fns) clearTimeout(timers.current[k]);
    pending.current = {};
    await Promise.all(fns.map(([, fn]) => fn()));
  }, []);

  // გვერდის დატოვებისას შეუნახავი ცვლილებების გაფრთხილება
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (Object.keys(pending.current).length || busy) e.preventDefault();
    };
    addEventListener("beforeunload", h);
    return () => removeEventListener("beforeunload", h);
  }, [busy]);

  const patch = (p: Patch, key: string, delay?: number) => saveLater(key, () => patchTender(tender.id, p), delay);

  const goStage = (i: number) => {
    setStage(i);
    patch({ stage: i }, "stage", 0);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const s = STAGES[stage];
  const bidEnd = fields.bidEnd;
  const daysLeft = bidEnd
    ? Math.round((Date.parse(`${bidEnd}T00:00:00`) - Date.parse(`${new Date().toDateString()}`)) / 864e5)
    : null;

  async function generate(kind: DocKind) {
    if (busy) return;
    setBusy(kind);
    setDocMsg((m) => ({ ...m, [kind]: "Claude ფიქრობს და წერს… (შეიძლება 1–2 წუთი დასჭირდეს)" }));
    clearTimeout(timers.current[`doc:${kind}`]);
    delete pending.current[`doc:${kind}`];
    const before = docs[kind] ?? "";
    try {
      const r = await streamAI(`/api/my-tenders/${tender.id}/generate`, { kind }, (text) =>
        setDocs((d) => ({ ...d, [kind]: text })),
      );
      if (!r.text.trim()) setDocs((d) => ({ ...d, [kind]: before }));
      setDocMsg((m) => ({
        ...m,
        [kind]: r.error ?? "მზადაა და შენახულია. გადაამოწმე, ჩაასწორე და გადაიტანე სისტემაში.",
      }));
    } catch {
      setDocs((d) => ({ ...d, [kind]: before }));
      setDocMsg((m) => ({ ...m, [kind]: "კავშირი გაწყდა; სცადე თავიდან." }));
    } finally {
      setBusy(null);
    }
  }

  async function answer() {
    const q = question.trim();
    if (!q || busy) return;
    setBusy("qa");
    setDraftAnswer("");
    try {
      const r = await streamAI(`/api/my-tenders/${tender.id}/generate`, { question: q }, setDraftAnswer);
      if (r.id) {
        setQuestions((qs) => [...qs, { id: r.id!, question: q, answer: r.text }]);
        setQuestion("");
        setDraftAnswer("");
      }
      setDocMsg((m) => ({ ...m, qa: r.error ?? "" }));
    } catch {
      setDocMsg((m) => ({ ...m, qa: "კავშირი გაწყდა; სცადე თავიდან." }));
    } finally {
      setBusy(null);
    }
  }

  async function downloadDocx(kind: DocKind) {
    await flush();
    const a = document.createElement("a");
    a.href = `/api/my-tenders/${tender.id}/docx?kind=${kind}`;
    a.click();
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("დაკოპირდა");
    } catch {
      setStatus("კოპირება ვერ მოხერხდა; მონიშნე ტექსტი ხელით.");
    }
  }

  const est = tender.estimated_value ?? 0;
  // რიგი არ იცვლება აკრეფისას; უმცირესი ფასი ინიშნება ცალკე
  const sortedBids = bids.map((b, i) => ({ ...b, i }));
  const minPrice = Math.min(...bids.map((b) => Number(b.price) || Infinity));
  const lowBid = sortedBids.some((b) => est && Number(b.price) && 1 - Number(b.price) / est >= 0.2);
  const setBid = (i: number, k: keyof Bid, v: string) => {
    const next = bids.map((b, j) => (j === i ? { ...b, [k]: v } : b));
    setBids(next);
    patch({ bids: next }, "bids");
  };

  return (
    <>
      <div className="mt-2 border-b-2 border-slate-900 pb-3">
        <h1 className="text-2xl font-bold">{tender.name}</h1>
        <p className="mt-1 text-sm text-slate-600">
          {tender.procedure_name} · {fmt(tender.estimated_value)} ₾ · CPV {tender.cpv_code ?? "—"}
          {tender.cpv_name ? ` ${tender.cpv_name}` : ""}
          {fields.reg ? ` · ${fields.reg}` : ""}
        </p>
      </div>

      <nav className="mt-4 flex gap-1.5 overflow-x-auto pb-2" aria-label="ეტაპები">
        {STAGES.map((x, i) => (
          <button
            key={x.key}
            type="button"
            onClick={() => goStage(i)}
            aria-current={i === stage ? "step" : undefined}
            className={`shrink-0 rounded-md border px-3 py-1.5 text-sm ${
              i === stage
                ? "border-blue-800 bg-blue-800 text-white"
                : i < stage
                  ? "border-blue-200 bg-blue-50 text-blue-900"
                  : "border-slate-300 bg-white text-slate-700"
            }`}
          >
            {i + 1}. {x.title}
          </button>
        ))}
      </nav>

      {bidEnd && (
        <p className={`mt-2 text-sm ${daysLeft !== null && daysLeft <= 2 && daysLeft >= 0 ? "text-red-700" : "text-slate-600"}`}>
          წინადადებების მიღება მთავრდება {bidEnd.split("-").reverse().join(".")} ·{" "}
          {daysLeft !== null && daysLeft >= 0 ? `${daysLeft} დღე დარჩა` : "დასრულდა"}
        </p>
      )}
      <p className="mt-1 h-5 text-xs text-slate-500" aria-live="polite">
        {status}
      </p>

      <section className="mt-2 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">
          {stage + 1}. {s.title}: შესასრულებელი
        </h2>
        <div className="mt-3 space-y-2">
          {s.checklist.map((c, i) => {
            const k = `${s.key}${i}`;
            return (
              <label key={k} className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4"
                  checked={Boolean(checklist[k])}
                  onChange={(e) => {
                    const next = { ...checklist, [k]: e.target.checked };
                    setChecklist(next);
                    patch({ checklist: next }, "checklist", 0);
                  }}
                />
                {c}
              </label>
            );
          })}
        </div>

        {s.fields?.map((f) => (
          <label key={f.key} className="mt-4 block text-sm font-medium">
            {f.label}
            <input
              type={f.type ?? "text"}
              value={fields[f.key] ?? ""}
              onChange={(e) => {
                const next = { ...fields, [f.key]: e.target.value };
                setFields(next);
                patch({ fields: next }, "fields");
              }}
              className={field}
            />
          </label>
        ))}

        {s.qa && (
          <div className="mt-5">
            <h3 className="text-sm font-semibold">პრეტენდენტის შეკითხვა</h3>
            <textarea
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              rows={3}
              placeholder="ჩასვი შეკითხვა, რომელიც სისტემაში მოვიდა"
              className={field}
            />
            <div className="mt-2 flex items-center gap-3">
              <button type="button" className={btnMain} disabled={!aiReady || busy !== null || !question.trim()} onClick={answer}>
                {busy === "qa" ? "Claude პასუხს ადგენს…" : "პასუხის პროექტი"}
              </button>
              {!docs.draft?.trim() && <span className="text-xs text-amber-700">ჯერ შეადგინე სატენდერო დოკუმენტაცია (1-ლი ეტაპი): პასუხი მას ეყრდნობა.</span>}
            </div>
            {docMsg.qa && <p className="mt-2 text-sm text-red-700">{docMsg.qa}</p>}
            {busy === "qa" && draftAnswer && <p className="mt-3 whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-sm">{draftAnswer}</p>}
            {[...questions].reverse().map((q, idx) => (
              <div key={q.id} className="mt-4 border-t border-slate-100 pt-3">
                <p className="text-sm">
                  <strong>შეკითხვა {questions.length - idx}:</strong> {q.question}
                </p>
                <textarea
                  value={q.answer}
                  rows={6}
                  onChange={(e) => {
                    const v = e.target.value;
                    setQuestions((qs) => qs.map((x) => (x.id === q.id ? { ...x, answer: v } : x)));
                    saveLater(`qa:${q.id}`, () => saveAnswer(q.id, v));
                  }}
                  className={field}
                />
                <div className="mt-1 flex gap-2">
                  <button type="button" className={btnGhost} onClick={() => copy(q.answer)}>
                    კოპირება
                  </button>
                  <button
                    type="button"
                    className={btnGhost}
                    onClick={async () => {
                      setQuestions((qs) => qs.filter((x) => x.id !== q.id));
                      await removeQuestion(q.id);
                    }}
                  >
                    წაშლა
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {s.bids && (
          <div className="mt-5">
            <h3 className="text-sm font-semibold">წინადადებები</h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th className="py-1 pr-2">პრეტენდენტი</th>
                    <th className="py-1 pr-2 text-right">ფასი, ₾</th>
                    <th className="py-1 pr-2 text-right">კლება</th>
                    <th className="py-1 pr-2">შენიშვნა / ხარვეზები</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {sortedBids.map((b) => {
                    const drop = est && Number(b.price) ? 1 - Number(b.price) / est : null;
                    return (
                      <tr key={b.i} className="border-t border-slate-100">
                        <td className="py-1 pr-2">
                          <input value={b.name} onChange={(e) => setBid(b.i, "name", e.target.value)} className={`${field} mt-0`} aria-label="პრეტენდენტი" />
                        </td>
                        <td className="py-1 pr-2">
                          <input
                            value={b.price}
                            inputMode="decimal"
                            onChange={(e) => setBid(b.i, "price", e.target.value.replace(/[^\d.]/g, ""))}
                            className={`${field} mt-0 w-32 text-right`}
                            aria-label="ფასი"
                          />
                        </td>
                        <td className={`py-1 pr-2 text-right tabular-nums ${drop !== null && drop >= 0.2 ? "text-red-700" : ""}`}>
                          {drop === null ? "—" : `${fmt(drop * 100, 1)}%`}
                          {Number(b.price) === minPrice && bids.length > 1 && (
                            <span className="ml-1 rounded bg-green-100 px-1 text-xs text-green-800">უმცირესი</span>
                          )}
                        </td>
                        <td className="py-1 pr-2">
                          <input value={b.note} onChange={(e) => setBid(b.i, "note", e.target.value)} className={`${field} mt-0`} aria-label="შენიშვნა" />
                        </td>
                        <td className="py-1">
                          <button
                            type="button"
                            aria-label="წაშლა"
                            className="px-2 text-slate-500 hover:text-red-700"
                            onClick={() => {
                              const next = bids.filter((_, j) => j !== b.i);
                              setBids(next);
                              patch({ bids: next }, "bids", 0);
                            }}
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <button
              type="button"
              className={`${btnGhost} mt-2`}
              onClick={() => {
                const next = [...bids, { name: "", price: "", note: "" }];
                setBids(next);
                patch({ bids: next }, "bids", 0);
              }}
            >
              + წინადადება
            </button>
            {lowBid && (
              <p className="mt-2 text-sm text-red-700">
                ფასი სავარაუდოზე 20%-ით ან მეტით დაბალია: გადაამოწმე დოკუმენტაციის 4.1 (ფასწარმოქმნის ადეკვატურობა) პუნქტი.
              </p>
            )}
          </div>
        )}

        {s.docs?.map((kind) => {
          const v = docs[kind] ?? "";
          return (
            <div key={kind} className="mt-6 border-t border-slate-200 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">{DOCS[kind].title}</h3>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={btnMain} disabled={!aiReady || busy !== null} onClick={() => generate(kind)}>
                    {busy === kind ? "Claude წერს…" : v ? "თავიდან შედგენა" : "Claude-ით შედგენა"}
                  </button>
                  {v && busy !== kind && (
                    <>
                      <button type="button" className={btnGhost} onClick={() => copy(v)}>
                        კოპირება
                      </button>
                      <button type="button" className={btnGhost} onClick={() => downloadDocx(kind)}>
                        .docx
                      </button>
                    </>
                  )}
                </div>
              </div>
              <textarea
                value={v}
                readOnly={busy === kind}
                onChange={(e) => {
                  const text = e.target.value;
                  setDocs((d) => ({ ...d, [kind]: text }));
                  saveLater(`doc:${kind}`, () => saveDocText(tender.id, kind, text), 1000);
                }}
                placeholder={DOCS[kind].hint}
                rows={v ? 16 : 3}
                className={`${field} font-[inherit] leading-relaxed`}
              />
              {docMsg[kind] && <p className="mt-1 text-sm text-slate-600">{docMsg[kind]}</p>}
            </div>
          );
        })}
        {!aiReady && s.docs && (
          <p className="mt-4 text-sm text-amber-700">
            AI ჯერ არ არის ჩართული: Railway-ში web სერვისს უნდა დაემატოს ANTHROPIC_API_KEY. ტექსტის ხელით შეყვანა და .docx მაინც მუშაობს.
          </p>
        )}

        <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-200 pt-4">
          {stage > 0 && (
            <button type="button" className={btnGhost} onClick={() => goStage(stage - 1)}>
              ← წინა ეტაპი
            </button>
          )}
          {stage < STAGES.length - 1 && (
            <button type="button" className={btnMain} onClick={() => goStage(stage + 1)}>
              შემდეგი: {STAGES[stage + 1].title} →
            </button>
          )}
          <button type="button" className={`${btnGhost} ml-auto`} onClick={() => setConfirmDelete(true)}>
            წაშლა
          </button>
        </div>
        {confirmDelete && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            ნამდვილად წავშალო „{tender.name}“ ყველა დოკუმენტით?
            <button type="button" className={`${btn} bg-red-700 text-white hover:bg-red-800`} onClick={() => removeTender(tender.id)}>
              კი, წაშალე
            </button>
            <button type="button" className={btnGhost} onClick={() => setConfirmDelete(false)}>
              არა
            </button>
          </div>
        )}
      </section>

      <details className="mt-6 rounded-lg border border-slate-200 bg-white p-5 text-sm">
        <summary className="cursor-pointer font-semibold">ტენდერის მონაცემები</summary>
        <dl className="mt-3 grid gap-x-4 gap-y-1 sm:grid-cols-[12rem_1fr]">
          <dt className="text-slate-500">შემსყიდველი</dt>
          <dd>{tender.org_name || (tender.org_type === "b2b" ? "კერძო კომპანია" : "სახელმწიფო ორგანიზაცია")}</dd>
          <dt className="text-slate-500">აღწერა</dt>
          <dd className="whitespace-pre-wrap">{tender.description || "—"}</dd>
          <dt className="text-slate-500">ვადა</dt>
          <dd>{tender.delivery_term || "—"}</dd>
          <dt className="text-slate-500">ადგილი</dt>
          <dd>{tender.place || "—"}</dd>
          {tender.min_days ? (
            <>
              <dt className="text-slate-500">წინადადებების მინ. ვადა</dt>
              <dd>{tender.min_days} დღე</dd>
            </>
          ) : null}
        </dl>
      </details>
    </>
  );
}
