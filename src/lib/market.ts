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

// ზოგადი სიტყვები, რომლებიც კოდის მოსაძებნად არაფერს ამბობს
const STOP = [
  "შესყიდვ", "სახელმწიფ", "მომსახურებ", "მიწოდებ", "საჭირო", "მიზნით", "ქალაქ", "მუნიციპალ", "წლის", "განხორციელ",
  "ტენდერ", "ელექტრონ", "შესახებ", "სხვადასხვ", "ერთეულ", "ხელშეკრულ", "ორგანიზაც", "დაწესებულ",
];

/**
 * სიტყვების „ფუძეები“ ძებნისთვის: ქართული სიტყვა ბოლოში იცვლება (ავეჯი/ავეჯის/ავეჯით),
 * ამიტომ ვიღებთ დასაწყისს ბოლო 1–2 ასოს გარეშე.
 */
export function stems(text: string, max = 8): string[] {
  const out: string[] = [];
  for (const raw of text.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (raw.length < 4 || /^\d+$/.test(raw)) continue;
    const stem = raw.length <= 5 ? raw.slice(0, 4) : raw.slice(0, Math.min(8, Math.max(4, raw.length - 2)));
    if (STOP.some((w) => stem.startsWith(w) || w.startsWith(stem))) continue;
    if (!out.includes(stem)) out.push(stem);
    if (out.length >= max) break;
  }
  return out;
}

export type CpvOption = { code: string; name: string; n: number };

/** CPV კოდების ძებნა: კოდის დასაწყისით ან დასახელებაში სიტყვებით (ყველა სიტყვა, შემდეგ — ნებისმიერი) */
export async function searchCpv(q: string): Promise<CpvOption[]> {
  const s = q.trim().slice(0, 80);
  if (s.length < 2) return [];
  try {
    if (/^\d+$/.test(s))
      return await query<CpvOption>(
        `SELECT cpv_code AS code, max(cpv_name) AS name, sum(tenders)::int AS n
         FROM tm_cpv_stats WHERE cpv_code LIKE $1 || '%'
         GROUP BY cpv_code ORDER BY sum(tenders) DESC LIMIT 15`,
        [s],
      );
    const st = stems(s, 5);
    const words = st.length ? st : [s.toLowerCase()];
    return await query<CpvOption>(
      `WITH c AS (SELECT cpv_code, max(cpv_name) AS name, sum(tenders)::int AS n FROM tm_cpv_stats GROUP BY cpv_code),
            m AS (SELECT c.*, (SELECT count(*) FROM unnest($1::text[]) w WHERE c.name ILIKE '%' || w || '%') AS hits FROM c)
       SELECT cpv_code AS code, name, n FROM m WHERE hits > 0
       ORDER BY hits DESC, n DESC LIMIT 15`,
      [words],
    );
  } catch (e) {
    console.error("searchCpv", e);
    return [];
  }
}

export type CpvCandidate = CpvOption & { byName: number; similar: number };

/**
 * კოდის „მიხვედრა“ შესყიდვის დასახელებიდან და აღწერიდან:
 * 1) CPV დასახელებები, რომლებშიც სიტყვები გვხვდება;
 * 2) ბოლო 3 წლის მსგავსი ტენდერები არქივში (აღწერაში იგივე სიტყვები) — რომელი კოდით გამოცხადდა.
 */
export async function cpvCandidates(name: string, description: string): Promise<CpvCandidate[]> {
  const nameStems = stems(name, 6);
  const descStems = stems(description, 8).filter((s) => !nameStems.includes(s));
  const all = [...nameStems, ...descStems];
  if (!all.length) return [];
  const weights = [...nameStems.map(() => 2), ...descStems.map(() => 1)];
  const since = `${new Date().getFullYear() - 3}-01-01`;
  try {
    const byNameP = query<{ code: string; name: string; n: number; score: number }>(
      `WITH c AS (SELECT cpv_code, max(cpv_name) AS name, sum(tenders)::int AS n FROM tm_cpv_stats GROUP BY cpv_code)
       SELECT c.cpv_code AS code, c.name, c.n, sum(s.w)::int AS score
       FROM c JOIN unnest($1::text[], $2::int[]) AS s(stem, w) ON c.name ILIKE '%' || s.stem || '%'
       GROUP BY 1, 2, 3 ORDER BY score DESC, n DESC LIMIT 20`,
      [all, weights],
    );
    // მსგავსი ტენდერები: არქივის აღწერაში დასახელების ყველა მთავარი სიტყვა ერთად (მაქს. 3, გრძელი ჯერ).
    // თუ ასეთი ცოტაა (< 15), ვამცირებთ სიტყვების რაოდენობას.
    // (აღწერის სიტყვები აქ ხმაურს ამატებს — მხოლოდ დასახელებისა, თუ ის არის)
    let key = [...(nameStems.length ? nameStems : descStems)].sort((x, y) => y.length - x.length).slice(0, 3);
    let similar: { code: string; name: string; hits: number }[] = [];
    while (key.length) {
      similar = await query<{ code: string; name: string; hits: number }>(
        `SELECT cpv_code AS code, max(cpv_name) AS name, count(*)::int AS hits
         FROM tm_tenders
         WHERE published_on >= $2 AND cpv_code IS NOT NULL
           AND (SELECT bool_and(description ILIKE '%' || w || '%') FROM unnest($1::text[]) w)
         GROUP BY cpv_code ORDER BY count(*) DESC LIMIT 12`,
        [key, since],
      );
      if (similar.reduce((x, r) => x + r.hits, 0) >= 15 || key.length === 1) break;
      key = key.slice(0, -1);
    }
    const byName = await byNameP;
    const totalSimilar = similar.reduce((x, r) => x + r.hits, 0);
    const voteOf = new Map(similar.map((r) => [r.code, totalSimilar >= 5 ? r.hits / totalSimilar : 0]));
    const maxVote = Math.max(1e-9, ...voteOf.values());
    const map = new Map<string, CpvCandidate>();
    for (const r of byName) map.set(r.code, { code: r.code, name: r.name, n: r.n, byName: r.score, similar: 0 });
    for (const r of similar) {
      const c = map.get(r.code);
      if (c) c.similar = r.hits;
      else map.set(r.code, { code: r.code, name: r.name, n: 0, byName: 0, similar: r.hits });
    }
    const maxName = Math.max(1, ...byName.map((r) => r.score));
    const score = (c: CpvCandidate) => c.byName / maxName + (2 * (voteOf.get(c.code) ?? 0)) / maxVote + Math.log10(1 + c.n) / 20;
    return [...map.values()].sort((a, b) => score(b) - score(a)).slice(0, 25);
  } catch (e) {
    console.error("cpvCandidates", e);
    return [];
  }
}
