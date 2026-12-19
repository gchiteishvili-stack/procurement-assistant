import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";
import { query } from "./db";
import { CATEGORY_LABEL } from "./procedure";
import { DOCS, DRAFT_SECTIONS, type DocKind } from "./stages";
import type { CpvCandidate, CpvMarket } from "./market";
import type { MyTender } from "./my-tenders";

// დოკუმენტებისთვის — Sonnet 5.5 (გეგმის მიხედვით). გასაღები მხოლოდ Railway Variables-ში.
export const DOC_MODEL = "claude-sonnet-5-5";
const PRICE = { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 }; // $ / 1M ტოკენი

export const aiConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic());

const SYSTEM = `შენ ხარ საქართველოს სახელმწიფო შესყიდვების გამოცდილი სპეციალისტი, რომელიც შემსყიდველ ორგანიზაციას ეხმარება დოკუმენტების მომზადებაში „სახელმწიფო შესყიდვების შესახებ“ საქართველოს კანონისა და ერთიანი ელექტრონული სისტემის (tenders.procurement.gov.ge) პრაქტიკის მიხედვით.

წესები:
- წერე ქართულად, ოფიციალური საქმიანი სტილით.
- გამოიყენე მხოლოდ მოცემული ფაქტები. სადაც ინფორმაცია აკლია (სახელები, თარიღები, ნომრები, რეკვიზიტები, ხელმოწერები), დაწერე „შესავსებია:“ და რა უნდა ჩაიწეროს.
- კანონის მუხლის ნომერი მიუთითე მხოლოდ მაშინ, თუ ზუსტად დარწმუნებული ხარ.
- მოთხოვნები იყოს პროპორციული და კონკურენციას ნუ შეზღუდავს; სასაქონლო ნიშანი მიუთითე მხოლოდ „ან ექვივალენტი“ ფორმით.
- დაწერე უბრალო ტექსტად, markdown-ის გარეშე (არც #, არც **). პუნქტები დანომრე ციფრებით.
- დოკუმენტის შემდეგ დამატებითი კომენტარი ან ახსნა არ დაწერო.`;

const money = (v: string | number | null) =>
  v === null || v === "" ? "—" : `${Number(v).toLocaleString("en-US").replace(/,/g, " ")} ლარი`;

/** ტენდერის აღწერა AI-სთვის (ქეშირებადი ნაწილი) */
export function tenderContext(
  t: MyTender,
  opts: { draft?: string; market?: CpvMarket | null; questions?: { question: string; answer: string }[] } = {},
) {
  const f = t.fields ?? {};
  const lines = [
    `ტენდერი: ${t.name}`,
    `შემსყიდველი: ${t.org_type === "b2b" ? "კერძო კომპანია (B2B)" : "სახელმწიფო/მუნიციპალური ორგანიზაცია"}${t.org_name ? ` — ${t.org_name}` : ""}`,
    `ობიექტის ტიპი: ${CATEGORY_LABEL[t.category] ?? t.category}`,
    `აღწერა და მოთხოვნები: ${t.description || "—"}`,
    `CPV: ${t.cpv_code ?? "—"}${t.cpv_name ? ` ${t.cpv_name}` : ""}`,
    `სავარაუდო ღირებულება: ${money(t.estimated_value)} დღგ-ს ჩათვლით`,
    `პროცედურა: ${t.procedure_name ?? "—"}${t.min_days ? ` (წინადადებების მიღების მინ. ვადა ${t.min_days} დღე)` : ""}`,
    `მიწოდების/შესრულების ვადა: ${t.delivery_term || "—"}`,
    `ადგილი: ${t.place || "—"}`,
  ];
  if (t.estimated_value && Number(t.estimated_value) >= 200_000 && t.org_type === "gov")
    lines.push("ხელშეკრულების შესრულების გარანტია სავალდებულოა (ღირებულება ≥ 200 000 ლარი).");
  if (f.mrs) lines.push(`ბაზრის კვლევის MRS ნომერი: ${f.mrs}`);
  if (f.reg) lines.push(`განცხადების ნომერი: ${f.reg}`);
  if (f.annDate) lines.push(`გამოცხადების თარიღი: ${f.annDate}`);
  if (f.bidEnd) lines.push(`წინადადებების მიღების დასრულება: ${f.bidEnd}`);
  const bids = (t.bids ?? []).filter((b) => b.name || b.price);
  if (bids.length)
    lines.push(
      `წარმოდგენილი წინადადებები: ${bids.map((b) => `${b.name || "უსახელო"}: ${b.price || "?"} ლარი${b.note ? ` (${b.note})` : ""}`).join("; ")}`,
    );
  const m = opts.market;
  if (m)
    lines.push(
      `ბაზარი (${m.exact ? `CPV ${m.cpv}` : `CPV ჯგუფი ${m.cpv}…`}, ${m.since}-დან): ${m.tenders} ტენდერი` +
        (m.avg_bidders != null ? `, საშ. ${m.avg_bidders.toFixed(1)} მონაწილე` : "") +
        (m.single_share != null ? `, ${Math.round(m.single_share * 100)}% ერთი მონაწილით` : "") +
        (m.median_savings != null ? `, მედიანური ეკონომია ${Math.round(m.median_savings * 100)}%` : "") +
        ".",
    );
  if (opts.questions?.length)
    lines.push(
      "\nუკვე გაცემული პასუხები შეკითხვებზე:\n" +
        opts.questions.map((q, i) => `${i + 1}. შეკითხვა: ${q.question}\nპასუხი: ${q.answer}`).join("\n"),
    );
  if (opts.draft) lines.push(`\nსატენდერო დოკუმენტაცია:\n${opts.draft}`);
  return lines.join("\n");
}

export function docTask(kind: DocKind): string {
  if (kind === "draft")
    return `შეადგინე ელექტრონული ტენდერის სატენდერო დოკუმენტაციის პროექტი ერთიანი ელექტრონული სისტემის ფორმის პუნქტებით: ${DRAFT_SECTIONS}.
ყოველი პუნქტი დაიწყე ახალ ხაზზე მისი ნომრით და სათაურით (მაგ. „1.1 შესყიდვის ობიექტის დასახელება“), შემდეგ ტექსტი. მოთხოვნები იყოს პროპორციული: ამ ბაზარზე ერთი მონაწილის რისკი გაითვალისწინე. MRS ნომერი და საკონტაქტო პირი მონიშნე როგორც „შესავსებია:“, თუ მოცემული არ არის.`;
  return `შეადგინე დოკუმენტი: ${DOCS[kind].title}.\n${DOCS[kind].hint}`;
}

export const answerTask = (q: string) =>
  `პრეტენდენტმა სისტემაში დასვა შეკითხვა. სატენდერო კომისიის სახელით შეადგინე ოფიციალური, მოკლე და ზუსტი პასუხი მხოლოდ სატენდერო დოკუმენტაციაზე დაყრდნობით (მიუთითე შესაბამისი პუნქტი). თუ პასუხი დოკუმენტაციაში არ არის ან დოკუმენტაციის ცვლილებას მოითხოვს, ეს პირდაპირ თქვი და დაწერე, რა უნდა შეიცვალოს.\n\nშეკითხვა: ${q}`;

export type StreamResult = { text: string; status: "ok" | "refusal" | "max_tokens" | "error" };

/**
 * ტექსტის სტრიმინგი Claude-დან. onText იძახება ყოველ ნაწილზე; ბოლოს იწერება ხარჯი ai_usage-ში.
 */
export async function streamDocument(opts: {
  context: string;
  task: string;
  kind: string;
  userId: string;
  tenderId: string;
  onText: (chunk: string) => void;
  signal?: AbortSignal;
}): Promise<StreamResult> {
  const stream = anthropic().beta.messages.stream(
    {
      model: DOC_MODEL,
      max_tokens: 32000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: [
            // ტენდერის აღწერა ერთნაირია ერთი ტენდერის ყველა დოკუმენტისთვის — ქეშირდება
            { type: "text", text: opts.context, cache_control: { type: "ephemeral" } },
            { type: "text", text: opts.task },
          ],
        },
      ],
    },
    { signal: opts.signal },
  );
  stream.on("text", (delta) => opts.onText(delta));
  const msg = await stream.finalMessage();
  // საბოლოო ტექსტი — პასუხის ტექსტური ბლოკებიდან (სტრიმის ნაწილებს შეიძლება ჰქონდეს უარყოფილი მცდელობაც)
  const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  const status: StreamResult["status"] =
    msg.stop_reason === "refusal" ? "refusal" : msg.stop_reason === "max_tokens" ? "max_tokens" : "ok";
  const u = msg.usage;
  const cost =
    ((u.input_tokens ?? 0) * PRICE.input +
      (u.output_tokens ?? 0) * PRICE.output +
      (u.cache_read_input_tokens ?? 0) * PRICE.cacheRead +
      (u.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite) /
    1e6;
  await query(
    `INSERT INTO ai_usage (user_id, tender_id, kind, model, input_tokens, output_tokens,
       cache_read_tokens, cache_write_tokens, cost_usd, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      opts.userId, opts.tenderId, opts.kind, msg.model, u.input_tokens ?? 0, u.output_tokens ?? 0,
      u.cache_read_input_tokens ?? 0, u.cache_creation_input_tokens ?? 0, cost, status,
    ],
  ).catch((e) => console.error("ai_usage", e));
  return { text, status };
}

// მოკლე ამოცანებისთვის (კოდის შერჩევა) — Haiku 5.5
export const FAST_MODEL = "claude-haiku-5-5";
const FAST_PRICE = { input: 0.1, output: 0.5 };

const CPV_SCHEMA = {
  type: "object",
  properties: {
    picks: {
      type: "array",
      items: {
        type: "object",
        properties: { code: { type: "string" }, reason: { type: "string" } },
        required: ["code", "reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["picks"],
  additionalProperties: false,
} as const;

/**
 * Claude ირჩევს 1–3 ყველაზე შესაფერის CPV კოდს მხოლოდ მოცემული კანდიდატებიდან.
 * აბრუნებს null-ს, თუ AI არ არის ჩართული ან ვერ უპასუხა.
 */
export async function pickCpvAI(
  name: string,
  description: string,
  candidates: CpvCandidate[],
  userId: string,
): Promise<{ code: string; reason: string }[] | null> {
  if (!aiConfigured() || candidates.length === 0) return null;
  const list = candidates.map((c) => `${c.code} ${c.name}${c.similar ? ` (მსგავსი ტენდერები: ${c.similar})` : ""}`).join("\n");
  try {
    const msg = await anthropic().messages.parse({
      model: FAST_MODEL,
      max_tokens: 4000,
      output_config: { effort: "low", format: jsonSchemaOutputFormat(CPV_SCHEMA) },
      messages: [
        {
          role: "user",
          content: `შემსყიდველი ამზადებს სახელმწიფო შესყიდვას. შეარჩიე ქვემოთ მოცემული CPV კოდებიდან 1–3 ყველაზე შესაფერისი, საუკეთესო პირველი. აირჩიე მხოლოდ სიიდან. reason — ერთი მოკლე წინადადება ქართულად, რატომ.

შესყიდვა: ${name}
აღწერა: ${description || "—"}

CPV კოდები:
${list}`,
        },
      ],
    });
    const u = msg.usage;
    await query(
      `INSERT INTO ai_usage (user_id, kind, model, input_tokens, output_tokens, cost_usd, status)
       VALUES ($1, 'cpv', $2, $3, $4, $5, $6)`,
      [
        userId, msg.model, u.input_tokens, u.output_tokens,
        (u.input_tokens * FAST_PRICE.input + u.output_tokens * FAST_PRICE.output) / 1e6,
        msg.stop_reason === "refusal" ? "refusal" : "ok",
      ],
    ).catch(() => {});
    const valid = new Set(candidates.map((c) => c.code));
    return (msg.parsed_output?.picks ?? []).filter((p) => valid.has(p.code)).slice(0, 3);
  } catch (e) {
    console.error("pickCpvAI", e);
    return null;
  }
}
