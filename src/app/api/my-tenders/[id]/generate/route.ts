import type { NextRequest } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { getCurrentUser } from "@/lib/auth";
import { aiConfigured, answerTask, docTask, DOC_MODEL, streamDocument, tenderContext } from "@/lib/ai";
import { cpvMarket } from "@/lib/market";
import { addQuestion, getDocs, getMyTender, getQuestions, saveDoc } from "@/lib/my-tenders";
import { isDocKind } from "@/lib/stages";

// პასუხი — უბრალო ტექსტის სტრიმი. ბოლოს შეიძლება დაემატოს „\u0000ERR:შეტყობინება“
// ან (შეკითხვაზე პასუხისას) „\u0000ID:შეკითხვის id“.
const ERR_MARK = "\u0000ERR:";
const ID_MARK = "\u0000ID:";

function errorText(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return "Anthropic-ის გასაღები არასწორია (ANTHROPIC_API_KEY).";
  if (e instanceof Anthropic.RateLimitError) return "ლიმიტი ამოიწურა; სცადე ცოტა ხანში.";
  if (e instanceof Anthropic.APIError && e.status === 529) return "Claude გადატვირთულია; სცადე ცოტა ხანში.";
  if (e instanceof Anthropic.APIError) return `Claude-ის შეცდომა (${e.status ?? "?"}).`;
  return "დოკუმენტი ვერ შედგა.";
}

export async function POST(req: NextRequest, ctx: RouteContext<"/api/my-tenders/[id]/generate">) {
  const user = await getCurrentUser();
  if (!user) return new Response("არ ხარ შესული", { status: 401 });
  const { id } = await ctx.params;
  const t = await getMyTender(user.id, id);
  if (!t) return new Response("ტენდერი ვერ მოიძებნა", { status: 404 });
  if (!aiConfigured())
    return new Response("AI ჯერ არ არის ჩართული: Railway-ში web სერვისს დაამატე ANTHROPIC_API_KEY.", { status: 503 });

  const body = (await req.json().catch(() => ({}))) as { kind?: string; question?: string };
  const question = typeof body.question === "string" ? body.question.trim().slice(0, 4000) : "";
  const kind = body.kind ?? "";
  if (!question && !isDocKind(kind)) return new Response("უცნობი დოკუმენტი", { status: 400 });

  const docs = await getDocs(t.id);
  const draft = docs.find((d) => d.kind === "draft")?.content?.trim() || undefined;
  let context: string;
  let task: string;
  if (question) {
    const questions = await getQuestions(t.id);
    context = tenderContext(t, { draft, questions });
    task = answerTask(question);
  } else if (kind === "draft") {
    context = tenderContext(t, { market: await cpvMarket(t.cpv_code) });
    task = docTask("draft");
  } else {
    context = tenderContext(t, { draft });
    task = docTask(kind as Parameters<typeof docTask>[0]);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const res = await streamDocument({
          context,
          task,
          kind: question ? "answer" : kind,
          userId: user.id,
          tenderId: t.id,
          signal: req.signal,
          onText: (chunk) => controller.enqueue(encoder.encode(chunk)),
        });
        if (res.status === "refusal") {
          controller.enqueue(encoder.encode(`${ERR_MARK}Claude-მა ამ მოთხოვნაზე უარი თქვა; შეცვალე აღწერა და სცადე თავიდან.`));
        } else if (res.text.trim()) {
          if (question) controller.enqueue(encoder.encode(`${ID_MARK}${await addQuestion(t.id, question, res.text)}`));
          else await saveDoc(t.id, kind, res.text, DOC_MODEL);
          if (res.status === "max_tokens")
            controller.enqueue(encoder.encode(`${ERR_MARK}ტექსტი ზედმეტად გრძელი გამოვიდა და ბოლომდე ვერ დაიწერა; შენახულია რაც მოესწრო.`));
        }
      } catch (e) {
        if (!req.signal.aborted) {
          console.error("generate", e);
          controller.enqueue(encoder.encode(`${ERR_MARK}${errorText(e)}`));
        }
      } finally {
        try {
          controller.close();
        } catch {}
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
