import "server-only";
import { query } from "./db";

export type Bid = { name: string; price: string; note: string };

export type MyTender = {
  id: string;
  name: string;
  org_type: "gov" | "b2b";
  org_name: string | null;
  category: "goods" | "services" | "works";
  description: string | null;
  cpv_code: string | null;
  cpv_name: string | null;
  estimated_value: string | null;
  delivery_term: string | null;
  place: string | null;
  flags: { design?: boolean; urgent?: boolean; exclusive?: boolean };
  procedure_code: string | null;
  procedure_name: string | null;
  min_days: number | null;
  stage: number;
  checklist: Record<string, boolean>;
  fields: Record<string, string>;
  bids: Bid[];
  created_at: Date;
  updated_at: Date;
};

export type MyTenderDoc = { kind: string; content: string; model: string | null; generated_at: Date | null; updated_at: Date };
export type MyTenderQuestion = { id: string; question: string; answer: string; created_at: Date };

export async function listMyTenders(userId: string) {
  return query<MyTender>(`SELECT * FROM my_tenders WHERE user_id = $1 ORDER BY updated_at DESC`, [userId]);
}

const validId = (id: string) => /^\d{1,15}$/.test(id);

export async function getMyTender(userId: string, id: string): Promise<MyTender | null> {
  if (!validId(id)) return null;
  const rows = await query<MyTender>(`SELECT * FROM my_tenders WHERE id = $1 AND user_id = $2`, [id, userId]);
  return rows[0] ?? null;
}

export async function getDocs(tenderId: string) {
  return query<MyTenderDoc>(
    `SELECT kind, content, model, generated_at, updated_at FROM my_tender_docs WHERE tender_id = $1`,
    [tenderId],
  );
}

export async function getQuestions(tenderId: string) {
  return query<MyTenderQuestion>(
    `SELECT id, question, answer, created_at FROM my_tender_questions WHERE tender_id = $1 ORDER BY created_at`,
    [tenderId],
  );
}

export type NewTender = {
  name: string;
  org_type: "gov" | "b2b";
  org_name: string | null;
  category: "goods" | "services" | "works";
  description: string | null;
  cpv_code: string | null;
  cpv_name: string | null;
  estimated_value: number | null;
  delivery_term: string | null;
  place: string | null;
  flags: { design: boolean; urgent: boolean; exclusive: boolean };
  procedure_code: string;
  procedure_name: string;
  min_days: number;
};

export async function createMyTender(userId: string, t: NewTender): Promise<string> {
  const [row] = await query<{ id: string }>(
    `INSERT INTO my_tenders (user_id, name, org_type, org_name, category, description, cpv_code, cpv_name,
       estimated_value, delivery_term, place, flags, procedure_code, procedure_name, min_days)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
    [
      userId, t.name, t.org_type, t.org_name, t.category, t.description, t.cpv_code, t.cpv_name,
      t.estimated_value, t.delivery_term, t.place, JSON.stringify(t.flags), t.procedure_code,
      t.procedure_name, t.min_days,
    ],
  );
  return row.id;
}

export type TenderPatch = {
  stage?: number;
  checklist?: Record<string, boolean>;
  fields?: Record<string, string>;
  bids?: Bid[];
};

export async function updateMyTender(userId: string, id: string, p: TenderPatch): Promise<boolean> {
  if (!validId(id)) return false;
  const rows = await query(
    `UPDATE my_tenders SET
       stage = COALESCE($3, stage),
       checklist = COALESCE($4::jsonb, checklist),
       fields = COALESCE($5::jsonb, fields),
       bids = COALESCE($6::jsonb, bids),
       updated_at = now()
     WHERE id = $1 AND user_id = $2 RETURNING id`,
    [
      id,
      userId,
      p.stage ?? null,
      p.checklist ? JSON.stringify(p.checklist) : null,
      p.fields ? JSON.stringify(p.fields) : null,
      p.bids ? JSON.stringify(p.bids) : null,
    ],
  );
  return rows.length > 0;
}

export async function deleteMyTender(userId: string, id: string) {
  if (!validId(id)) return;
  await query(`DELETE FROM my_tenders WHERE id = $1 AND user_id = $2`, [id, userId]);
}

/** დოკუმენტის შენახვა. model მითითებულია, როცა ტექსტი AI-მ შეადგინა. */
export async function saveDoc(tenderId: string, kind: string, content: string, model?: string) {
  await query(
    `INSERT INTO my_tender_docs (tender_id, kind, content, model, generated_at)
     VALUES ($1, $2, $3, $4, CASE WHEN $4::text IS NULL THEN NULL ELSE now() END)
     ON CONFLICT (tender_id, kind) DO UPDATE SET
       content = EXCLUDED.content,
       model = COALESCE(EXCLUDED.model, my_tender_docs.model),
       generated_at = COALESCE(EXCLUDED.generated_at, my_tender_docs.generated_at),
       updated_at = now()`,
    [tenderId, kind, content, model ?? null],
  );
  await query(`UPDATE my_tenders SET updated_at = now() WHERE id = $1`, [tenderId]);
}

export async function addQuestion(tenderId: string, question: string, answer: string) {
  const [row] = await query<{ id: string }>(
    `INSERT INTO my_tender_questions (tender_id, question, answer) VALUES ($1, $2, $3) RETURNING id`,
    [tenderId, question, answer],
  );
  await query(`UPDATE my_tenders SET updated_at = now() WHERE id = $1`, [tenderId]);
  return row.id;
}

export async function updateAnswer(userId: string, questionId: string, answer: string) {
  if (!validId(questionId)) return;
  await query(
    `UPDATE my_tender_questions q SET answer = $3 FROM my_tenders t
     WHERE q.id = $1 AND t.id = q.tender_id AND t.user_id = $2`,
    [questionId, userId, answer],
  );
}

export async function deleteQuestion(userId: string, questionId: string) {
  if (!validId(questionId)) return;
  await query(
    `DELETE FROM my_tender_questions q USING my_tenders t
     WHERE q.id = $1 AND t.id = q.tender_id AND t.user_id = $2`,
    [questionId, userId],
  );
}
