// ბაზრის სურათის ბარათი CPV კოდზე (Tendermonitor-ის არქივიდან). მუშაობს კლიენტზეც და სერვერზეც.

export type Market = {
  cpv: string;
  exact: boolean;
  name: string | null;
  tenders: number;
  contracts: number;
  median_value: number | null;
  avg_bidders: number | null;
  single_share: number | null;
  median_savings: number | null;
  failed_share: number | null;
  suppliers: { name: string; contracts: number; total: number }[];
  since: number;
};

const n = (v: number | string | null | undefined, d = 0) =>
  v === null || v === undefined || v === ""
    ? "—"
    : Number(v).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d }).replace(/,/g, " ");
const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
const big = (v: number) => (v >= 1e6 ? `${n(v / 1e6, 1)} მლნ` : n(v));

export function MarketCard({ m }: { m: Market }) {
  const rows: [string, string, boolean?][] = [
    ["ტენდერი", n(m.tenders)],
    ["მედიანური სავარაუდო ღირებულება", m.median_value != null ? `${n(m.median_value)} ₾` : "—"],
    ["საშუალო მონაწილე", n(m.avg_bidders, 1)],
    ["ერთი მონაწილით", pct(m.single_share), (m.single_share ?? 0) > 0.55],
    ["მედიანური ეკონომია", pct(m.median_savings)],
    ["ჩაშლილი", pct(m.failed_share)],
  ];
  return (
    <div className="mt-2 text-sm">
      <p className="text-slate-700">
        {m.exact ? `CPV ${m.cpv}${m.name ? ` · ${m.name}` : ""}` : `CPV ჯგუფი ${m.cpv}… (ზუსტ კოდზე ცოტა მონაცემია)`}
        <span className="text-slate-500"> · {m.since}-დან</span>
      </p>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
        {rows.map(([k, v, warn]) => (
          <div key={k} className="contents">
            <dt className="text-slate-500">{k}</dt>
            <dd className={`text-right font-medium tabular-nums ${warn ? "text-red-700" : ""}`}>{v}</dd>
          </div>
        ))}
      </dl>
      {m.suppliers.length > 0 && (
        <>
          <p className="mt-3 font-medium">ყველაზე ხშირად იგებენ</p>
          <ul className="mt-1 divide-y divide-slate-100">
            {m.suppliers.map((s) => (
              <li key={s.name} className="flex justify-between gap-3 py-1">
                <span className="min-w-0 truncate">{s.name}</span>
                <span className="whitespace-nowrap tabular-nums text-slate-600">
                  {s.contracts} ხელშ. · {big(s.total)} ₾
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-2 text-xs text-slate-500">წყარო: Tendermonitor.ge</p>
    </div>
  );
}
