import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { fmtDate, fmtInt, fmtMoney } from "@/lib/format";
import { cpvHistory, getTender } from "@/lib/tenders";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  if (children === null || children === undefined || children === "" || children === "—") return null;
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[14rem_1fr]">
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className="text-sm text-slate-900">{children}</dd>
    </div>
  );
}

async function TenderDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  const t = await getTender(id);
  if (!t) notFound();
  const history = await cpvHistory(t.cpv_code);

  return (
    <>
      <h1 className="mt-2 text-2xl font-bold">{t.buyer_name}</h1>
      <p className="mt-1 text-slate-700">
        {t.cpv_code} · {t.cpv_name}
      </p>
      <a
        href={`https://tenders.procurement.gov.ge/public/?go=${t.app_id}&lang=ge`}
        target="_blank"
        rel="noreferrer"
        className="mt-2 inline-block text-sm text-blue-700 hover:underline"
      >
        ოფიციალურ გვერდზე გახსნა ↗
      </a>

      <dl className="mt-6 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white px-4">
        <Row label="განცხადების ნომერი">{t.reg_number}</Row>
        <Row label="შესყიდვის ტიპი">{t.procedure_name}</Row>
        <Row label="სტატუსი">{t.status_name}</Row>
        <Row label="გამოცხადდა">{fmtDate(t.published_at, true)}</Row>
        <Row label="წინადადებების მიღება">
          {fmtDate(t.bids_start_at, true)} — {fmtDate(t.bids_deadline_at, true)}
        </Row>
        <Row label={t.is_pricelist ? "პრეისკურანტის სავარაუდო ღირებულება" : "სავარაუდო ღირებულება"}>
          {fmtMoney(t.estimated_value, t.currency)}
        </Row>
        <Row label="სახელშეკრულებო ღირებულება">{t.contract_value ? fmtMoney(t.contract_value, t.currency) : null}</Row>
        <Row label="ფასი">{t.vat_note}</Row>
        <Row label="მოწოდების ვადა">{t.delivery_term}</Row>
        <Row label="რაოდენობა/მოცულობა">{t.quantity}</Row>
        <Row label="კლების ბიჯი">{t.price_step ? fmtMoney(t.price_step, t.currency) : null}</Row>
        <Row label="გარანტია">
          {t.guarantee_amount ? `${fmtMoney(t.guarantee_amount, t.currency)}${t.guarantee_days ? `, ${t.guarantee_days} დღე` : ""}` : null}
        </Row>
        <Row label="კლასიფიკატორის კოდები">
          {t.cpv_codes?.length ? t.cpv_codes.map((c) => `${c.code} ${c.name}`).join("; ") : null}
        </Row>
        <Row label="დამატებითი ინფორმაცია">{t.description}</Row>
        <Row label="ბოლო შესწორება">{t.last_modified}</Row>
      </dl>

      {history.length > 0 && (
        <section className="mt-8">
          <h2 className="text-lg font-semibold">ამ კატეგორიის ისტორია ({t.cpv_code})</h2>
          <p className="text-xs text-slate-500">წყარო: Tendermonitor.ge</p>
          <table className="mt-2 w-full overflow-hidden rounded-lg border border-slate-200 bg-white text-sm">
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr>
                <th className="px-3 py-2">წელი</th>
                <th className="px-3 py-2">ტენდერი</th>
                <th className="px-3 py-2">ხელშეკრულება</th>
                <th className="px-3 py-2">არ შედგა</th>
                <th className="px-3 py-2">ხელშეკრ. ჯამი</th>
                <th className="px-3 py-2">საშ. ეკონომია</th>
                <th className="px-3 py-2">საშ. პრეტენდენტი</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.year} className="border-t border-slate-100">
                  <td className="px-3 py-2">{h.year}</td>
                  <td className="px-3 py-2">{fmtInt(h.tenders)}</td>
                  <td className="px-3 py-2">{fmtInt(h.contracts)}</td>
                  <td className="px-3 py-2">{fmtInt(h.failed)}</td>
                  <td className="px-3 py-2">{fmtMoney(h.contract_total)}</td>
                  <td className="px-3 py-2">{h.avg_savings ? `${(Number(h.avg_savings) * 100).toFixed(1)}%` : "—"}</td>
                  <td className="px-3 py-2">{h.avg_bidders ? Number(h.avg_bidders).toFixed(1) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="mt-8">
        <h2 className="text-lg font-semibold">სატენდერო დოკუმენტაცია</h2>
        {!t.docs?.length && <p className="mt-2 text-sm text-slate-500">დოკუმენტაცია ჯერ არ არის წამოღებული.</p>}
        <div className="mt-2 space-y-2">
          {t.docs?.map((s, i) => (
            <details key={i} className="rounded-lg border border-slate-200 bg-white px-4 py-2">
              <summary className="cursor-pointer text-sm font-medium">{s.title || "—"}</summary>
              {s.text && <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{s.text}</p>}
              {s.files.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm">
                  {s.files.map((f) => (
                    <li key={f.url}>
                      <a href={f.url} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">
                        📎 {f.name}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </details>
          ))}
        </div>
      </section>
    </>
  );
}

export default function TenderPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <Link href="/app/tenders" className="text-sm text-blue-700 hover:underline">← ღია ტენდერები</Link>
      <Suspense fallback={<p className="mt-6 text-sm text-slate-500">იტვირთება…</p>}>
        <TenderDetail params={params} />
      </Suspense>
    </div>
  );
}
