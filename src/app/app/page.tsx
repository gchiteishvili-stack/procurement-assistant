import { redirect } from "next/navigation";
import { Suspense } from "react";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { fmtDate, fmtInt } from "@/lib/format";
import { dataStatus, type WorkerRun } from "@/lib/tenders";
import { logout } from "../actions";

const sections: { title: string; stage: string; href?: string; note?: string }[] = [
  { title: "ტენდერის მომზადება", stage: "ეტაპი 3", href: "/app/prepare", note: "პროცედურა, ვადები, ბაზრის სურათი და სატენდერო დოკუმენტაცია Claude-ით" },
  { title: "ჩემი ტენდერები", stage: "ეტაპი 3", href: "/app/my", note: "8 ეტაპი გამოცხადებიდან ხელშეკრულების შესრულებამდე, AI დოკუმენტები და .docx" },
  { title: "ბაზრის ანალიტიკა", stage: "ეტაპი 4" },
  { title: "ღია ტენდერები", stage: "ეტაპი 4", href: "/app/tenders", note: "სია უკვე ხელმისაწვდომია; AI-შეჯამება — ეტაპი 4" },
];

function runLine(run: WorkerRun | undefined) {
  if (!run) return "ჯერ არ გაშვებულა";
  const when = fmtDate(run.finished_at ?? run.started_at, true);
  if (run.status === "running") return `მიმდინარეობს (დაიწყო ${fmtDate(run.started_at, true)})`;
  if (run.status === "error") return `შეცდომა ${when}: ${String(run.details?.error ?? "").slice(0, 120)}`;
  return `წარმატებით ${when}`;
}

async function DataStatusCard() {
  const s = await dataStatus();
  const spa = s.runs.find((r) => r.job === "spa");
  const tm = s.runs.find((r) => r.job === "tendermonitor");
  return (
    <div className="mt-8 rounded-lg border border-slate-200 bg-white p-5 text-sm">
      <h2 className="font-semibold">მონაცემები</h2>
      <ul className="mt-2 space-y-1 text-slate-700">
        <li>
          ღია ტენდერები (ოფიციალური სისტემა): <strong>{fmtInt(s.open_tenders)}</strong> · {runLine(spa)}
        </li>
        <li>
          ტენდერების არქივი (Tendermonitor.ge): <strong>{fmtInt(s.tm_tenders)}</strong>
          {s.tm_min_year ? ` (${s.tm_min_year} – ${fmtDate(s.tm_max_date)})` : ""} · {runLine(tm)}
        </li>
      </ul>
      <p className="mt-2 text-xs text-slate-500">ოფიციალური სისტემა ახლდება ყოველდღე 07:00-ზე (თბილისის დროით), არქივი — თვეში ერთხელ.</p>
    </div>
  );
}

async function Workspace() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">სამუშაო სივრცე</h1>
          <p className="mt-1 text-sm text-slate-600">
            {user.email === "owner@local" ? "მფლობელი" : user.email} · გეგმა: {user.plan === "free" ? "უფასო" : user.plan}
          </p>
        </div>
        <form action={logout}>
          <button className="text-sm text-slate-600 hover:text-slate-900 underline">გასვლა</button>
        </form>
      </div>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {sections.map((s) =>
          s.href ? (
            <Link key={s.title} href={s.href} className="rounded-lg border border-blue-200 bg-white p-5 hover:border-blue-400">
              <h2 className="font-semibold text-blue-800">{s.title} →</h2>
              <p className="mt-2 text-xs text-slate-500">{s.note}</p>
            </Link>
          ) : (
            <div key={s.title} className="rounded-lg border border-slate-200 bg-white p-5">
              <h2 className="font-semibold">{s.title}</h2>
              <p className="mt-2 text-xs text-slate-500">მზადდება · {s.stage}</p>
            </div>
          ),
        )}
      </div>
      <DataStatusCard />
    </>
  );
}

export default function AppPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <Suspense fallback={<p className="text-sm text-slate-500">იტვირთება…</p>}>
        <Workspace />
      </Suspense>
    </div>
  );
}
