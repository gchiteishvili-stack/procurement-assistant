import "server-only";
import { query } from "./db";

const SIGNED = "ხელშეკრულება დადებულია";
const FAILED = "არ შედგა";

export type CpvMarket = {
  cpv: string; // კოდი ან პრეფიქსი, რომლითაც მოიძებნა
  exact: boolean;
  name: string | null;
  tenders: number;
  contracts: number;
  median_value: number | null;
  avg_bidders: number | null;
  single_share: number | null; // დადებული ხელშეკრულებებიდან ერთი მონაწილით
  median_savings: number | null; // 1 - საბოლოო / სავარაუდო, მედიანა
  failed_share: number | null;
  suppliers: { name: string; contracts: number; total: number }[];
  since: number;
};

type Agg = Omit<CpvMarket, "cpv" | "exact" | "suppliers" | "since">;

async function aggregate(cond: string, param: string, since: string) {
  const [r] = await query<Agg>(
    `SELECT max(cpv_name) FILTER (WHERE cpv_code = $1) AS name,
            count(*)::int AS tenders,
            count(*) FILTER (WHERE status_name = '${SIGNED}')::int AS contracts,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY estimated_value)::float AS median_value,
            avg(bidders_count) FILTER (WHERE bidders_count > 0)::float AS avg_bidders,
            avg((bidders_count = 1)::int) FILTER (WHERE status_name = '${SIGNED}' AND bidders_count > 0)::float AS single_share,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY 1 - final_value / estimated_value)
              FILTER (WHERE status_name = '${SIGNED}' AND final_value > 0 AND estimated_value > 0)::float AS median_savings,
            avg((status_name = '${FAILED}')::int)::float AS failed_share
     FROM tm_tenders
     WHERE ${cond} AND published_on >= $2 AND NOT is_outlier`,
    [param, since],
  );
  return r;
}

/**
 * ბაზრის სურათი CPV კოდზე ბოლო ~3 წლის მიხედვით (Tendermonitor-ის არქივი).
 * თუ ზუსტ კოდზე ცოტა ტენდერია, ფართოვდება ჯგუფამდე (5, შემდეგ 3 ციფრი).
 */
export async function cpvMarket(cpvInput: string | null | undefined): Promise<CpvMarket | null> {
  const cpv = (cpvInput ?? "").match(/\d{8}/)?.[0];
  if (!cpv) return null;
  const sinceYear = new Date().getFullYear() - 2;
  const since = `${sinceYear}-01-01`;
  try {
    let cond = "cpv_code = $1";
    let key = cpv;
    let exact = true;
    let agg = await aggregate(cond, cpv, since);
    for (const len of [5, 3]) {
      if (agg.tenders >= 10) break;
      exact = false;
      key = cpv.slice(0, len);
      cond = "cpv_code LIKE $1 || '%'";
      const wider = await aggregate(cond, key, since);
      agg = { ...wider, name: agg.name ?? wider.name };
    }
    if (agg.tenders === 0) return null;
    const suppliers = await query<{ name: string; contracts: number; total: number }>(
        `SELECT max(supplier_name) AS name, count(*)::int AS contracts, coalesce(sum(final_value), 0)::float AS total
         FROM tm_tenders
         WHERE ${cond} AND published_on >= $2 AND NOT is_outlier AND status_name = '${SIGNED}'
           AND supplier_code IS NOT NULL
         GROUP BY supplier_code ORDER BY count(*) DESC, sum(final_value) DESC NULLS LAST LIMIT 6`,
        [key, since],
    );
    return { cpv: key, exact, ...agg, suppliers, since: sinceYear };
  } catch (e) {
    console.error("cpvMarket", e);
    return null;
  }
}

/** CPV კოდების ძებნა (კოდის დასაწყისით ან დასახელებით) */
export async function searchCpv(q: string) {
  const s = q.trim().slice(0, 60);
  if (s.length < 2) return [];
  const isCode = /^\d+$/.test(s);
  return query<{ code: string; name: string; n: number }>(
    `SELECT cpv_code AS code, max(cpv_name) AS name, sum(tenders)::int AS n
     FROM tm_cpv_stats
     WHERE ${isCode ? "cpv_code LIKE $1 || '%'" : "cpv_name ILIKE '%' || $1 || '%'"}
     GROUP BY cpv_code ORDER BY sum(tenders) DESC LIMIT 12`,
    [s],
  ).catch(() => []);
}
