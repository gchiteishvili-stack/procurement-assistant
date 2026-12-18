import "server-only";
import { query } from "./db";

export const OPEN_STATUSES = [10, 20];
export const PAGE_SIZE = 30;

export type TenderRow = {
  app_id: string;
  reg_number: string | null;
  procedure_code: string | null;
  status_code: number | null;
  status_name: string | null;
  buyer_name: string | null;
  published_at: Date | null;
  bids_deadline_at: Date | null;
  estimated_value: string | null;
  currency: string | null;
  cpv_code: string | null;
  cpv_name: string | null;
  description: string | null;
  days_left: number | null;
};

export type TenderFilters = { q?: string; proc?: string; sort?: string; page?: number };

export async function listOpenTenders(f: TenderFilters) {
  const where = [
    "status_code = ANY($1)",
    "(bids_deadline_at IS NULL OR bids_deadline_at > now() - interval '1 day')",
  ];
  const params: unknown[] = [OPEN_STATUSES];
  if (f.q) {
    params.push(`%${f.q}%`);
    const i = `$${params.length}`;
    where.push(
      `(buyer_name ILIKE ${i} OR cpv_name ILIKE ${i} OR description ILIKE ${i} OR reg_number ILIKE ${i} OR cpv_code LIKE ${i})`,
    );
  }
  if (f.proc) {
    params.push(f.proc);
    where.push(`procedure_code = $${params.length}`);
  }
  const order =
    f.sort === "value"
      ? "estimated_value DESC NULLS LAST, app_id"
      : f.sort === "new"
        ? "published_at DESC NULLS LAST, app_id DESC"
        : "bids_deadline_at ASC NULLS LAST, app_id";
  const page = Math.max(1, f.page ?? 1);
  const w = where.join(" AND ");
  const [rows, [{ total }]] = await Promise.all([
    query<TenderRow>(
      `SELECT app_id, reg_number, procedure_code, status_code, status_name, buyer_name, published_at,
              bids_deadline_at, estimated_value, currency, cpv_code, cpv_name, description,
              ceil(extract(epoch FROM bids_deadline_at - now()) / 86400)::int AS days_left
       FROM tenders WHERE ${w} ORDER BY ${order}
       LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
      params,
    ),
    query<{ total: number }>(`SELECT count(*)::int AS total FROM tenders WHERE ${w}`, params),
  ]);
  return { rows, total, page };
}

export async function procedureCodes() {
  return query<{ procedure_code: string; n: number }>(
    `SELECT procedure_code, count(*)::int AS n FROM tenders
     WHERE status_code = ANY($1) AND procedure_code IS NOT NULL
     GROUP BY 1 ORDER BY 2 DESC`,
    [OPEN_STATUSES],
  );
}

export type TenderDetail = TenderRow & {
  procedure_name: string | null;
  is_pricelist: boolean;
  buyer_id: string | null;
  bids_start_at: Date | null;
  contract_value: string | null;
  cpv_codes: { code: string; name: string }[];
  delivery_term: string | null;
  quantity: string | null;
  price_step: string | null;
  guarantee_amount: string | null;
  guarantee_days: number | null;
  vat_note: string | null;
  last_modified: string | null;
  docs: { title: string; text: string; files: { name: string; url: string }[] }[] | null;
  details_fetched_at: Date | null;
};

export async function getTender(appId: string) {
  if (!/^\d{1,12}$/.test(appId)) return null;
  const rows = await query<TenderDetail>(`SELECT * FROM tenders WHERE app_id = $1`, [appId]);
  return rows[0] ?? null;
}

export type CpvYear = {
  year: number;
  tenders: string;
  contracts: string;
  failed: string;
  contract_total: string | null;
  avg_savings: string | null;
  avg_bidders: string | null;
};

/** ბაზრის მოკლე ისტორია ამ CPV კატეგორიაში (Tendermonitor-ის მონაცემებით) */
export async function cpvHistory(cpv: string | null): Promise<CpvYear[]> {
  if (!cpv) return [];
  return query<CpvYear>(
    `SELECT year, tenders, contracts, failed, contract_total, avg_savings, avg_bidders
     FROM tm_cpv_stats WHERE cpv_code = $1 ORDER BY year DESC LIMIT 5`,
    [cpv],
  ).catch(() => []); // ხედი ჯერ შევსებული არ არის
}

export type WorkerRun = {
  job: string;
  status: string;
  started_at: Date;
  finished_at: Date | null;
  details: Record<string, unknown> | null;
};

export type DataStatus = {
  open_tenders: number;
  tm_tenders: number;
  tm_min_year: number | null;
  tm_max_date: Date | null;
  runs: WorkerRun[];
};

export async function dataStatus(): Promise<DataStatus> {
  const [[open], [tm], runs] = await Promise.all([
    query<{ n: number }>(`SELECT count(*)::int AS n FROM tenders WHERE status_code = ANY($1)`, [OPEN_STATUSES]),
    query<{ n: number; min_year: number | null; max_date: Date | null }>(
      `SELECT count(*)::int AS n, extract(year FROM min(published_on))::int AS min_year,
              max(published_on) AS max_date FROM tm_tenders`,
    ),
    query<WorkerRun>(
      `SELECT DISTINCT ON (job) job, status, started_at, finished_at, details
       FROM worker_runs WHERE job IN ('spa', 'tendermonitor') ORDER BY job, started_at DESC`,
    ),
  ]);
  return {
    open_tenders: open.n,
    tm_tenders: tm.n,
    tm_min_year: tm.min_year,
    tm_max_date: tm.max_date,
    runs,
  };
}
