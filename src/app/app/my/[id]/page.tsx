import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { aiConfigured } from "@/lib/ai";
import { getCurrentUser } from "@/lib/auth";
import { getDocs, getMyTender, getQuestions } from "@/lib/my-tenders";
import { Workspace } from "./workspace";

async function TenderWorkspace({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  const t = await getMyTender(user.id, id);
  if (!t) notFound();
  const [docs, questions] = await Promise.all([getDocs(t.id), getQuestions(t.id)]);
  return (
    <Workspace
      key={t.id}
      tender={{
        id: t.id,
        name: t.name,
        org_type: t.org_type,
        org_name: t.org_name,
        category: t.category,
        description: t.description,
        cpv_code: t.cpv_code,
        cpv_name: t.cpv_name,
        estimated_value: t.estimated_value === null ? null : Number(t.estimated_value),
        delivery_term: t.delivery_term,
        place: t.place,
        procedure_name: t.procedure_name,
        min_days: t.min_days,
        stage: t.stage,
        checklist: t.checklist ?? {},
        fields: t.fields ?? {},
        bids: t.bids ?? [],
      }}
      docs={Object.fromEntries(docs.map((d) => [d.kind, d.content]))}
      questions={questions.map((q) => ({ id: q.id, question: q.question, answer: q.answer }))}
      aiReady={aiConfigured()}
    />
  );
}

export default function MyTenderPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <Link href="/app/my" className="text-sm text-blue-700 hover:underline">← ჩემი ტენდერები</Link>
      <Suspense fallback={<p className="mt-6 text-sm text-slate-500">იტვირთება…</p>}>
        <TenderWorkspace params={params} />
      </Suspense>
    </div>
  );
}
