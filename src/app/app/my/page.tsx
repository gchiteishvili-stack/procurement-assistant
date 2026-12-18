import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { fmtDate, fmtMoney } from "@/lib/format";
import { listMyTenders } from "@/lib/my-tenders";
import { STAGES } from "@/lib/stages";

export const metadata = { title: "ჩემი ტენდერები — შესყიდვების ასისტენტი" };

async function MyList() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const rows = await listMyTenders(user.id);
  if (rows.length === 0)
    return (
      <p className="mt-6 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-sm text-slate-600">
        ჯერ ტენდერი არ გაქვს.{" "}
        <Link href="/app/prepare" className="text-blue-700 hover:underline">მოამზადე პირველი →</Link>
      </p>
    );
  return (
    <ul className="mt-6 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
      {rows.map((t) => (
        <li key={t.id}>
          <Link href={`/app/my/${t.id}`} className="block px-4 py-3 hover:bg-slate-50">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <span className="font-medium text-slate-900">{t.name}</span>
              <span className="whitespace-nowrap font-semibold">{fmtMoney(t.estimated_value)}</span>
            </div>
            <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-slate-500">
              <span>{t.stage + 1}. {STAGES[t.stage]?.title}</span>
              <span>{t.procedure_name}</span>
              {t.fields?.reg && <span>{t.fields.reg}</span>}
              <span>განახლდა {fmtDate(t.updated_at)}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded bg-slate-100">
              <div className="h-full bg-blue-600" style={{ width: `${((t.stage + 1) / STAGES.length) * 100}%` }} />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function MyTendersPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <Link href="/app" className="text-sm text-blue-700 hover:underline">← სამუშაო სივრცე</Link>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">ჩემი ტენდერები</h1>
        <Link href="/app/prepare" className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">
          + ახალი ტენდერი
        </Link>
      </div>
      <p className="mt-1 text-sm text-slate-600">ტენდერი მომზადებიდან ხელშეკრულების შესრულებამდე: 8 ეტაპი, შესასრულებელი სია და Claude-ის დოკუმენტები.</p>
      <Suspense fallback={<p className="mt-6 text-sm text-slate-500">იტვირთება…</p>}>
        <MyList />
      </Suspense>
    </div>
  );
}
