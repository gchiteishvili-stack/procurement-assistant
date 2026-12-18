import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { fmtDate, fmtInt, fmtMoney } from "@/lib/format";
import { listOpenTenders, PAGE_SIZE, procedureCodes } from "@/lib/tenders";

type SP = Promise<{ [key: string]: string | string[] | undefined }>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

async function TenderList({ searchParams }: { searchParams: SP }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const sp = await searchParams;
  const filters = {
    q: one(sp.q)?.slice(0, 100),
    proc: one(sp.proc)?.slice(0, 5),
    sort: one(sp.sort),
    page: Number(one(sp.page)) || 1,
  };
  const [{ rows, total, page }, procs] = await Promise.all([listOpenTenders(filters), procedureCodes()]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (p: number) => {
    const u = new URLSearchParams();
    if (filters.q) u.set("q", filters.q);
    if (filters.proc) u.set("proc", filters.proc);
    if (filters.sort) u.set("sort", filters.sort);
    if (p > 1) u.set("page", String(p));
    const s = u.toString();
    return `/app/tenders${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <form className="mt-6 flex flex-wrap gap-2" action="/app/tenders">
        <input
          name="q"
          defaultValue={filters.q}
          placeholder="ძებნა: შემსყიდველი, კატეგორია, CPV, ნომერი…"
          className="min-w-64 flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <select name="proc" defaultValue={filters.proc ?? ""} className="rounded-md border border-slate-300 px-2 py-2 text-sm">
          <option value="">ყველა ტიპი</option>
          {procs.map((p) => (
            <option key={p.procedure_code} value={p.procedure_code}>
              {p.procedure_code} ({p.n})
            </option>
          ))}
        </select>
        <select name="sort" defaultValue={filters.sort ?? ""} className="rounded-md border border-slate-300 px-2 py-2 text-sm">
          <option value="">ვადა უახლოესი</option>
          <option value="new">ახალი გამოცხადებული</option>
          <option value="value">ღირებულება ↓</option>
        </select>
        <button className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">ძებნა</button>
      </form>

      <p className="mt-4 text-sm text-slate-600">ნაპოვნია {fmtInt(total)} ტენდერი</p>

      <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
        {rows.map((t) => {
          const left = t.days_left;
          return (
            <li key={t.app_id}>
              <Link href={`/app/tenders/${t.app_id}`} className="block px-4 py-3 hover:bg-slate-50">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="font-medium text-slate-900">{t.buyer_name}</span>
                  <span className="whitespace-nowrap font-semibold">{fmtMoney(t.estimated_value, t.currency)}</span>
                </div>
                <div className="mt-1 text-sm text-slate-700">
                  {t.cpv_code} · {t.cpv_name}
                </div>
                {t.description && <div className="mt-1 line-clamp-1 text-sm text-slate-500">{t.description}</div>}
                <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-slate-500">
                  <span>{t.reg_number}</span>
                  <span>{t.status_code === 20 ? "წინადადებების მიღება დაწყებულია" : "გამოცხადებულია"}</span>
                  <span>გამოცხადდა {fmtDate(t.published_at)}</span>
                  <span className={left !== null && left <= 2 ? "text-red-700" : ""}>
                    ვადა {fmtDate(t.bids_deadline_at)}
                    {left !== null && left >= 0 ? ` (${left} დღე)` : ""}
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
        {rows.length === 0 && <li className="px-4 py-6 text-sm text-slate-500">ტენდერები ვერ მოიძებნა.</li>}
      </ul>

      {pages > 1 && (
        <nav className="mt-4 flex items-center gap-3 text-sm">
          {page > 1 && <Link href={href(page - 1)} className="text-blue-700 hover:underline">← წინა</Link>}
          <span className="text-slate-600">გვერდი {page} / {pages}</span>
          {page < pages && <Link href={href(page + 1)} className="text-blue-700 hover:underline">შემდეგი →</Link>}
        </nav>
      )}
    </>
  );
}

export default function TendersPage({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <Link href="/app" className="text-sm text-blue-700 hover:underline">← სამუშაო სივრცე</Link>
      <h1 className="mt-2 text-2xl font-bold">ღია ტენდერები</h1>
      <p className="mt-1 text-sm text-slate-600">
        წყარო: tenders.procurement.gov.ge · ახლდება ყოველდღე
      </p>
      <Suspense fallback={<p className="mt-6 text-sm text-slate-500">იტვირთება…</p>}>
        <TenderList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
